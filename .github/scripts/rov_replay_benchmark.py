# RoV LAB Replay Analyzer benchmark pipeline (1.7.3 iteration).
import io
import json
import math
import os
import re
import subprocess
import time
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

import requests
from google import genai
from google.genai import types

VIDEO_URL = os.environ["VIDEO_URL"]
MODEL = os.environ["GEMINI_MODEL"]
VIDEO_PATH = Path("replay-input.mp4")
CHUNK_DIR = Path("replay-chunks")
MAX_BYTES = 1800 * 1024 * 1024
CHUNK_SECONDS = 120
OVERLAP_SECONDS = 12
RECHECK_FPS = 2
DOWNLOAD_ATTEMPTS = 5
MAX_TARGETED_RECHECKS = int(os.environ.get("MAX_TARGETED_RECHECKS") or 12)
MAX_EVENT_GAP_RECHECKS = int(os.environ.get("MAX_EVENT_GAP_RECHECKS") or 6)
EVENT_GAP_RECHECK_FPS = 2
MAX_ROLE_AUDIT_RECHECKS = int(os.environ.get("MAX_ROLE_AUDIT_RECHECKS") or 4)
ROLE_AUDIT_RECHECK_FPS = 6
GEMINI_REQUEST_LIMIT = 300
GEMINI_HERO_ALIASES = {"vokath": "Volkath"}
gemini_requests_reserved = 0
gemini_daily_reserved = 0
gemini_budget_period = None
NON_HERO_VICTIM_TOKENS = (
    "jungle monster", "monster", "minion", "tower", "abyssal dragon",
    "dark slayer", "infinite slayer", "god slayer", "spirit sentinel", "creep",
)
client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
usage_total = {}
generation_seconds = 0.0
limitations = []
targeted_recheck_count = 0
targeted_recheck_failures = 0
event_gap_recheck_count = 0
event_gap_recheck_failures = 0
role_audit_recheck_count = 0
role_audit_recheck_failures = 0
fps_stats = {"accepted": 0, "fallback": 0}
recheck_stats = {"prompt_tokens": 0, "video_seconds": 0.0}
last_prompt_tokens = 0


class GeminiStop(RuntimeError):
    """Stop the run without spending another Gemini GenerateContent request."""


class GeminiBudgetExceeded(GeminiStop):
    pass


class GeminiQuotaExhausted(GeminiStop):
    pass


def write_budget_state(period, daily_reserved):
    Path("gemini-request-budget.json").write_text(
        json.dumps({
            "period": period,
            "daily_reserved": daily_reserved,
            "run_reserved": gemini_requests_reserved,
            "limit": GEMINI_REQUEST_LIMIT,
        }, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def gemini_quota_window(now=None):
    """Return the quota period and UTC start for the 14:00 Asia/Bangkok RPD reset."""
    now = now or datetime.now(ZoneInfo("Asia/Bangkok"))
    reset = now.astimezone(ZoneInfo("Asia/Bangkok")).replace(
        hour=14, minute=0, second=0, microsecond=0
    )
    if now.astimezone(ZoneInfo("Asia/Bangkok")) < reset:
        reset -= timedelta(days=1)
    return (
        reset.date().isoformat(),
        reset.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    )


def initialize_gemini_budget():
    """Load the current Pacific quota-day total from completed benchmark-run artifacts."""
    global gemini_daily_reserved, gemini_budget_period
    token = os.environ.get("GITHUB_TOKEN")
    repository = os.environ.get("GITHUB_REPOSITORY")
    current_run_id = str(os.environ.get("GITHUB_RUN_ID") or "")
    ledger_start = os.environ.get("GEMINI_BUDGET_LEDGER_START_AT")
    if not token or not repository or not current_run_id or not ledger_start:
        raise GeminiStop("Gemini budget ledger is unavailable; refusing to call Gemini.")

    period, period_start_utc = gemini_quota_window()
    headers = {
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    base_url = f"https://api.github.com/repos/{repository}/actions"
    daily_reserved = 0
    page = 1
    try:
        while page <= 10:
            response = requests.get(
                f"{base_url}/workflows/gemini-rov-replay-benchmark.yml/runs",
                headers=headers, params={"per_page": 100, "page": page}, timeout=30,
            )
            response.raise_for_status()
            runs = response.json().get("workflow_runs")
            if not isinstance(runs, list):
                raise GeminiStop("GitHub did not return benchmark workflow history; refusing to call Gemini.")

            for run in runs:
                if str(run.get("id")) == current_run_id or run.get("event") not in ("push", "workflow_dispatch"):
                    continue
                created_at = str(run.get("created_at") or "")
                if not created_at or created_at < period_start_utc or created_at < ledger_start:
                    continue
                if run.get("status") != "completed":
                    raise GeminiStop(
                        f"Previous benchmark run {run.get('id')} has no completed budget record; refusing to risk exceeding the cap."
                    )

                run_id = run.get("id")
                artifacts_response = requests.get(
                    f"{base_url}/runs/{run_id}/artifacts",
                    headers=headers, params={"per_page": 100}, timeout=30,
                )
                artifacts_response.raise_for_status()
                artifacts = artifacts_response.json().get("artifacts")
                if not isinstance(artifacts, list):
                    raise GeminiStop(f"Could not read artifacts for previous benchmark run {run_id}.")

                artifact_name = f"rov-replay-benchmark-{run.get('run_number')}"
                artifact = next((item for item in artifacts if item.get("name") == artifact_name), None)
                if not artifact or artifact.get("expired"):
                    raise GeminiStop(
                        f"Previous benchmark run {run_id} has no readable budget artifact; stopping fail-closed."
                    )

                archive_response = requests.get(
                    artifact["archive_download_url"], headers=headers, timeout=30,
                )
                archive_response.raise_for_status()
                with zipfile.ZipFile(io.BytesIO(archive_response.content)) as archive:
                    state_files = [
                        name for name in archive.namelist()
                        if name.endswith("gemini-request-budget.json")
                    ]
                    if len(state_files) != 1:
                        raise GeminiStop(f"Budget artifact for run {run_id} is missing its ledger file.")
                    state = json.loads(archive.read(state_files[0]).decode("utf-8"))

                if state.get("period") != period:
                    raise GeminiStop(
                        f"Budget artifact for run {run_id} belongs to a different quota period; refusing to guess."
                    )
                count = state.get("daily_reserved")
                if type(count) is not int or count < 0 or count > GEMINI_REQUEST_LIMIT:
                    raise GeminiStop(f"Budget artifact for run {run_id} contains an invalid request count.")
                daily_reserved = max(daily_reserved, count)

            if len(runs) < 100:
                break
            page += 1
        else:
            raise GeminiStop("Too many benchmark runs to verify the daily budget safely.")

    except GeminiStop:
        raise
    except Exception as exc:
        raise GeminiStop(
            f"Unable to read the GitHub Actions budget ledger; refusing Gemini calls: {str(exc)[:250]}"
        ) from exc

    gemini_budget_period = period
    gemini_daily_reserved = daily_reserved
    write_budget_state(period, daily_reserved)
    print(f"::notice::Loaded Gemini development budget: {daily_reserved}/{GEMINI_REQUEST_LIMIT} for {period}")
    if daily_reserved >= GEMINI_REQUEST_LIMIT:
        raise GeminiBudgetExceeded(
            f"Daily Gemini development budget reached ({daily_reserved}/{GEMINI_REQUEST_LIMIT}); stopping before another request."
        )
    return daily_reserved


def reserve_gemini_request():
    """Reserve one GenerateContent request in the local run ledger before any Gemini file upload."""
    global gemini_requests_reserved, gemini_daily_reserved
    period, _ = gemini_quota_window()
    if gemini_budget_period != period:
        raise GeminiStop("Gemini RPD reset window changed during this run; stopping before another request.")
    if gemini_daily_reserved >= GEMINI_REQUEST_LIMIT:
        write_budget_state(period, gemini_daily_reserved)
        raise GeminiBudgetExceeded(
            f"Daily Gemini development budget reached ({gemini_daily_reserved}/{GEMINI_REQUEST_LIMIT}); stopping before another request."
        )

    gemini_daily_reserved += 1
    gemini_requests_reserved += 1
    write_budget_state(period, gemini_daily_reserved)
    print(f"::notice::Gemini GenerateContent request reserved: {gemini_daily_reserved}/{GEMINI_REQUEST_LIMIT} for {period}")
    return gemini_daily_reserved


def is_gemini_quota_error(exc):
    status = str(getattr(exc, "status_code", "") or getattr(exc, "code", "")).upper()
    message = str(exc).upper()
    return any(code in status or code in message for code in ("429", "RESOURCE_EXHAUSTED", "QUOTA_EXCEEDED"))


def is_transient_gemini_error(exc):
    status = str(getattr(exc, "status_code", "") or getattr(exc, "code", "")).upper()
    message = str(exc).upper()
    return any(code in status or code in message for code in ("500", "502", "503", "504", "UNAVAILABLE", "INTERNAL"))


def add_usage(usage):
    if not usage:
        return
    for key in ("prompt_token_count", "candidates_token_count", "total_token_count", "thoughts_token_count"):
        value = getattr(usage, key, None)
        if value is not None:
            usage_total[key] = usage_total.get(key, 0) + value


def build_video_part(uploaded, fps=None):
    mime_type = uploaded.mime_type or "video/mp4"
    if fps:
        return types.Part(
            file_data=types.FileData(file_uri=uploaded.uri, mime_type=mime_type),
            video_metadata=types.VideoMetadata(fps=fps),
        )
    return types.Part.from_uri(file_uri=uploaded.uri, mime_type=mime_type)


def generate_json(path, prompt, max_output_tokens, fps=None):
    global generation_seconds, last_prompt_tokens

    def retry_transient(operation, label):
        for attempt in range(5):
            try:
                return operation()
            except GeminiStop:
                raise
            except Exception as exc:
                if is_gemini_quota_error(exc):
                    raise GeminiQuotaExhausted(
                        f"{label} hit Gemini quota (429/RESOURCE_EXHAUSTED); stopping without retry: {str(exc)[:300]}"
                    ) from exc
                if not is_transient_gemini_error(exc) or attempt == 4:
                    raise
                delay = 10 * (attempt + 1)
                print(f"::warning::{label} transient Gemini error; retry {attempt + 1}/2 in {delay}s: {str(exc)[:200]}")
                time.sleep(delay)

    # Reserve before any Gemini file operation so a depleted budget cannot upload another clip.
    reserve_gemini_request()
    first_generation_reserved = True
    uploaded = retry_transient(lambda: client.files.upload(file=str(path)), "Gemini file upload")
    stop_without_more_gemini_calls = False
    try:
        wait_started = time.monotonic()
        while getattr(uploaded, "state", None) and str(uploaded.state).upper().split(".")[-1] not in ("ACTIVE", "FILESTATE.ACTIVE"):
            state = str(uploaded.state).upper()
            if "FAILED" in state:
                raise RuntimeError(f"Gemini file processing failed: {state}")
            if time.monotonic() - wait_started > 900:
                raise TimeoutError("Timed out waiting for Gemini video processing.")
            time.sleep(5)
            uploaded = retry_transient(lambda: client.files.get(name=uploaded.name), "Gemini file status poll")

        config = types.GenerateContentConfig(
            max_output_tokens=max_output_tokens,
            response_mime_type="application/json",
            thinking_config=types.ThinkingConfig(thinking_level="MINIMAL"),
        )

        def call(video_part):
            nonlocal first_generation_reserved
            if first_generation_reserved:
                first_generation_reserved = False
            else:
                reserve_gemini_request()
            return client.models.generate_content(
                model=MODEL, contents=[video_part, prompt], config=config,
            )

        started = time.monotonic()
        try:
            response = retry_transient(lambda: call(build_video_part(uploaded, fps)), "Gemini generation")
            if fps:
                fps_stats["accepted"] += 1
        except GeminiStop:
            stop_without_more_gemini_calls = True
            raise
        except Exception as exc:
            # A 5xx is service pressure, not evidence that FPS metadata is unsupported.
            # Retrying without FPS on a 503 wastes another reserved GenerateContent call.
            if not fps or is_gemini_quota_error(exc) or is_transient_gemini_error(exc):
                raise
            fps_stats["fallback"] += 1
            if fps_stats["fallback"] == 1:
                limitations.append(
                    f"Explicit {fps} FPS video sampling was rejected by the API; targeted rechecks fell back to default sampling: {str(exc)[:200]}"
                )
            print(f"::warning::fps={fps} video metadata rejected, retrying at default sampling: {str(exc)[:200]}")
            response = retry_transient(lambda: call(build_video_part(uploaded, None)), "Gemini generation fallback")
        generation_seconds += time.monotonic() - started
        usage = getattr(response, "usage_metadata", None)
        add_usage(usage)
        last_prompt_tokens = getattr(usage, "prompt_token_count", 0) or 0
        raw = response.text or ""
        try:
            return json.loads(raw)
        except Exception as exc:
            raise ValueError(f"Gemini returned invalid JSON: {exc}; response prefix={raw[:500]!r}") from exc
    except GeminiStop:
        stop_without_more_gemini_calls = True
        raise
    finally:
        if not stop_without_more_gemini_calls and gemini_requests_reserved < GEMINI_REQUEST_LIMIT:
            try:
                client.files.delete(name=uploaded.name)
            except Exception as cleanup_error:
                print(f"::warning::Could not delete temporary Gemini file: {cleanup_error}")

def parse_time(value):
    if not isinstance(value, str):
        return None
    match = re.fullmatch(
        r"\s*(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(?:\.(\d+))?\s*",
        value,
    )
    if not match:
        return None
    if match.group(3) is not None:
        seconds = float(match.group(3) + (f".{match.group(4)}" if match.group(4) else ""))
        return int(match.group(1)) * 3600 + int(match.group(2)) * 60 + seconds
    seconds = float(match.group(2) + (f".{match.group(5)}" if match.group(5) else ""))
    return int(match.group(1)) * 60 + seconds


def fmt_time(seconds):
    seconds = max(0, int(round(seconds)))
    return f"{seconds // 60:02d}:{seconds % 60:02d}"


def probe_duration(path):
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        check=True, capture_output=True, text=True,
    )
    return float(result.stdout.strip())


def extract_chunk(start_seconds, duration_seconds, output_path, fps=1):
    subprocess.run(
        [
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-ss", str(start_seconds), "-i", str(VIDEO_PATH), "-t", str(duration_seconds),
            "-vf", f"scale=1280:720:force_original_aspect_ratio=decrease:force_divisible_by=2,fps={fps}",
            "-an", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "28",
            "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(output_path),
        ],
        check=True, capture_output=True, text=True,
    )
    if not output_path.is_file() or output_path.stat().st_size == 0:
        raise RuntimeError(f"ffmpeg produced an empty chunk: {output_path}")


def normalize_local_timestamp(obj, offset):
    if not isinstance(obj, dict):
        return
    for field in ("video_time", "evidence_video_time"):
        seconds = parse_time(obj.get(field))
        if seconds is not None:
            obj[field] = fmt_time(offset + seconds)


def confidence_score(value):
    return {"HIGH": 3, "MEDIUM": 2, "LOW": 1}.get(str(value).upper(), 0)


def add_unique_by_time(target, item, key_fields, tolerance=3):
    seconds = parse_time(item.get("video_time"))
    for index, existing in enumerate(target):
        old_seconds = parse_time(existing.get("video_time"))
        if seconds is not None and old_seconds is not None and abs(seconds - old_seconds) <= tolerance:
            if all(existing.get(key) == item.get(key) for key in key_fields):
                if confidence_score(item.get("confidence")) > confidence_score(existing.get("confidence")):
                    target[index] = item
                return
    target.append(item)


def merge_events(target, incoming):
    """Merge overlapping observations of the same victim event; prefer explicit visual-slot evidence."""
    for event in incoming:
        if not isinstance(event, dict):
            continue
        seconds = parse_time(event.get("video_time"))
        duplicate = None
        duplicate_is_same_victim = False
        for existing in target:
            old_seconds = parse_time(existing.get("video_time"))
            if seconds is None or old_seconds is None:
                continue
            difference = abs(seconds - old_seconds)
            if difference > 8:
                continue
            same_type = str(existing.get("event_type") or "").upper() == str(event.get("event_type") or "").upper()
            same_victim = bool(event.get("victim")) and existing.get("victim") == event.get("victim")
            exact_signature = same_type and all(
                existing.get(key) == event.get(key)
                for key in ("killer", "victim")
            ) and difference <= 4
            if exact_signature or (same_type and same_victim):
                duplicate = existing
                duplicate_is_same_victim = same_victim
                break

        if duplicate is None:
            target.append(event)
            continue

        old_verified = duplicate.get("role_validation") == "PASS"
        new_verified = event.get("role_validation") == "PASS"
        old_role = str(duplicate.get("controlled_player_role") or "").upper()
        new_role = str(event.get("controlled_player_role") or "").upper()
        same_attribution = (
            duplicate.get("killer") == event.get("killer")
            and duplicate.get("victim") == event.get("victim")
            and old_role == new_role
        )

        if new_verified and not old_verified:
            old_id = duplicate.get("event_id")
            duplicate.clear()
            duplicate.update(event)
            if old_id and not duplicate.get("event_id"):
                duplicate["event_id"] = old_id
            continue

        if old_verified and not new_verified:
            # Keep the visually validated role; only enrich names when the killer agrees.
            if duplicate.get("killer") == event.get("killer"):
                duplicate["assistants"] = sorted(
                    set(duplicate.get("assistants") or []) | set(event.get("assistants") or [])
                )
            continue

        if old_verified and new_verified and not same_attribution:
            duplicate["attribution_status"] = "UNKNOWN"
            duplicate["role_validation"] = "CONFLICT"
            duplicate["merge_conflict"] = {
                "existing": {
                    "killer": duplicate.get("killer"),
                    "controlled_player_role": old_role,
                    "controlled_player_visual_slot": duplicate.get("controlled_player_visual_slot"),
                },
                "incoming": {
                    "killer": event.get("killer"),
                    "controlled_player_role": new_role,
                    "controlled_player_visual_slot": event.get("controlled_player_visual_slot"),
                },
                "reason": "Two visual-slot-validated observations disagree for the same victim event.",
            }
            continue

        if same_attribution:
            duplicate["assistants"] = sorted(
                set(duplicate.get("assistants") or []) | set(event.get("assistants") or [])
            )
            if confidence_score(event.get("confidence")) > confidence_score(duplicate.get("confidence")):
                for key, value in event.items():
                    if value is not None:
                        duplicate[key] = value
            continue

        if duplicate_is_same_victim:
            # Same victim in a short window but no independent visual role proof:
            # do not count two kills or silently choose one attribution.
            duplicate["attribution_status"] = "UNKNOWN"
            duplicate["role_validation"] = "CONFLICT"
            duplicate["merge_conflict"] = {
                "existing_killer": duplicate.get("killer"),
                "incoming_killer": event.get("killer"),
                "reason": "Overlapping observations disagree on the killer for the same victim event.",
            }

def overview_prompt(duration_seconds):
    return r"""
You are the match-boundary scanner for a recorded Arena of Valor (RoV) replay.
Inspect the entire supplied video from beginning to end. Detect every distinct gameplay match.
A draft/loading screen may begin a match; a victory/defeat and post-match scoreboard belong to the preceding match and are NOT a new match.
Do not assume one match or two matches. Split only when visible evidence supports a distinct new match.
Identify the controlled player's in-game name and hero only if directly readable from UI evidence.
Return JSON only in exactly this shape:
{
  "visible_duration_estimate": "MM:SS",
  "match_count": 1,
  "segments": [
    {
      "match_id": "match_1",
      "video_start": "MM:SS",
      "video_end": "MM:SS",
      "segment_confidence": "HIGH|MEDIUM|LOW",
      "boundary_evidence": "brief visible evidence"
    }
  ],
  "controlled_player": "exact player name or null",
  "controlled_hero": "canonical hero name or null",
  "limitations": []
}
Video duration from ffprobe is """ + fmt_time(duration_seconds) + r""".
Use timestamps relative to the original supplied video. Include draft/loading and post-match screens in the segment when they clearly belong to that match.
If no match boundary can be established, return one low-confidence segment spanning the visible gameplay and explain the limitation.
"""


def chunk_prompt(match_id, offset, duration, player_candidate, hero_candidate):
    return f"""
You are performing a detailed evidence-first event extraction for one Arena of Valor (RoV) match.
This clip is a window from a longer original video. The clip begins at original-video timestamp {fmt_time(offset)} and lasts about {fmt_time(duration)}.
IMPORTANT: Return every video_time as CLIP-RELATIVE MM:SS. The Python pipeline will add the clip offset.
Target match: {match_id}. Candidate controlled player from the full-video scan: {player_candidate or "unknown"}.
Candidate controlled hero: {hero_candidate or "unknown"}.
Do not assume the candidate is correct; verify it from visible HUD/scoreboard evidence. If not verifiable, use null and explain.
The controlled player's in-game name is a stable identity for this entire match. Never substitute another roster name, team label, or hero name for it.
If a scoreboard appears to show a different player name, set controlled_player to null for that checkpoint and explain the identity ambiguity in limitations. Do not silently switch identities.

Return JSON only:
{{
  "game_identity": {{"mode":null,"map":null,"patch":null,"evidence":null}},
  "players_and_heroes": [
    {{"team":null,"player_name":null,"hero_name":null,"role_or_lane":null,"confidence":"HIGH|MEDIUM|LOW","evidence_video_time":"MM:SS","evidence_description":null}}
  ],
  "scoreboard_checkpoints": [
    {{"video_time":"MM:SS","in_game_time":"MM:SS or null","team_score":null,"controlled_player":null,"controlled_player_kda":{{"kills":null,"deaths":null,"assists":null}},"evidence":"HUD|SCOREBOARD|POST_MATCH|OTHER","confidence":"HIGH|MEDIUM|LOW","notes":null}}
  ],
  "events": [
    {{"event_id":"local_1","video_time":"MM:SS","in_game_time":"MM:SS or null","event_type":"KILL|DEATH|OTHER","killer":null,"victim":null,"assistants":[],"team":null,"controlled_player_involved":null,"evidence_type":"DIRECT_HUD|KILL_FEED|DEATH_RECAP|AI_INFERENCE|OTHER","evidence_description":null,"confidence":"HIGH|MEDIUM|LOW","attribution_status":"CONFIRMED|PROBABLE|UNKNOWN"}}
  ],
  "objectives": [
    {{"video_time":"MM:SS","in_game_time":"MM:SS or null","objective_type":null,"team":null,"status":"TAKEN|CONTESTED|UNKNOWN","evidence":null,"confidence":"HIGH|MEDIUM|LOW"}}
  ],
  "timestamp_mapping": [
    {{"video_time":"MM:SS","in_game_time":"MM:SS","anchor_type":"VISIBLE_GAME_CLOCK|MATCH_START|MATCH_END|OTHER","confidence":"HIGH|MEDIUM|LOW","notes":null}}
  ],
  "limitations": [],
  "model_self_assessment": {{"unreadable_periods":[],"ambiguous_events":[],"claims_not_confirmed":[]}}
}}

Extraction rules:
- Inspect the entire clip, not just its beginning and ending. Pay special attention to kill-feed changes, death notifications, respawn/death UI, scoreboard K/D/A, and objective announcements.
- Ignore stream overlays (channel logos, chat tickers, bottom text bars, subtitles). They are not game UI and are never kill-feed or scoreboard evidence.
- Enumerate each distinct visible kill involving the controlled player. For each kill, identify killer, victim, and assistants only when supported by UI evidence.
- Record a controlled-player death as a KILL event where victim is the controlled player, or DEATH if the UI only establishes the death without showing the killer. Do not infer the killer from damage contributors alone.
- Record a controlled-player assist in the assistants array of the corresponding KILL event only when the game UI supports it. Do not create extra assist events.
- Read kill-feed layout by role, not merely by portrait presence: the primary attacker/killer is the main attacker portrait/name in the killer position, the victim is the main opposing portrait/name, and smaller/secondary participant portraits are assistants when the UI groups them as such.
- If the controlled hero portrait appears only in an assistant position, record the controlled player in assistants; NEVER label the controlled player as killer for that row.
- A portrait appearing anywhere in a kill-feed row is not sufficient to identify the killer. If the attacker position is unclear, leave killer null and attribution UNKNOWN.
- Also include other clearly visible kill-feed events if they are readable, but prioritize complete controlled-player K/D/A coverage.
- A scoreboard checkpoint is valid only when the controlled player's KDA is visibly readable. Never estimate or interpolate KDA.
- KDA deltas are a cross-check, not proof of individual event attribution. Never invent events merely to make the arithmetic match.
- AI inference alone must never be CONFIRMED. CONFIRMED requires direct HUD or kill-feed evidence supporting the specific attribution.
- Do not confuse player name with hero name. Do not infer a player name from a hero portrait.
- Keep the exact controlled-player name consistent across every checkpoint. If a different name appears, do not attribute that row to the controlled player; report the mismatch as a limitation.
- Use canonical RoV hero names only when text or unmistakable portrait supports them; otherwise null.
- Avoid duplicate events within the clip. The adjacent clips overlap; repeated events will be deduplicated by the pipeline.
- Include visible objectives only when the UI or map state provides direct evidence.
- Keep timestamps clip-relative MM:SS, and do not fabricate timestamps.
- If no event is readable, return an empty events array and explain why in limitations; do not claim complete coverage.
- Return valid JSON only, with no Markdown.
"""


def targeted_recheck_prompt(player, hero, before_kda, after_kda):
    delta = {
        metric: (after_kda.get(metric) - before_kda.get(metric))
        if isinstance(after_kda.get(metric), (int, float)) and isinstance(before_kda.get(metric), (int, float))
        else None
        for metric in ("kills", "deaths", "assists")
    }
    return f"""
You are a forensic RoV replay reviewer. This is a SHORT TARGETED CLIP around a scoreboard KDA change.
Controlled player: {player}. Controlled hero: {hero}.
Previous readable KDA: {json.dumps(before_kda, ensure_ascii=False)}.
Next readable KDA: {json.dumps(after_kda, ensure_ascii=False)}.
Expected KDA delta across this clip (a search clue, NOT permission to invent events): {json.dumps(delta)}.

Inspect every frame carefully, especially kill feed, kill banners, death notifications, and visible combat. Return JSON only:
{{
  "events": [
    {{
      "video_time":"MM:SS",
      "in_game_time":"MM:SS or null",
      "event_type":"KILL|DEATH",
      "killer":null,
      "victim":null,
      "assistants":[],
      "team":null,
      "controlled_player_involved":true,
      "evidence_type":"DIRECT_HUD|KILL_FEED|DEATH_RECAP|SCOREBOARD_DELTA|OTHER",
      "evidence_description":null,
      "confidence":"HIGH|MEDIUM|LOW",
      "attribution_status":"CONFIRMED|PROBABLE|UNKNOWN"
    }}
  ],
  "limitations":[]
}}

Rules:
- All timestamps must be relative to THIS CLIP, not the original video.
- Ignore stream overlays (channel logos, chat tickers, bottom text bars, subtitles). They are not game UI and are never kill-feed evidence.
- Do not create one event per expected KDA point unless the actual UI evidence shows it.
- A kill counts only when the controlled player is the killer and the victim is an enemy HERO. Jungle monsters, minions, towers, and objectives are never hero kills.
- A death counts only when the controlled player's hero is visibly killed or the death UI establishes it. Name the killer only when visible.
- The controlled player's exact player name must remain fixed. A hero name is not a substitute for the player name, and a different roster name must never be merged into this player's KDA.
- An assist counts only when the game UI visibly identifies the controlled player as an assistant. Inspect the kill-feed participant portraits/icons as well as readable text: the controlled player's hero portrait may identify an assistant even when the player name is not printed. Match that portrait to the supplied controlled hero and roster; do not guess from color, proximity, damage, or team participation.
- Distinguish kill-feed positions: the primary attacker portrait/name in the killer slot is the killer; the opposing primary portrait/name is the victim; smaller or secondary portraits grouped as participants are assistants.
- The controlled hero portrait appearing anywhere in a kill-feed row does NOT prove a kill by the controlled player. If it appears in an assistant slot, add it to assistants and keep the actual killer. Never promote an assistant portrait to killer.
- If attacker-vs-assistant position cannot be read confidently, do not attribute the kill to the controlled player; return killer null or UNKNOWN instead.
- For every visible team kill inside this interval, inspect the complete kill-feed row and enumerate all readable assistant portraits/names. Put the controlled player in the corresponding KILL event's assistants array only when their portrait/name is visibly present. Do not create a separate ASSIST event.
- If several kills occur during one team fight, inspect each feed row independently; do not reuse the same assistant list across kills unless each row visibly supports it.
- Do not report the controlled player's own kill as an assist.
- Do not duplicate a kill because both a banner and kill feed show it.
- Use the before/after KDA delta only to focus inspection and cross-check counts. If a KDA increment cannot be attributed from visible evidence, return no fabricated event and explain exactly which increment remains unattributed in limitations.
- CONFIRMED requires direct UI/kill-feed/death-recap evidence. SCOREBOARD_DELTA alone cannot confirm who killed whom or who assisted.
- A death recap may confirm that the controlled player died, but damage contributors are not automatically the credited killer or assistants.
- Return valid JSON only.
"""


def event_gap_recheck_prompt(player, hero, gap):
    before = gap["before"]
    after = gap["after"]
    delta = gap["expected_kda_delta"]
    missing = gap["unattributed_kda_delta"]
    existing = gap["existing_events"]
    return f"""
You are performing a second-pass forensic review of a SHORT RoV kill-feed interval.
Controlled player: {player}. Controlled hero: {hero}.
Previous scoreboard KDA: {json.dumps(before.get("controlled_player_kda") or {}, ensure_ascii=False)}.
Next scoreboard KDA: {json.dumps(after.get("controlled_player_kda") or {}, ensure_ascii=False)}.
Expected scoreboard delta: {json.dumps(delta, ensure_ascii=False)}.
Still-unattributed delta after the first review: {json.dumps(missing, ensure_ascii=False)}.
First-pass event hypotheses (may contain role errors; re-check the pixels, do not copy them blindly):
{json.dumps(existing, ensure_ascii=False)}

Inspect every kill-feed row, banner, and death notification in this clip again. Return JSON only:
{{
  "events": [
    {{
      "video_time":"MM:SS",
      "in_game_time":"MM:SS or null",
      "event_type":"KILL|DEATH",
      "killer":null,
      "victim":null,
      "assistants":[],
      "controlled_player_role":"KILLER|ASSISTANT|VICTIM|NOT_INVOLVED|UNKNOWN",
      "controlled_player_visual_slot":"PRIMARY_KILLER|ASSISTANT_1|ASSISTANT_2|ASSISTANT_OTHER|VICTIM|NOT_VISIBLE|AMBIGUOUS",
      "visual_slot_description":null,
      "killer_portrait_hero":null,
      "victim_portrait_hero":null,
      "assistant_portraits":[],
      "team":null,
      "controlled_player_involved":true,
      "evidence_type":"DIRECT_HUD|KILL_FEED|DEATH_RECAP|OTHER",
      "evidence_description":null,
      "confidence":"HIGH|MEDIUM|LOW",
      "attribution_status":"CONFIRMED|PROBABLE|UNKNOWN"
    }}
  ],
  "limitations":[]
}}

Critical role rules:
- Re-evaluate each visible kill-feed row independently. One row is one hero-kill event; a kill banner and its feed row are not two events.
- For every row, explicitly report the controlled player's visual slot: PRIMARY_KILLER, ASSISTANT_1, ASSISTANT_2, ASSISTANT_OTHER, VICTIM, NOT_VISIBLE, or AMBIGUOUS. Also describe the on-screen position/portrait evidence in visual_slot_description.
- Identify the primary killer slot, enemy victim slot, and secondary assistant portraits/names by their actual UI positions. Record killer_portrait_hero, victim_portrait_hero, and every readable assistant portrait in assistant_portraits.
- If the controlled player's portrait/name is in an assistant slot, set controlled_player_role to ASSISTANT, set the matching ASSISTANT_* visual slot, put the player in assistants, and name the actual primary killer. Never label that player as killer for that row.
- If the controlled player's portrait/name is in the primary killer slot, set controlled_player_role to KILLER, set visual slot PRIMARY_KILLER, and set killer to the controlled player.
- If the controlled player is the victim, set controlled_player_role to VICTIM, set visual slot VICTIM, and record a death only when direct death UI/feed evidence supports it.
- If the controlled player's portrait location is not visually clear, use AMBIGUOUS or NOT_VISIBLE and attribution_status UNKNOWN. Never infer the visual slot from scoreboard delta, team color, proximity, or the fact the hero appears somewhere in the row.
- The expected delta is a hard consistency check, not permission to invent roles. For example, a delta of 1 kill and 3 assists cannot be represented as 4 kills. Determine the role of each row visually; if a role cannot be distinguished, mark UNKNOWN rather than guessing.
- Inspect small assistant portraits as well as readable names. Match the portrait to the supplied controlled hero and player roster. Team participation, proximity, damage, or a hero being on screen is not assist evidence.
- Do not create a separate ASSIST event; record the controlled player in the assistants array of the corresponding KILL row.
- Do not infer an off-screen death from scoreboard delta alone. A death requires visible death UI, kill feed, or death recap.
- Use clip-relative timestamps only. Do not fabricate a timestamp or event to fill the missing delta.
- Return valid JSON only.
"""


def canonical_hero_name(value):
    raw = str(value or "").strip()
    if not raw:
        return None
    return GEMINI_HERO_ALIASES.get(raw.casefold(), raw)


def resolve_controlled_player_identity(candidate, hero, roster=None, checkpoints=None):
    """Reject non-roster full-video guesses and anchor identity to the earliest verified hero slot."""
    hero_key = str(canonical_hero_name(hero) or "").strip().casefold()
    matching = [
        entry for entry in (roster or [])
        if isinstance(entry, dict)
        and str(canonical_hero_name(entry.get("hero_name")) or "").strip().casefold() == hero_key
        and isinstance(entry.get("player_name"), str)
        and entry["player_name"].strip()
    ]
    matching.sort(
        key=lambda entry: (
            -confidence_score(entry.get("confidence")),
            parse_time(entry.get("evidence_video_time")) is None,
            parse_time(entry.get("evidence_video_time"))
            if parse_time(entry.get("evidence_video_time")) is not None else float("inf"),
        )
    )
    # A player name read from the opening in-game scoreboard is stronger than
    # the full-video overview's free-form identity guess.
    for checkpoint in (checkpoints or []):
        checkpoint_name = str(checkpoint.get("controlled_player") or "").strip().casefold()
        if checkpoint_name:
            exact = next(
                (entry for entry in matching
                 if entry["player_name"].strip().casefold() == checkpoint_name),
                None,
            )
            if exact:
                return exact["player_name"].strip()

    candidate_key = str(candidate or "").strip().casefold()
    if candidate_key:
        exact = next(
            (entry for entry in matching
             if entry["player_name"].strip().casefold() == candidate_key),
            None,
        )
        if exact:
            return exact["player_name"].strip()
    if matching:
        return matching[0]["player_name"].strip()

    # Only fall back to a non-numeric candidate when no hero-matched roster evidence exists.
    candidate_text = str(candidate or "").strip()
    if candidate_text and not re.fullmatch(r"\d+", candidate_text):
        return candidate_text
    for checkpoint in (checkpoints or []):
        name = str(checkpoint.get("controlled_player") or "").strip()
        if name and not re.fullmatch(r"\d+", name):
            return name
    return None


def controlled_identity_aliases(player, hero, roster=None):
    aliases = {str(player).strip().casefold()} if player else set()
    if not hero:
        return aliases
    hero_key = str(canonical_hero_name(hero)).strip().casefold()
    matching_heroes = [
        entry for entry in (roster or [])
        if isinstance(entry, dict)
        and str(canonical_hero_name(entry.get("hero_name")) or "").strip().casefold() == hero_key
    ]

    def team_key(value):
        text = str(value or "").strip().casefold()
        if "blue" in text or "team 1" in text or "left" in text:
            return "blue"
        if "red" in text or "team 2" in text or "right" in text:
            return "red"
        return text

    canonical_entries = [
        entry for entry in matching_heroes
        if str(entry.get("player_name") or "").strip().casefold()
        == str(player or "").strip().casefold()
    ]
    canonical_teams = {team_key(entry.get("team")) for entry in canonical_entries if entry.get("team")}
    if len(canonical_teams) == 1:
        controlled_team = next(iter(canonical_teams))
        same_slot_entries = [
            entry for entry in matching_heroes
            if team_key(entry.get("team")) == controlled_team
        ]
        hero_teams = {team_key(entry.get("team")) for entry in matching_heroes if entry.get("team")}
        # RoV cannot have the same hero twice on one team. Multiple OCR spellings
        # of that hero on the controlled team therefore describe one roster slot.
        for entry in same_slot_entries:
            name = str(entry.get("player_name") or "").strip()
            if name:
                aliases.add(name.casefold())
            description = str(entry.get("evidence_description") or "")
            observed_name = re.search(
                r"\bplayer(?:\s+name)?\s+(.+?)(?=\s+(?:playing|using|and hero|with hero)\b|[.;]|$)",
                description,
                flags=re.IGNORECASE,
            )
            if observed_name and observed_name.group(1).strip():
                aliases.add(observed_name.group(1).strip().casefold())
        # A hero-only label is safe only when the hero is unique to one team.
        if len(hero_teams) == 1:
            aliases.add(hero_key)
            for entry in same_slot_entries:
                roster_hero = str(entry.get("hero_name") or "").strip()
                if roster_hero:
                    aliases.add(roster_hero.casefold())

    return aliases

def normalize_controlled_aliases(events, player, hero, roster=None):
    aliases = controlled_identity_aliases(player, hero, roster)
    for event in events:
        for field in ("killer", "victim"):
            value = event.get(field)
            if isinstance(value, str) and value.strip().casefold() in aliases:
                event[field] = player
        assistants = event.get("assistants") or []
        event["assistants"] = [
            player if isinstance(name, str) and name.strip().casefold() in aliases else name
            for name in assistants
        ]


def is_controlled_event(event, aliases):
    if event.get("controlled_player_involved"):
        return True
    for field in ("killer", "victim"):
        value = event.get(field)
        if isinstance(value, str) and value.strip().casefold() in aliases:
            return True
    return any(
        isinstance(name, str) and name.strip().casefold() in aliases
        for name in (event.get("assistants") or [])
    )


def validate_checkpoint_sequence(checkpoints, expected_player, match_id, identity_aliases=None):
    """Validate cumulative KDA and distinguish recoverable OCR outliers from true regressions."""
    issues = []
    expected_key = str(expected_player or "").strip().casefold()
    expected_aliases = {str(value).strip().casefold() for value in (identity_aliases or {expected_key}) if value}
    reported_identities = set()
    previous_kda = None
    previous_time = None

    for index, checkpoint in enumerate(checkpoints):
        reported_player = str(checkpoint.get("controlled_player") or "").strip()
        reported_key = reported_player.casefold()
        video_time = checkpoint.get("video_time")
        current_time = parse_time(video_time)

        if current_time is None:
            issues.append({"code": "INVALID_CHECKPOINT_TIMESTAMP", "match_id": match_id,
                           "message": f"KDA checkpoint has an invalid video timestamp: {video_time!r}."})
            continue
        if previous_time is not None and current_time < previous_time:
            issues.append({"code": "CHECKPOINT_TIMESTAMP_ORDER", "match_id": match_id,
                           "message": f"KDA checkpoint timestamp {video_time} is earlier than the preceding checkpoint."})
            continue

        if expected_key and reported_key and reported_key not in expected_aliases:
            identity = (reported_key, video_time)
            if identity not in reported_identities:
                issues.append({"code": "CONTROLLED_PLAYER_IDENTITY_DRIFT", "match_id": match_id,
                               "message": f"Expected controlled player {expected_player!r}, but checkpoint at {video_time} identifies {reported_player!r}."})
                reported_identities.add(identity)
            continue
        if expected_key and not reported_key:
            kda = checkpoint.get("controlled_player_kda") or {}
            if all(type(kda.get(metric)) is int for metric in ("kills", "deaths", "assists")):
                issues.append({"code": "CONTROLLED_PLAYER_IDENTITY_MISSING", "match_id": match_id,
                               "message": f"KDA checkpoint at {video_time} has no controlled-player identity."})
            continue

        kda = checkpoint.get("controlled_player_kda") or {}
        if not all(type(kda.get(metric)) is int and kda[metric] >= 0 for metric in ("kills", "deaths", "assists")):
            issues.append({"code": "INVALID_KDA_CHECKPOINT", "match_id": match_id,
                           "message": f"KDA checkpoint at {video_time} contains missing, non-integer, or negative counters."})
            continue
        current = {metric: kda[metric] for metric in ("kills", "deaths", "assists")}
        if previous_kda is not None:
            regressions = [metric for metric in ("kills", "deaths", "assists") if current[metric] < previous_kda[metric]]
            if regressions:
                recovered_later = False
                for future in checkpoints[index + 1:]:
                    future_name = str(future.get("controlled_player") or "").strip().casefold()
                    future_kda = future.get("controlled_player_kda") or {}
                    if expected_key and future_name not in expected_aliases:
                        continue
                    if not all(type(future_kda.get(metric)) is int and future_kda[metric] >= 0 for metric in ("kills", "deaths", "assists")):
                        continue
                    if all(future_kda[metric] >= previous_kda[metric] for metric in ("kills", "deaths", "assists")):
                        recovered_later = True
                        break
                if recovered_later:
                    checkpoint["validation_status"] = "REJECTED_OCR_OUTLIER"
                    checkpoint["validation_note"] = "KDA reading regressed but a later checkpoint recovered above the last trusted cumulative value."
                    issues.append({"code": "KDA_CHECKPOINT_OCR_OUTLIER", "match_id": match_id,
                                   "message": f"Checkpoint at {video_time} is an OCR outlier; later readings recover above the trusted KDA {previous_kda}."})
                    continue
                issues.append({"code": "KDA_COUNTER_REGRESSION", "match_id": match_id,
                               "message": f"KDA counter regression at {video_time}: " + "; ".join(f"{metric} decreased from {previous_kda[metric]} to {current[metric]}" for metric in regressions)})
                continue
        previous_kda = current
        previous_time = current_time
    return issues


def clear_rejected_outlier_conflicts(checkpoints, validation, aliases):
    """Clear same-second conflicts only when the conflicting timestamp was rejected as OCR noise and trusted neighbors remain monotonic."""
    rejected = [
        item for item in checkpoints
        if item.get("validation_status") == "REJECTED_OCR_OUTLIER"
        and parse_time(item.get("video_time")) is not None
        and str(item.get("controlled_player") or "").strip().casefold() in aliases
    ]
    trusted = [
        item for item in checkpoints
        if item.get("validation_status") != "REJECTED_OCR_OUTLIER"
        and parse_time(item.get("video_time")) is not None
        and str(item.get("controlled_player") or "").strip().casefold() in aliases
        and all(
            type((item.get("controlled_player_kda") or {}).get(metric)) is int
            and (item.get("controlled_player_kda") or {}).get(metric) >= 0
            for metric in ("kills", "deaths", "assists")
        )
    ]
    kept_conflicts = []
    cleared = []
    for conflict in validation.get("conflicts", []):
        matched = None
        if str(conflict).startswith((
            "Same-second death readings at ",
            "Conflicting KDA readings at the same video timestamp ",
            "Incomplete KDA readings at the same video timestamp ",
        )):
            matched = next(
                (item for item in rejected if f"at {item.get('video_time')} " in str(conflict)
                 or str(conflict).endswith(f"at {item.get('video_time')}.") ),
                None,
            )
        if matched is None:
            kept_conflicts.append(conflict)
            continue
        rejected_time = parse_time(matched.get("video_time"))
        before = [
            item for item in trusted if parse_time(item.get("video_time")) < rejected_time
        ]
        after = [
            item for item in trusted if parse_time(item.get("video_time")) > rejected_time
        ]
        if not before or not after:
            kept_conflicts.append(conflict)
            continue
        previous = max(before, key=lambda item: parse_time(item.get("video_time")))
        following = min(after, key=lambda item: parse_time(item.get("video_time")))
        previous_kda = previous.get("controlled_player_kda") or {}
        following_kda = following.get("controlled_player_kda") or {}
        monotonic = all(
            following_kda[metric] >= previous_kda[metric]
            for metric in ("kills", "deaths", "assists")
        )
        if not monotonic:
            kept_conflicts.append(conflict)
            continue
        cleared.append({
            "video_time": matched.get("video_time"),
            "rejected_reading": dict(matched.get("controlled_player_kda") or {}),
            "previous_trusted_video_time": previous.get("video_time"),
            "next_trusted_video_time": following.get("video_time"),
            "reason": "Same-second conflict was caused by a rejected OCR outlier; surrounding trusted KDA checkpoints remain monotonic.",
        })
    validation["conflicts"] = kept_conflicts
    validation.setdefault("same_second_transitions", []).extend(cleared)
    return cleared


def reconcile_event_ledger(checkpoints, events, aliases, match_id):
    """Keep confirmed event claims within cumulative scoreboard deltas; preserve uniquely role-validated claims."""
    direct_evidence = {"DIRECT_HUD", "KILL_FEED", "DEATH_RECAP"}
    demoted = []
    intervals = []
    unattributed = {"kills": 0, "deaths": 0, "assists": 0}

    def is_player(value):
        return isinstance(value, str) and value.strip().casefold() in aliases

    def role_valid_for_metric(event, metric):
        if event.get("role_validation") != "PASS":
            return False
        role = str(event.get("controlled_player_role") or "").upper()
        slot = str(event.get("controlled_player_visual_slot") or "").upper()
        if metric == "kills":
            return role == "KILLER" and slot == "PRIMARY_KILLER" and is_player(event.get("killer"))
        if metric == "deaths":
            return role == "VICTIM" and slot == "VICTIM" and is_player(event.get("victim"))
        return (
            role == "ASSISTANT"
            and slot in ("ASSISTANT_1", "ASSISTANT_2", "ASSISTANT_OTHER")
            and any(is_player(name) for name in (event.get("assistants") or []))
        )

    for event in events:
        if (str(event.get("attribution_status", "")).upper() == "CONFIRMED"
                and str(event.get("evidence_type", "")).upper() not in direct_evidence):
            event["attribution_status"] = "UNKNOWN"
            event["reconciliation_note"] = "Demoted: evidence type does not directly support event attribution."
            demoted.append({"event_id": event.get("event_id"), "video_time": event.get("video_time"),
                            "reason": "CONFIRMED_WITHOUT_DIRECT_EVIDENCE"})

    ordered = sorted(
        [item for item in checkpoints if parse_time(item.get("video_time")) is not None],
        key=lambda item: parse_time(item.get("video_time")),
    )
    for before, after in zip(ordered, ordered[1:]):
        start = parse_time(before.get("video_time"))
        end = parse_time(after.get("video_time"))
        before_kda = before.get("controlled_player_kda") or {}
        after_kda = after.get("controlled_player_kda") or {}
        expected = {}
        for metric in ("kills", "deaths", "assists"):
            left, right = before_kda.get(metric), after_kda.get(metric)
            expected[metric] = right - left if type(left) is int and type(right) is int else None
        window_events = [
            event for event in events
            if not event.get("outside_kda_span")
            and parse_time(event.get("video_time")) is not None
            and start < parse_time(event.get("video_time")) <= end
        ]
        candidates = {"kills": [], "deaths": [], "assists": []}
        for event in window_events:
            if str(event.get("attribution_status", "")).upper() != "CONFIRMED":
                continue
            if str(event.get("evidence_type", "")).upper() not in direct_evidence:
                continue
            event_type = str(event.get("event_type", "")).upper()
            if event_type == "KILL" and is_player(event.get("killer")) and is_hero_victim(event.get("victim")):
                candidates["kills"].append(event)
            if event_type in ("KILL", "DEATH") and is_player(event.get("victim")):
                candidates["deaths"].append(event)
            if any(is_player(name) for name in (event.get("assistants") or [])):
                candidates["assists"].append(event)

        interval = {"from_video_time": before.get("video_time"), "to_video_time": after.get("video_time"),
                    "expected_kda_delta": expected, "demoted_claims": []}
        for metric in ("kills", "deaths", "assists"):
            limit = expected[metric]
            if limit is None or limit < 0:
                continue
            claims = candidates[metric]
            if len(claims) > limit:
                preferred = [event for event in claims if role_valid_for_metric(event, metric)]
                # Preserve role-validated events only when they fit the scoreboard delta.
                # If there are more validated claims than the delta, attribution is still ambiguous.
                if preferred and len(preferred) <= limit:
                    claims_to_demote = [event for event in claims if event not in preferred]
                else:
                    claims_to_demote = claims
                for event in claims_to_demote:
                    event["attribution_status"] = "PROBABLE"
                    event["reconciliation_note"] = (
                        f"Demoted: {len(claims)} confirmed {metric} claim(s) exceed scoreboard delta {limit} "
                        f"for {before.get('video_time')}–{after.get('video_time')}; "
                        f"{len(preferred)} uniquely role-validated claim(s) retained."
                    )
                    item = {"event_id": event.get("event_id"), "video_time": event.get("video_time"),
                            "metric": metric, "reason": "EVENT_COUNT_EXCEEDS_SCOREBOARD_DELTA"}
                    demoted.append(item)
                    interval["demoted_claims"].append(item)
        intervals.append(interval)

    first_kda = (ordered[0].get("controlled_player_kda") or {}) if ordered else {}
    last_kda = (ordered[-1].get("controlled_player_kda") or {}) if ordered else {}
    expected_total = {
        metric: (last_kda.get(metric) - first_kda.get(metric))
        if type(last_kda.get(metric)) is int and type(first_kda.get(metric)) is int else None
        for metric in ("kills", "deaths", "assists")
    }
    observed = {"kills": 0, "deaths": 0, "assists": 0}
    span_start = parse_time(ordered[0].get("video_time")) if ordered else None
    span_end = parse_time(ordered[-1].get("video_time")) if ordered else None
    for event in events:
        if str(event.get("attribution_status", "")).upper() != "CONFIRMED":
            continue
        if str(event.get("evidence_type", "")).upper() not in direct_evidence:
            continue
        seconds = parse_time(event.get("video_time"))
        if seconds is None or span_start is None or span_end is None or not (span_start <= seconds <= span_end):
            continue
        event_type = str(event.get("event_type", "")).upper()
        if event_type == "KILL" and is_player(event.get("killer")) and is_hero_victim(event.get("victim")):
            observed["kills"] += 1
        if event_type in ("KILL", "DEATH") and is_player(event.get("victim")):
            observed["deaths"] += 1
        if any(is_player(name) for name in (event.get("assistants") or [])):
            observed["assists"] += 1
    for metric in observed:
        if expected_total[metric] is not None and expected_total[metric] > observed[metric]:
            unattributed[metric] = expected_total[metric] - observed[metric]
    return {
        "status": "PARTIAL" if any(unattributed.values()) or demoted else "RECONCILED",
        "expected_kda_delta": expected_total,
        "confirmed_events_accounted_for": observed,
        "unattributed_kda_delta": unattributed,
        "intervals": intervals,
        "demoted_claims": demoted,
    }

def find_event_gap_intervals(checkpoints, events, aliases):
    """Return scoreboard intervals whose positive KDA deltas lack confirmed direct events."""
    direct_evidence = {"DIRECT_HUD", "KILL_FEED", "DEATH_RECAP"}

    def is_player(value):
        return isinstance(value, str) and value.strip().casefold() in aliases

    ordered = sorted(
        [item for item in checkpoints if parse_time(item.get("video_time")) is not None],
        key=lambda item: parse_time(item.get("video_time")),
    )
    gaps = []
    for before, after in zip(ordered, ordered[1:]):
        start = parse_time(before.get("video_time"))
        end = parse_time(after.get("video_time"))
        before_kda = before.get("controlled_player_kda") or {}
        after_kda = after.get("controlled_player_kda") or {}
        expected = {
            metric: (
                after_kda.get(metric) - before_kda.get(metric)
                if type(before_kda.get(metric)) is int and type(after_kda.get(metric)) is int
                else None
            )
            for metric in ("kills", "deaths", "assists")
        }
        if any(value is None or value < 0 for value in expected.values()):
            continue
        window_events = [
            event for event in events
            if not event.get("outside_kda_span")
            and parse_time(event.get("video_time")) is not None
            and start < parse_time(event.get("video_time")) <= end
        ]
        observed = {"kills": 0, "deaths": 0, "assists": 0}
        for event in window_events:
            if str(event.get("attribution_status", "")).upper() != "CONFIRMED":
                continue
            if str(event.get("evidence_type", "")).upper() not in direct_evidence:
                continue
            event_type = str(event.get("event_type", "")).upper()
            if event_type == "KILL" and is_player(event.get("killer")) and is_hero_victim(event.get("victim")):
                observed["kills"] += 1
            if event_type in ("KILL", "DEATH") and is_player(event.get("victim")):
                observed["deaths"] += 1
            if any(is_player(name) for name in (event.get("assistants") or [])):
                observed["assists"] += 1
        gap = {
            metric: max(0, expected[metric] - observed[metric])
            for metric in ("kills", "deaths", "assists")
        }
        if any(gap.values()):
            gaps.append({
                "before": before,
                "after": after,
                "expected_kda_delta": expected,
                "confirmed_events": observed,
                "unattributed_kda_delta": gap,
                "existing_events": [
                    {
                        "video_time": event.get("video_time"),
                        "event_type": event.get("event_type"),
                        "killer": event.get("killer"),
                        "victim": event.get("victim"),
                        "assistants": event.get("assistants") or [],
                        "attribution_status": event.get("attribution_status"),
                        "evidence_type": event.get("evidence_type"),
                    }
                    for event in window_events
                    if (
                        is_player(event.get("killer"))
                        or is_player(event.get("victim"))
                        or any(is_player(name) for name in (event.get("assistants") or []))
                    )
                ],
            })
    return sorted(
        gaps,
        key=lambda item: sum(item["unattributed_kda_delta"].values()),
        reverse=True,
    )


def is_hero_victim(name):
    text = str(name or "").strip().casefold()
    return bool(text) and not any(token in text for token in NON_HERO_VICTIM_TOKENS)


def is_non_hero_kill(event, aliases):
    killer = event.get("killer")
    victim = str(event.get("victim") or "").strip()
    return (
        str(event.get("event_type", "")).upper() == "KILL"
        and isinstance(killer, str)
        and killer.strip().casefold() in aliases
        and bool(victim)
        and not is_hero_victim(victim)
    )


def collapse_same_time_checkpoints(checkpoints, validation):
    """Resolve rounded-second duplicates using adjacent cumulative KDA evidence."""
    grouped = {}
    for checkpoint in checkpoints:
        grouped.setdefault(checkpoint.get("video_time"), []).append(checkpoint)
    groups = sorted(grouped.items(), key=lambda item: parse_time(item[0]) or 0)
    collapsed = []
    validation.setdefault("same_second_transitions", [])

    def values_of(item):
        kda = item.get("controlled_player_kda") or {}
        values = tuple(kda.get(metric) for metric in ("kills", "deaths", "assists"))
        return values if all(type(value) is int and value >= 0 for value in values) else None

    def dominates(left, right):
        return all(a >= b for a, b in zip(left, right))

    for group_index, (video_time, group) in enumerate(groups):
        active_group = [
            item for item in group
            if item.get("validation_status") != "REJECTED_OCR_OUTLIER"
        ]
        if len(active_group) == 0:
            continue
        if len(active_group) == 1 and len(group) > 1:
            selected = active_group[0]
            validation["conflicts"] = [
                conflict for conflict in validation.get("conflicts", [])
                if not (
                    any(prefix in str(conflict) for prefix in (
                        "Incomplete KDA readings at the same video timestamp",
                        "Same-second death readings at",
                        "Conflicting KDA readings at the same video timestamp",
                    ))
                    and f"at {video_time} " in str(conflict)
                )
            ]
            selected_values = values_of(selected)
            validation["same_second_transitions"].append({
                "video_time": video_time,
                "readings": [list(values) for item in group if (values := values_of(item)) is not None],
                "selected_cumulative_reading": list(selected_values) if selected_values is not None else None,
                "reason": "Rejected OCR outlier(s) before same-second conflict resolution.",
            })
            collapsed.append(selected)
            continue
        group = active_group
        if len(group) == 1:
            collapsed.append(group[0])
            continue
        verified = [(item, values_of(item)) for item in group if item.get("recheck_verified")]
        if len(verified) == 1 and verified[0][1] is not None:
            selected, selected_values = verified[0]
            validation["conflicts"] = [
                conflict for conflict in validation.get("conflicts", [])
                if not (
                    any(prefix in str(conflict) for prefix in (
                        "Incomplete KDA readings at the same video timestamp",
                        "Same-second death readings at",
                        "Conflicting KDA readings at the same video timestamp",
                    ))
                    and re.search(rf"(?<!\d){re.escape(str(video_time))}(?!\d)", str(conflict))
                )
            ]
            reason = (
                "Selected by the dedicated final post-match scoreboard recheck."
                if selected.get("recheck_type") == "POST_MATCH_FINAL"
                else "Selected by a dedicated visual scoreboard conflict recheck."
            )
            validation["same_second_transitions"].append({
                "video_time": video_time,
                "readings": [list(values) for item, values in [(entry, values_of(entry)) for entry in group] if values is not None],
                "selected_cumulative_reading": list(selected_values),
                "reason": reason,
            })
            collapsed.append(selected)
            continue
        readings = [(item, values_of(item)) for item in group]
        if any(values is None for _, values in readings):
            validation["conflicts"].append(f"Incomplete KDA readings at the same video timestamp {video_time}.")
            collapsed.append(max(group, key=lambda item: confidence_score(item.get("confidence"))))
            continue
        unique_values = {values for _, values in readings}
        if len(unique_values) == 1:
            post_match = [item for item, values in readings if str(item.get("evidence") or "").upper() == "POST_MATCH"]
            selected = max(post_match, key=lambda item: confidence_score(item.get("confidence"))) if post_match else max(
                group, key=lambda item: confidence_score(item.get("confidence"))
            )
            collapsed.append(selected)
            continue

        previous_values = None
        for previous in reversed(collapsed):
            candidate = values_of(previous)
            if candidate is not None:
                previous_values = candidate
                break
        next_values = None
        for _, next_group in groups[group_index + 1:]:
            next_candidates = [values_of(item) for item in next_group]
            next_candidates = [values for values in next_candidates if values is not None]
            if next_candidates:
                # Use the most conservative next reading as the upper cumulative bound.
                next_values = tuple(min(values[i] for values in next_candidates) for i in range(3))
                break

        compatible = []
        for item, values in readings:
            if previous_values is not None and not dominates(values, previous_values):
                continue
            if next_values is not None and not dominates(next_values, values):
                continue
            compatible.append((item, values))

        death_values = [values[1] for _, values in readings]
        if death_values and max(death_values) - min(death_values) > 1 and len(compatible) != 1:
            validation["conflicts"].append(
                f"Same-second death readings at {video_time} differ by more than one; targeted visual recheck required."
            )
            collapsed.append(max(group, key=lambda item: confidence_score(item.get("confidence"))))
            continue

        pool = compatible if compatible else readings
        dominators = [
            (item, values) for item, values in pool
            if all(dominates(values, other_values) for _, other_values in pool)
        ]
        if len(dominators) == 1 and compatible:
            selected, selected_values = dominators[0]
            validation["same_second_transitions"].append({
                "video_time": video_time,
                "readings": [list(values) for _, values in readings],
                "selected_cumulative_reading": list(selected_values),
                "reason": "Selected the cumulative reading compatible with adjacent checkpoints.",
            })
            collapsed.append(selected)
            continue

        if len(dominators) == 1 and not previous_values and not next_values:
            selected, selected_values = dominators[0]
            validation["same_second_transitions"].append({
                "video_time": video_time, "readings": [list(values) for _, values in readings],
                "selected_cumulative_reading": list(selected_values),
                "reason": "Readings are component-wise monotonic within a rounded video second.",
            })
            collapsed.append(selected)
            continue

        validation["conflicts"].append(
            f"Conflicting KDA readings at the same video timestamp {video_time}: {sorted(map(str, unique_values))}"
        )
        collapsed.append(max(group, key=lambda item: (
            confidence_score(item.get("confidence")),
            sum(value is not None for value in (item.get("controlled_player_kda") or {}).values()),
        )))
    collapsed.sort(key=lambda item: parse_time(item.get("video_time")) or 0)
    return collapsed


def checkpoint_conflict_prompt(player, hero, target_time):
    return f"""
You are a forensic scoreboard reader for an Arena of Valor replay.
Recheck the scoreboard at original-video timestamp {target_time}.
Controlled player: {player}. Controlled hero: {hero}.
Read the exact controlled player's row using BOTH player name and {hero} portrait/hero.
Return JSON only:
{{
  "scoreboard_checkpoint": {{
    "video_time": "MM:SS or null",
    "controlled_player": null,
    "controlled_hero": null,
    "controlled_player_kda": {{"kills": null, "deaths": null, "assists": null}},
    "evidence": "SCOREBOARD|POST_MATCH|OTHER",
    "confidence": "HIGH|MEDIUM|LOW",
    "notes": null
  }},
  "limitations": []
}}
Rules:
- The target timestamp is the center of this short clip. Inspect the scoreboard frame itself, not prior/next values.
- Read Kills, Deaths, Assists in their actual column order.
- Do not interpolate, apply monotonic assumptions, or choose the larger value automatically.
- If the player's row, hero portrait, or any KDA digit is unclear, return null for that field.
- Return evidence SCOREBOARD only if the in-game scoreboard is visibly open.
- Timestamps must be relative to this clip. Return valid JSON only.
"""


def run_checkpoint_conflict_rechecks(match, segment, player, hero):
    checkpoints = match["scoreboard_checkpoints"]
    grouped = {}
    for checkpoint in checkpoints:
        grouped.setdefault(checkpoint.get("video_time"), []).append(checkpoint)
    conflicts = []
    for video_time, group in grouped.items():
        signatures = {
            tuple((item.get("controlled_player_kda") or {}).get(metric) for metric in ("kills", "deaths", "assists"))
            for item in group
        }
        if len(signatures) > 1 and not any(item.get("recheck_verified") for item in group):
            conflicts.append(video_time)
    results = []
    aliases = controlled_identity_aliases(player, hero, match["players_and_heroes"])
    for target_time in conflicts[:3]:
        target_seconds = parse_time(target_time)
        if target_seconds is None:
            continue
        start = max(segment["_start"], target_seconds - 5)
        end = min(segment["_end"], target_seconds + 5)
        clip_path = CHUNK_DIR / f"{match['match_id']}-checkpoint-recheck-{fmt_time(target_seconds).replace(':', '-')}.mp4"
        try:
            extract_chunk(start, end - start, clip_path, fps=2)
            result = generate_json(clip_path, checkpoint_conflict_prompt(player, hero, target_time), 1800)
            recheck_stats["prompt_tokens"] += last_prompt_tokens
            recheck_stats["video_seconds"] += end - start
            checkpoint = result.get("scoreboard_checkpoint") if isinstance(result, dict) else None
            if isinstance(checkpoint, dict):
                normalize_local_timestamp(checkpoint, start)
                name = str(checkpoint.get("controlled_player") or "").strip().casefold()
                reported_hero = str(checkpoint.get("controlled_hero") or "").strip().casefold()
                kda = checkpoint.get("controlled_player_kda") or {}
                valid_kda = all(type(kda.get(metric)) is int and kda[metric] >= 0 for metric in ("kills", "deaths", "assists"))
                valid_identity = name in aliases and bool(reported_hero) and str(canonical_hero_name(reported_hero)).casefold() == str(canonical_hero_name(hero)).casefold()
                valid_evidence = str(checkpoint.get("evidence") or "").upper() in ("SCOREBOARD", "POST_MATCH")
                actual_time = parse_time(checkpoint.get("video_time"))
                valid_time = actual_time is not None and abs(actual_time - target_seconds) <= 5
                if valid_kda and valid_identity and valid_evidence and valid_time:
                    checkpoint["recheck_verified"] = True
                    checkpoint["recheck_target_time"] = target_time
                    checkpoints.append(checkpoint)
                    results.append({"target_time": target_time, "status": "CONFIRMED", "kda": dict(kda)})
                    continue
            results.append({"target_time": target_time, "status": "NOT_CONFIRMED"})
        except GeminiStop:
            raise
        except Exception as exc:
            results.append({"target_time": target_time, "status": "FAILED", "error": str(exc)[:200]})
            limitations.append(f"{match['match_id']}: checkpoint recheck at {target_time} failed: {exc}")
        finally:
            clip_path.unlink(missing_ok=True)
    match["validation"]["checkpoint_rechecks"] = results

def run_event_role_audit_rechecks(match, segment, player, hero, checkpoints, aliases):
    """Reinspect only intervals with missing assists/deaths using denser video sampling."""
    global role_audit_recheck_count, role_audit_recheck_failures
    gaps = find_event_gap_intervals(checkpoints, match["events"], aliases)
    eligible = [
        gap for gap in gaps
        if gap["unattributed_kda_delta"].get("assists", 0) > 0
        or gap["unattributed_kda_delta"].get("deaths", 0) > 0
    ]
    eligible.sort(
        key=lambda gap: (
            gap["unattributed_kda_delta"].get("assists", 0) * 2
            + gap["unattributed_kda_delta"].get("deaths", 0),
            gap["unattributed_kda_delta"].get("assists", 0),
        ),
        reverse=True,
    )
    attempted = 0
    for gap in eligible[:MAX_ROLE_AUDIT_RECHECKS]:
        before = gap["before"]
        after = gap["after"]
        before_time = parse_time(before.get("video_time"))
        after_time = parse_time(after.get("video_time"))
        if before_time is None or after_time is None or after_time <= before_time:
            continue
        start = max(segment["_start"], before_time - 4)
        end = min(segment["_end"], after_time + 6)
        if end <= start:
            continue
        attempted += 1
        clip_path = CHUNK_DIR / f"{match['match_id']}-role-audit-{attempted:02d}.mp4"
        try:
            extract_chunk(start, end - start, clip_path, fps=ROLE_AUDIT_RECHECK_FPS)
            role_audit_recheck_count += 1
            result = generate_json(
                clip_path,
                event_role_audit_prompt(player, hero, gap),
                5500,
                fps=ROLE_AUDIT_RECHECK_FPS,
            )
            recheck_stats["prompt_tokens"] += last_prompt_tokens
            recheck_stats["video_seconds"] += end - start
            incoming = result.get("events", []) if isinstance(result, dict) else []
            incoming = incoming if isinstance(incoming, list) else []
            for event in incoming:
                if not isinstance(event, dict):
                    continue
                normalize_local_timestamp(event, start)
                event["source_pass"] = "event_role_audit"
            incoming = [event for event in incoming if isinstance(event, dict)]
            normalize_controlled_aliases(incoming, player, hero, match["players_and_heroes"])
            controlled = [
                event for event in incoming
                if is_controlled_event(event, aliases) and not is_non_hero_kill(event, aliases)
            ]
            for event in controlled:
                validate_event_gap_role(event, aliases)
            merge_events(match["events"], controlled)
            for item in (result.get("limitations", []) if isinstance(result, dict) else []):
                limitations.append(
                    f"{match['match_id']} role-audit interval {before.get('video_time')}–{after.get('video_time')}: {item}"
                )
        except GeminiStop:
            raise
        except Exception as exc:
            role_audit_recheck_failures += 1
            limitations.append(
                f"{match['match_id']} role-audit interval {before.get('video_time')}–{after.get('video_time')} failed: {exc}"
            )
            print(f"::warning::Role-audit recheck failed: {exc}")
        finally:
            clip_path.unlink(missing_ok=True)
    return attempted


def run_targeted_kda_rechecks(match, segment, player, hero):
    global targeted_recheck_count, targeted_recheck_failures
    aliases = controlled_identity_aliases(player, hero, match["players_and_heroes"])
    original_events = list(match["events"])
    # Controlled-player events from the broad pass are replaced by the targeted-window ledger,
    # except where a targeted window could not run (see fallback below).
    background_events = [event for event in original_events if not is_controlled_event(event, aliases)]
    controlled_original = [event for event in original_events if is_controlled_event(event, aliases)]
    targeted_events = []
    failed_intervals = []
    attempted = 0
    skipped = 0
    run_checkpoint_conflict_rechecks(match, segment, player, hero)
    checkpoints = collapse_same_time_checkpoints(
        match["scoreboard_checkpoints"], match["validation"]
    )
    match["scoreboard_checkpoints"] = checkpoints
    if len(checkpoints) < 2:
        return
    for index in range(1, len(checkpoints)):
        before = checkpoints[index - 1]
        after = checkpoints[index]
        before_time = parse_time(before.get("video_time"))
        after_time = parse_time(after.get("video_time"))
        before_kda = before.get("controlled_player_kda") or {}
        after_kda = after.get("controlled_player_kda") or {}
        if before_time is None or after_time is None or after_time < before_time:
            continue
        delta = []
        for metric in ("kills", "deaths", "assists"):
            a, b = before_kda.get(metric), after_kda.get(metric)
            delta.append((b - a) if isinstance(a, (int, float)) and isinstance(b, (int, float)) else 0)
        if not any(value > 0 for value in delta):
            continue

        # Focus only on the interval where the scoreboard changed, with a small visual context buffer.
        start = max(segment["_start"], before_time - 6)
        end = min(segment["_end"], after_time + 8)
        if end <= start:
            failed_intervals.append((before_time, after_time))
            continue
        if attempted >= MAX_TARGETED_RECHECKS:
            skipped += 1
            failed_intervals.append((before_time, after_time))
            continue
        attempted += 1
        clip_path = CHUNK_DIR / f"{match['match_id']}-kda-recheck-{index:03d}.mp4"
        try:
            extract_chunk(start, end - start, clip_path, fps=RECHECK_FPS)
            targeted_recheck_count += 1
            result = generate_json(
                clip_path,
                targeted_recheck_prompt(
                    player, hero, before_kda, after_kda
                ),
                3500,
                fps=RECHECK_FPS,
            )
            recheck_stats["prompt_tokens"] += last_prompt_tokens
            recheck_stats["video_seconds"] += end - start
            incoming = result.get("events", []) if isinstance(result, dict) else []
            incoming = incoming if isinstance(incoming, list) else []
            for event in incoming:
                if isinstance(event, dict):
                    normalize_local_timestamp(event, start)
                    event["source_pass"] = "targeted_kda_recheck"
            incoming = [event for event in incoming if isinstance(event, dict)]
            normalize_controlled_aliases(incoming, player, hero, match["players_and_heroes"])
            controlled_incoming = [
                event for event in incoming
                if is_controlled_event(event, aliases) and not is_non_hero_kill(event, aliases)
            ]
            merge_events(targeted_events, controlled_incoming)
            for item in (result.get("limitations", []) if isinstance(result, dict) else []):
                limitations.append(
                    f"{match['match_id']} targeted KDA interval {before.get('video_time')}–{after.get('video_time')}: {item}"
                )
        except GeminiStop:
            raise
        except Exception as exc:
            targeted_recheck_failures += 1
            failed_intervals.append((before_time, after_time))
            limitations.append(
                f"{match['match_id']} targeted KDA interval {before.get('video_time')}–{after.get('video_time')} failed: {exc}"
            )
            print(f"::warning::Targeted KDA recheck failed: {exc}")
        finally:
            clip_path.unlink(missing_ok=True)

    if skipped:
        limitations.append(
            f"{match['match_id']}: targeted KDA recheck cap ({MAX_TARGETED_RECHECKS}) reached; "
            f"{skipped} interval(s) kept broad-pass events only."
        )

    # Keep broad-pass controlled-player events only where no targeted window covers them:
    #  - inside an interval whose targeted recheck failed or was skipped, or
    #  - outside the first-to-last checkpoint span (flagged so KDA reconciliation ignores them).
    checkpoint_times = [parse_time(item.get("video_time")) for item in checkpoints]
    checkpoint_times = [value for value in checkpoint_times if value is not None]
    span = (min(checkpoint_times), max(checkpoint_times)) if checkpoint_times else None
    fallback_events = []
    for event in controlled_original:
        if is_non_hero_kill(event, aliases):
            continue
        seconds = parse_time(event.get("video_time"))
        if seconds is None:
            continue
        if span and (seconds < span[0] or seconds > span[1]):
            event["outside_kda_span"] = True
        elif not any(low <= seconds <= high for low, high in failed_intervals):
            continue
        event.setdefault("source_pass", "broad_chunk")
        fallback_events.append(event)
    normalize_controlled_aliases(fallback_events, player, hero, match["players_and_heroes"])

    match["events"] = background_events
    merge_events(match["events"], targeted_events)
    merge_events(match["events"], fallback_events)
    normalize_controlled_aliases(match["events"], player, hero, match["players_and_heroes"])




def validate_event_gap_role(event, aliases):
    """Require explicit visual-slot evidence before accepting a second-pass player role."""
    role = str(event.get("controlled_player_role") or "").upper()
    slot = str(event.get("controlled_player_visual_slot") or "").upper()
    player_in_killer = isinstance(event.get("killer"), str) and event["killer"].strip().casefold() in aliases
    player_in_victim = isinstance(event.get("victim"), str) and event["victim"].strip().casefold() in aliases
    player_in_assistants = any(
        isinstance(name, str) and name.strip().casefold() in aliases
        for name in (event.get("assistants") or [])
    )
    valid = (
        (role == "KILLER" and slot == "PRIMARY_KILLER" and player_in_killer)
        or (role == "ASSISTANT" and slot in ("ASSISTANT_1", "ASSISTANT_2", "ASSISTANT_OTHER") and player_in_assistants)
        or (role == "VICTIM" and slot == "VICTIM" and player_in_victim)
    )
    if not valid:
        event["attribution_status"] = "UNKNOWN"
        event["role_validation"] = "UNVERIFIED_VISUAL_SLOT"
        return False
    event["role_validation"] = "PASS"
    return True


def event_role_audit_prompt(player, hero, gap):
    """A higher-frame-rate second look focused on the controlled hero's exact kill-feed slot."""
    return event_gap_recheck_prompt(player, hero, gap) + f"""

SECOND-PASS ROLE AUDIT — do not copy first-pass labels:
Controlled player's exact roster identity: {player}; controlled hero portrait: {hero}.
The scoreboard delta and first-pass events are context only. They MUST NOT determine whether the player was killer or assistant.
Inspect each distinct kill-feed row in the clip at the highest visual detail available. The controlled-player assistant portrait may be much smaller than the primary killer/victim portraits; inspect the secondary portrait strip row-by-row and do not skip small icons:
1. Locate the primary attacker portrait/name and the enemy victim portrait/name.
2. Locate every smaller/secondary participant portrait. Check each row independently.
3. Match the controlled hero portrait to its exact position in that row.
4. If the controlled portrait is in the primary attacker slot, report KILLER / PRIMARY_KILLER.
5. If it is in any secondary participant slot, report ASSISTANT / the corresponding ASSISTANT_* slot, and include the controlled player in assistants. Name the actual primary killer.
6. If it is the victim, report VICTIM / VICTIM.
7. If the portrait is too small, obscured, or absent, report AMBIGUOUS or NOT_VISIBLE and attribution_status UNKNOWN.

Do not infer a role from team color, proximity, damage, scoreboard increments, or the expected KDA delta.
Do not reuse one kill-feed row to create multiple kills. A victim cannot be killed twice within this short interval; if the same victim appears twice, compare whether the observations refer to one row.
Do not treat a banner and its matching kill-feed row as separate events.
Do not add an assistant unless that portrait/name is visibly in the secondary participant slot.
Return only events supported by visible game UI, with clip-relative timestamps and the required controlled_player_visual_slot field.
"""


def run_event_gap_rechecks(match, segment, player, hero, checkpoints, aliases):
    global event_gap_recheck_count, event_gap_recheck_failures
    gaps = find_event_gap_intervals(checkpoints, match["events"], aliases)
    attempted = 0
    for gap in gaps[:MAX_EVENT_GAP_RECHECKS]:
        before = gap["before"]
        after = gap["after"]
        before_time = parse_time(before.get("video_time"))
        after_time = parse_time(after.get("video_time"))
        if before_time is None or after_time is None or after_time <= before_time:
            continue
        start = max(segment["_start"], before_time - 4)
        end = min(segment["_end"], after_time + 6)
        if end <= start:
            continue
        attempted += 1
        clip_path = CHUNK_DIR / (
            f"{match['match_id']}-event-gap-{attempted:02d}.mp4"
        )
        try:
            extract_chunk(start, end - start, clip_path, fps=EVENT_GAP_RECHECK_FPS)
            event_gap_recheck_count += 1
            result = generate_json(
                clip_path,
                event_gap_recheck_prompt(player, hero, gap),
                5500,
                fps=EVENT_GAP_RECHECK_FPS,
            )
            recheck_stats["prompt_tokens"] += last_prompt_tokens
            recheck_stats["video_seconds"] += end - start
            incoming = result.get("events", []) if isinstance(result, dict) else []
            incoming = incoming if isinstance(incoming, list) else []
            for event in incoming:
                if not isinstance(event, dict):
                    continue
                normalize_local_timestamp(event, start)
                event["source_pass"] = "event_gap_recheck"
            incoming = [event for event in incoming if isinstance(event, dict)]
            normalize_controlled_aliases(incoming, player, hero, match["players_and_heroes"])
            controlled = [
                event for event in incoming
                if is_controlled_event(event, aliases) and not is_non_hero_kill(event, aliases)
            ]
            for event in controlled:
                validate_event_gap_role(event, aliases)
            merge_events(match["events"], controlled)
            for item in (result.get("limitations", []) if isinstance(result, dict) else []):
                limitations.append(
                    f"{match['match_id']} event-gap interval {before.get('video_time')}–{after.get('video_time')}: {item}"
                )
        except GeminiStop:
            raise
        except Exception as exc:
            event_gap_recheck_failures += 1
            limitations.append(
                f"{match['match_id']} event-gap interval {before.get('video_time')}–{after.get('video_time')} failed: {exc}"
            )
            print(f"::warning::Event-gap recheck failed: {exc}")
        finally:
            clip_path.unlink(missing_ok=True)
    return attempted


def final_scoreboard_prompt(player, hero):
    return f"""
You are a final-scoreboard verification specialist for an Arena of Valor replay.
Inspect this clip for the POST-MATCH victory/defeat summary scoreboard shown after the match has ended.
Controlled player identity: {player}. Controlled hero: {hero}.
Return JSON only:
{{
  "scoreboard_checkpoint": {{
    "video_time": "MM:SS or null",
    "controlled_player": null,
    "controlled_hero": null,
    "controlled_player_kda": {{"kills": null, "deaths": null, "assists": null}},
    "evidence": "POST_MATCH|SCOREBOARD|OTHER",
    "confidence": "HIGH|MEDIUM|LOW",
    "notes": null
  }},
  "limitations": []
}}

Rules:
- Find the final post-match result screen, not an earlier in-game scoreboard.
- Read only the row matching the controlled player's name AND {hero} hero portrait/row.
- Do not substitute a teammate, opponent, team score, or hero name for the player identity.
- Read the three KDA columns in order: Kills, Deaths, Assists. Do not transpose Deaths and Assists.
- Use evidence POST_MATCH only when the match has ended and the post-match summary is visibly shown.
- If the final screen or correct player row is not visible, return null values and explain why.
- Never infer final KDA from the last in-game checkpoint or team score.
- Timestamp must be relative to this clip. Return valid JSON only.
"""


def has_confirmed_post_match_checkpoint(checkpoints, identity_aliases):
    for checkpoint in checkpoints:
        player = str(checkpoint.get("controlled_player") or "").strip().casefold()
        kda = checkpoint.get("controlled_player_kda") or {}
        if (player in identity_aliases
                and str(checkpoint.get("evidence") or "").upper() == "POST_MATCH"
                and all(type(kda.get(metric)) is int and kda[metric] >= 0 for metric in ("kills", "deaths", "assists"))):
            return True
    return False


def ensure_final_scoreboard_checkpoint(match, segment, player, hero):
    existing = collapse_same_time_checkpoints(match["scoreboard_checkpoints"], match["validation"])
    match["scoreboard_checkpoints"] = existing
    aliases = controlled_identity_aliases(player, hero, match["players_and_heroes"])
    if has_confirmed_post_match_checkpoint(existing, aliases):
        match["validation"]["final_scoreboard_recheck"] = {"status": "FOUND_IN_CHUNK"}
        return

    # The match outro is usually in the final ~100 seconds; inspect it independently at 2 FPS.
    end = segment["_end"]
    start = max(segment["_start"], end - 100)
    clip_path = CHUNK_DIR / f"{match['match_id']}-final-scoreboard-recheck.mp4"
    try:
        extract_chunk(start, end - start, clip_path, fps=2)
        result = generate_json(clip_path, final_scoreboard_prompt(player, hero), 2500)
        recheck_stats["prompt_tokens"] += last_prompt_tokens
        recheck_stats["video_seconds"] += end - start
        checkpoint = result.get("scoreboard_checkpoint") if isinstance(result, dict) else None
        if isinstance(checkpoint, dict):
            normalize_local_timestamp(checkpoint, start)
            reported_name = str(checkpoint.get("controlled_player") or "").strip().casefold()
            reported_hero = str(checkpoint.get("controlled_hero") or "").strip().casefold()
            kda = checkpoint.get("controlled_player_kda") or {}
            valid_kda = all(type(kda.get(metric)) is int and kda[metric] >= 0 for metric in ("kills", "deaths", "assists"))
            valid_identity = reported_name in aliases and bool(reported_hero) and str(canonical_hero_name(reported_hero)).casefold() == str(canonical_hero_name(hero)).casefold()
            valid_evidence = str(checkpoint.get("evidence") or "").upper() == "POST_MATCH"
            if valid_kda and valid_identity and valid_evidence and parse_time(checkpoint.get("video_time")) is not None:
                checkpoint["recheck_verified"] = True
                checkpoint["recheck_type"] = "POST_MATCH_FINAL"
                match["scoreboard_checkpoints"].append(checkpoint)
                match["validation"]["final_scoreboard_recheck"] = {
                    "status": "CONFIRMED", "video_time": checkpoint.get("video_time"), "kda": dict(kda),
                }
                return
        match["validation"]["final_scoreboard_recheck"] = {"status": "NOT_CONFIRMED"}
        limitations.append(f"{match['match_id']}: independent final post-match scoreboard recheck did not confirm the controlled player's KDA.")
    except GeminiStop:
        raise
    except Exception as exc:
        match["validation"]["final_scoreboard_recheck"] = {"status": "FAILED", "error": str(exc)[:300]}
        limitations.append(f"{match['match_id']}: final post-match scoreboard recheck failed: {exc}")
    finally:
        clip_path.unlink(missing_ok=True)

def download_video():
    """Download VIDEO_URL to VIDEO_PATH, resuming with an HTTP Range request when the connection drops."""
    VIDEO_PATH.unlink(missing_ok=True)
    written = 0
    last_error = None
    for attempt in range(1, DOWNLOAD_ATTEMPTS + 1):
        headers = {"Accept-Encoding": "identity"}
        if written:
            headers["Range"] = f"bytes={written}-"
        try:
            with requests.get(VIDEO_URL, stream=True, timeout=(20, 120), allow_redirects=True, headers=headers) as download:
                if written and download.status_code == 416:
                    # Resume point rejected: start over from byte 0 on the next attempt.
                    written = 0
                    VIDEO_PATH.unlink(missing_ok=True)
                    raise requests.RequestException("HTTP 416 on resume; restarting download from the beginning")
                download.raise_for_status()
                if urlparse(download.url).scheme != "https":
                    raise SystemExit("The download redirected to a non-HTTPS URL.")
                content_type = download.headers.get("Content-Type", "").split(";")[0].strip().lower()
                if content_type not in ("video/mp4", "application/octet-stream", "binary/octet-stream"):
                    raise SystemExit(f"URL did not return an MP4/binary file (Content-Type: {content_type or 'missing'}).")

                total = None
                if download.status_code == 206:
                    content_range = re.match(r"bytes (\d+)-\d+/(\d+|\*)", download.headers.get("Content-Range", ""))
                    if not content_range or int(content_range.group(1)) != written:
                        raise requests.RequestException("Server returned an unexpected Content-Range on resume")
                    if content_range.group(2).isdigit():
                        total = int(content_range.group(2))
                else:
                    # A fresh 200 response (first attempt, or the server ignored Range): restart from byte 0.
                    written = 0
                    content_length = download.headers.get("Content-Length", "")
                    if content_length.isdigit():
                        total = int(content_length)
                if total is not None and total > MAX_BYTES:
                    raise SystemExit("Video exceeds the 1800 MiB download limit.")

                with VIDEO_PATH.open("ab" if download.status_code == 206 else "wb") as output:
                    for block in download.iter_content(chunk_size=1024 * 1024):
                        if not block:
                            continue
                        written += len(block)
                        if written > MAX_BYTES:
                            raise SystemExit("Video exceeded the 1800 MiB download limit.")
                        output.write(block)
                if total is not None and written != total:
                    raise requests.RequestException(f"Short read: got {written} of {total} bytes")
                return
        except requests.RequestException as exc:
            last_error = exc
            print(f"::warning::Download attempt {attempt}/{DOWNLOAD_ATTEMPTS} failed at {written} bytes: {exc}")
            if attempt < DOWNLOAD_ATTEMPTS:
                time.sleep(min(30, 5 * attempt))
    raise SystemExit(f"Could not download direct MP4 URL after {DOWNLOAD_ATTEMPTS} attempts: {last_error}")



def run_youtube_smoke_test():
    """Verify direct public YouTube URL ingestion with exactly one Gemini model request."""
    global generation_seconds
    initialize_gemini_budget()
    youtube_url = os.environ.get("YOUTUBE_VIDEO_URL") or VIDEO_URL
    parsed = urlparse(youtube_url)
    if parsed.scheme != "https" or parsed.hostname not in ("youtu.be", "www.youtube.com", "youtube.com", "m.youtube.com"):
        raise SystemExit("YouTube smoke test requires a public HTTPS YouTube URL.")
    if not (parsed.path.startswith("/watch") or (parsed.hostname == "youtu.be" and parsed.path.strip("/"))):
        raise SystemExit("YouTube URL must be a watch or youtu.be video URL.")

    prompt = (
        "This is a one-request access and visual-understanding smoke test for a RoV / Arena of Valor match replay. "
        "Confirm whether you can actually inspect the gameplay video. Return concise JSON with keys: "
        "video_accessible (boolean), game_identified (boolean), visible_gameplay_description (string), "
        "visible_hud_elements (array of strings), approximate_video_content (string), limitations (array of strings). "
        "Do not guess details that are not visually present. If the video cannot be accessed, say so clearly."
    )
    reserve_gemini_request()
    started = time.monotonic()
    interaction = client.interactions.create(
        model=MODEL,
        input=[{"type": "video", "uri": youtube_url}, {"type": "text", "text": prompt}],
    )
    generation_seconds = round(time.monotonic() - started, 2)
    response_text = getattr(interaction, "output_text", None) or ""
    if not response_text.strip():
        raise RuntimeError("Gemini accepted the YouTube request but returned no output text.")

    result = {
        "analysis_status": "complete",
        "mode": "youtube_direct_smoke_test",
        "model": MODEL,
        "video_url": youtube_url,
        "ingestion_method": "Gemini Interactions API YouTube URI",
        "downloaded_by_runner": False,
        "elapsed_seconds": generation_seconds,
        "gemini_requests_reserved": gemini_requests_reserved,
        "response_text": response_text,
    }
    Path("rov-replay-benchmark-result.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(json.dumps(result, ensure_ascii=False))


def main():
    global generation_seconds
    if os.environ.get("YOUTUBE_SMOKE_TEST") == "1":
        run_youtube_smoke_test()
        return
    initialize_gemini_budget()
    parsed_url = urlparse(VIDEO_URL)
    if parsed_url.scheme != "https" or not parsed_url.netloc or parsed_url.username or parsed_url.password:
        raise SystemExit("Only public HTTPS direct-file URLs are supported.")

    download_started = time.monotonic()
    download_video()

    if not VIDEO_PATH.is_file() or VIDEO_PATH.stat().st_size == 0:
        raise SystemExit("Direct URL returned an empty file.")
    download_seconds = round(time.monotonic() - download_started, 2)
    video_size_bytes = VIDEO_PATH.stat().st_size
    duration_seconds = probe_duration(VIDEO_PATH)
    print(f"Downloaded MP4: {video_size_bytes} bytes in {download_seconds}s; duration={fmt_time(duration_seconds)}")

    overview = generate_json(VIDEO_PATH, overview_prompt(duration_seconds), 6000)
    if not isinstance(overview, dict):
        raise RuntimeError("Gemini overview response must be a JSON object.")
    controlled_hero = canonical_hero_name(overview.get("controlled_hero"))
    raw_segments = overview.get("segments")
    if not isinstance(raw_segments, list) or not raw_segments:
        raw_segments = [{
            "match_id": "match_1",
            "video_start": "00:00",
            "video_end": fmt_time(duration_seconds),
            "segment_confidence": "LOW",
            "boundary_evidence": "Fallback segment because the overview pass did not return usable match boundaries.",
        }]
        limitations.append("MATCH_BOUNDARY_FALLBACK: overview pass did not return usable segments.")

    segments = []
    for index, raw in enumerate(raw_segments, start=1):
        raw = raw if isinstance(raw, dict) else {}
        start = parse_time(raw.get("video_start"))
        end = parse_time(raw.get("video_end"))
        if start is None:
            start = 0
        if end is None:
            end = int(duration_seconds)
        start = max(0, min(start, int(duration_seconds)))
        end = max(start + 1, min(end, int(math.ceil(duration_seconds))))
        segments.append({
            "match_id": raw.get("match_id") or f"match_{index}",
            "video_start": fmt_time(start),
            "video_end": fmt_time(end),
            "segment_confidence": raw.get("segment_confidence", "LOW"),
            "boundary_evidence": raw.get("boundary_evidence"),
            "_start": start,
            "_end": end,
        })

    CHUNK_DIR.mkdir(exist_ok=True)
    matches = []
    total_chunks = 0
    for segment in segments:
        match = {
            "match_id": segment["match_id"],
            "game_identity": {"mode": None, "map": None, "patch": None, "evidence": None},
            "players_and_heroes": [],
            "scoreboard_checkpoints": [],
            "events": [],
            "objectives": [],
            "timestamp_mapping": [],
            "validation": {
                "kda_arithmetic_checks": [],
                "conflicts": [],
                "unsupported_claims": [],
                "overall_evidence_quality": "MEDIUM",
            },
        }
        cursor = segment["_start"]
        chunk_index = 0
        while cursor < segment["_end"]:
            chunk_index += 1
            total_chunks += 1
            clip_end = min(segment["_end"], cursor + CHUNK_SECONDS)
            clip_duration = clip_end - cursor
            clip_path = CHUNK_DIR / f"{segment['match_id']}-{chunk_index:03d}.mp4"
            try:
                extract_chunk(cursor, clip_duration, clip_path)
                prompt = chunk_prompt(
                    segment["match_id"], cursor, clip_duration,
                    overview.get("controlled_player"), controlled_hero,
                )
                chunk_result = generate_json(clip_path, prompt, 7000)
                if isinstance(chunk_result.get("game_identity"), dict):
                    for key, value in chunk_result["game_identity"].items():
                        if value is not None and (match["game_identity"].get(key) is None):
                            match["game_identity"][key] = value

                for player in chunk_result.get("players_and_heroes", []):
                    if isinstance(player, dict):
                        normalize_local_timestamp(player, cursor)
                        existing = next(
                            (entry for entry in match["players_and_heroes"]
                             if entry.get("player_name") == player.get("player_name")
                             and entry.get("hero_name") == player.get("hero_name")),
                            None,
                        )
                        if existing is None:
                            match["players_and_heroes"].append(player)
                        elif confidence_score(player.get("confidence")) > confidence_score(existing.get("confidence")):
                            existing.update(player)

                for checkpoint in chunk_result.get("scoreboard_checkpoints", []):
                    if isinstance(checkpoint, dict):
                        normalize_local_timestamp(checkpoint, cursor)
                        add_unique_by_time(match["scoreboard_checkpoints"], checkpoint, ("controlled_player", "controlled_player_kda"), tolerance=3)

                incoming_events = chunk_result.get("events", [])
                for event in incoming_events if isinstance(incoming_events, list) else []:
                    normalize_local_timestamp(event, cursor)
                merge_events(match["events"], incoming_events if isinstance(incoming_events, list) else [])

                for objective in chunk_result.get("objectives", []):
                    if isinstance(objective, dict):
                        normalize_local_timestamp(objective, cursor)
                        add_unique_by_time(match["objectives"], objective, ("objective_type", "team", "status"), tolerance=4)

                for anchor in chunk_result.get("timestamp_mapping", []):
                    if isinstance(anchor, dict):
                        normalize_local_timestamp(anchor, cursor)
                        add_unique_by_time(match["timestamp_mapping"], anchor, ("in_game_time", "anchor_type"), tolerance=2)

                for item in chunk_result.get("limitations", []):
                    limitations.append(f"{segment['match_id']} chunk {chunk_index}: {item}")
            except GeminiStop:
                raise
            except Exception as exc:
                limitations.append(f"{segment['match_id']} chunk {chunk_index} failed: {exc}")
                print(f"::warning::Chunk {segment['match_id']}#{chunk_index} failed: {exc}")
            finally:
                clip_path.unlink(missing_ok=True)

            if clip_end >= segment["_end"]:
                break
            cursor = clip_end - OVERLAP_SECONDS

        # Revisit every interval where scoreboard KDA changed using a short 2-FPS clip.
        first_kda_checkpoint = next(
            (item for item in match["scoreboard_checkpoints"]
             if isinstance(item.get("controlled_player_kda"), dict)),
            {},
        )
        target_player = (
            first_kda_checkpoint.get("controlled_player")
            or overview.get("controlled_player")
        )
        target_hero = controlled_hero
        if target_player:
            # Verify the final result first; event-attribution rechecks are secondary.
            ensure_final_scoreboard_checkpoint(match, segment, target_player, target_hero)
            run_targeted_kda_rechecks(match, segment, target_player, target_hero)
            # Deduplicate controlled-player aliases (also covers matches with < 2 checkpoints).
            normalize_controlled_aliases(match["events"], target_player, target_hero, match["players_and_heroes"])
        else:
            limitations.append(f"{segment['match_id']}: targeted KDA rechecks skipped because controlled-player identity was not established.")
        for event_index, event in enumerate(match["events"], start=1):
            event["event_id"] = f"{segment['match_id']}_e{event_index}"
        for collection in ("scoreboard_checkpoints", "events", "objectives", "timestamp_mapping"):
            match[collection].sort(key=lambda item: parse_time(item.get("video_time")) or 0)
        matches.append(match)

    deterministic_issues = []
    declared_count = overview.get("match_count")
    if isinstance(declared_count, str) and declared_count.isdigit():
        declared_count = int(declared_count)
    if declared_count is not None and (declared_count != len(segments) or declared_count != len(matches)):
        deterministic_issues.append({
            "code": "MATCH_COUNT_MISMATCH",
            "message": f"Overview declared {declared_count} matches, but {len(segments)} segments and {len(matches)} match objects were produced.",
        })

    for match in matches:
        match_id = match["match_id"]
        validation = match["validation"]
        checkpoints = match["scoreboard_checkpoints"]
        events = match["events"]

        # A controlled player's identity and KDA counters must remain stable/monotonic
        # throughout one match. Never hide an OCR identity switch or a counter reset.
        canonical_player = resolve_controlled_player_identity(
            overview.get("controlled_player"),
            overview.get("controlled_hero"),
            match["players_and_heroes"],
            checkpoints,
        )
        identity_aliases = controlled_identity_aliases(canonical_player, overview.get("controlled_hero"), match["players_and_heroes"])
        sequence_issues = validate_checkpoint_sequence(checkpoints, canonical_player, match_id, identity_aliases)
        clear_rejected_outlier_conflicts(checkpoints, validation, identity_aliases)
        checkpoints = collapse_same_time_checkpoints(checkpoints, validation)
        match["scoreboard_checkpoints"] = checkpoints
        identity_alias_checkpoints = [
            item for item in checkpoints
            if str(item.get("controlled_player") or "").strip().casefold() in identity_aliases
            and item.get("validation_status") != "REJECTED_OCR_OUTLIER"
        ]
        event_reconciliation = reconcile_event_ledger(identity_alias_checkpoints, events, identity_aliases, match_id)
        if event_reconciliation["status"] == "PARTIAL":
            segment_by_id = {item.get("match_id"): item for item in segments}
            segment = segment_by_id.get(match_id)
            if segment:
                before_gap_count = event_gap_recheck_count
                run_event_gap_rechecks(
                    match, segment, canonical_player, overview.get("controlled_hero"),
                    identity_alias_checkpoints, identity_aliases,
                )
                if event_gap_recheck_count > before_gap_count:
                    events.sort(key=lambda item: parse_time(item.get("video_time")) or 0)
                    for event_index, event in enumerate(events, start=1):
                        event["event_id"] = f"{match_id}_e{event_index}"
                    event_reconciliation = reconcile_event_ledger(
                        identity_alias_checkpoints, events, identity_aliases, match_id
                    )
                if event_reconciliation["status"] == "PARTIAL":
                    before_role_audit_count = role_audit_recheck_count
                    run_event_role_audit_rechecks(
                        match, segment, canonical_player, overview.get("controlled_hero"),
                        identity_alias_checkpoints, identity_aliases,
                    )
                    if role_audit_recheck_count > before_role_audit_count:
                        events.sort(key=lambda item: parse_time(item.get("video_time")) or 0)
                        for event_index, event in enumerate(events, start=1):
                            event["event_id"] = f"{match_id}_e{event_index}"
                        event_reconciliation = reconcile_event_ledger(
                            identity_alias_checkpoints, events, identity_aliases, match_id
                        )
        validation["event_reconciliation"] = event_reconciliation
        for issue in sequence_issues:
            validation["unsupported_claims"].append(issue["message"])
            if issue["code"] == "KDA_CHECKPOINT_OCR_OUTLIER":
                limitations.append(f"{match_id}: {issue['message']}")
                validation["overall_evidence_quality"] = "MEDIUM"
            else:
                deterministic_issues.append(issue)
                validation["overall_evidence_quality"] = "LOW"

        # Conflicting same-timestamp KDA readings are evidence problems, not just notes.
        for conflict in list(validation["conflicts"]):
            deterministic_issues.append({
                "code": "KDA_CHECKPOINT_CONFLICT",
                "match_id": match_id,
                "message": conflict,
            })
            validation["overall_evidence_quality"] = "LOW"

        for event in events:
            if str(event.get("attribution_status", "")).upper() == "CONFIRMED" and str(event.get("evidence_type", "")).upper() not in ("DIRECT_HUD", "KILL_FEED", "DEATH_RECAP"):
                issue = {
                    "code": "CONFIRMED_WITHOUT_DIRECT_EVIDENCE",
                    "match_id": match_id,
                    "message": f"Event {event.get('event_id', 'unknown')} is CONFIRMED without direct HUD or kill-feed evidence.",
                }
                deterministic_issues.append(issue)
                validation["unsupported_claims"].append(issue["message"])
                validation["overall_evidence_quality"] = "LOW"

        if len(checkpoints) < 2:
            issue = {
                "code": "INSUFFICIENT_KDA_CHECKPOINTS",
                "match_id": match_id,
                "message": f"Only {len(checkpoints)} readable controlled-player KDA checkpoint(s) were extracted.",
            }
            deterministic_issues.append(issue)
            validation["unsupported_claims"].append(issue["message"])
            validation["overall_evidence_quality"] = "LOW"
            continue

        player = canonical_player
        identity_checkpoints = [
            item for item in checkpoints
            if player
            and str(item.get("controlled_player") or "").strip().casefold() in identity_aliases
            and item.get("validation_status") != "REJECTED_OCR_OUTLIER"
        ]
        if len(identity_checkpoints) < 2:
            issue = {
                "code": "INSUFFICIENT_STABLE_IDENTITY_CHECKPOINTS",
                "match_id": match_id,
                "message": f"Only {len(identity_checkpoints)} KDA checkpoint(s) match the controlled-player identity {player!r}.",
            }
            deterministic_issues.append(issue)
            validation["unsupported_claims"].append(issue["message"])
            validation["overall_evidence_quality"] = "LOW"
            continue
        first, last = identity_checkpoints[0], identity_checkpoints[-1]
        if not has_confirmed_post_match_checkpoint(identity_checkpoints, identity_aliases):
            issue = {
                "code": "MISSING_POST_MATCH_KDA",
                "match_id": match_id,
                "message": "No directly verified POST_MATCH KDA checkpoint exists for the controlled player.",
            }
            deterministic_issues.append(issue)
            validation["unsupported_claims"].append(issue["message"])
            validation["overall_evidence_quality"] = "LOW"
        if not player or not first.get("controlled_player") or not last.get("controlled_player"):
            issue = {
                "code": "CONTROLLED_PLAYER_MISMATCH",
                "match_id": match_id,
                "message": "Controlled-player identity is missing or changes between KDA checkpoints.",
            }
            deterministic_issues.append(issue)
            validation["conflicts"].append(issue["message"])
            validation["overall_evidence_quality"] = "LOW"
            continue

        first_kda = first.get("controlled_player_kda") or {}
        last_kda = last.get("controlled_player_kda") or {}
        expected = {}
        for metric in ("kills", "deaths", "assists"):
            a, b = first_kda.get(metric), last_kda.get(metric)
            expected[metric] = b - a if isinstance(a, (int, float)) and isinstance(b, (int, float)) else None

        aliases = identity_aliases

        def is_controlled_identity(value):
            return isinstance(value, str) and value.strip().casefold() in aliases

        observed = event_reconciliation["confirmed_events_accounted_for"]
        unattributed = event_reconciliation["unattributed_kda_delta"]
        hard_gaps = [
            f"{metric}: checkpoint value missing or negative"
            for metric in ("kills", "deaths", "assists")
            if expected[metric] is None or expected[metric] < 0
        ]
        check = {
            "controlled_player": player,
            "from_video_time": first.get("video_time"),
            "to_video_time": last.get("video_time"),
            "expected_kda_delta": expected,
            "events_accounted_for": observed,
            "unattributed_kda_delta": unattributed,
            "status": "PARTIAL" if event_reconciliation["status"] == "PARTIAL" else "RECONCILED",
        }
        if hard_gaps:
            check["details"] = hard_gaps
            issue = {
                "code": "INVALID_KDA_DELTA",
                "match_id": match_id,
                "message": "KDA checkpoint endpoints are missing or decrease: " + "; ".join(hard_gaps),
            }
            deterministic_issues.append(issue)
            validation["unsupported_claims"].append(issue["message"])
            validation["overall_evidence_quality"] = "LOW"
        if event_reconciliation["status"] == "PARTIAL":
            missing = ", ".join(f"{key}: {value}" for key, value in unattributed.items() if value)
            note = (
                f"{match_id}: scoreboard KDA is supported, but event attribution remains partial "
                f"(unattributed deltas: {missing or 'conflicting claims demoted'})."
            )
            if note not in limitations:
                limitations.append(note)
            validation["overall_evidence_quality"] = "MEDIUM"
        validation["kda_arithmetic_checks"].append(check)

        if limitations:
            validation["overall_evidence_quality"] = "LOW"

    analysis_status = "complete" if not deterministic_issues and not limitations else "partial"
    recheck_seconds = recheck_stats["video_seconds"]
    response = {
        "analysis_status": analysis_status,
        "video_overview": {
            "visible_duration_estimate": fmt_time(duration_seconds),
            "match_count": len(segments),
            "segments": [
                {key: segment[key] for key in ("match_id", "video_start", "video_end", "segment_confidence", "boundary_evidence")}
                for segment in segments
            ],
        },
        "controlled_player_candidate": overview.get("controlled_player"),
        "controlled_hero_candidate": controlled_hero,
        "matches": matches,
        "limitations": limitations,
        "model_self_assessment": {"unreadable_periods": [], "ambiguous_events": [], "claims_not_confirmed": []},
        "deterministic_validation": {
            "status": "BLOCKED" if deterministic_issues else "PASSED",
            "issues": deterministic_issues,
        },
        "processing": {
            "strategy": "full-video boundary scan + 120-second event chunks with 12-second overlap",
            "thinking_level": "MINIMAL",
            "chunk_count": total_chunks,
            "chunk_sampling_fps": 1,
            "targeted_kda_recheck_count": targeted_recheck_count,
            "targeted_kda_recheck_failures": targeted_recheck_failures,
            "event_gap_recheck_count": event_gap_recheck_count,
            "event_gap_recheck_failures": event_gap_recheck_failures,
            "event_gap_recheck_max_per_match": MAX_EVENT_GAP_RECHECKS,
            "event_gap_recheck_fps": EVENT_GAP_RECHECK_FPS,
            "role_audit_recheck_count": role_audit_recheck_count,
            "role_audit_recheck_failures": role_audit_recheck_failures,
            "role_audit_recheck_max_per_match": MAX_ROLE_AUDIT_RECHECKS,
            "role_audit_recheck_fps": ROLE_AUDIT_RECHECK_FPS,
            "targeted_recheck_fps": RECHECK_FPS,
            "targeted_recheck_max_per_match": MAX_TARGETED_RECHECKS,
            "fps_metadata": dict(fps_stats),
            # About 260 tokens per clip second means 1 FPS sampling; about 520 means 2 FPS.
            "recheck_prompt_tokens_per_clip_second": round(recheck_stats["prompt_tokens"] / recheck_seconds, 1) if recheck_seconds else None,
        },
    }

    result = {
        "benchmark": "rov-replay-video-poc",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "model": MODEL,
        "thinking_level": "MINIMAL",
        "video_url": VIDEO_URL,
        "download_seconds": download_seconds,
        "video_size_bytes": video_size_bytes,
        "elapsed_seconds": round(generation_seconds, 2),
        "usage": usage_total,
        "gemini_generate_content_requests_reserved": gemini_requests_reserved,
        "response_json_status": "valid_json",
        "response": response,
    }
    with open("rov-replay-benchmark-result.json", "w", encoding="utf-8") as output:
        json.dump(result, output, ensure_ascii=False, indent=2)

    print(json.dumps({
        "model": MODEL,
        "thinking_level": "MINIMAL",
        "elapsed_seconds": round(generation_seconds, 2),
        "usage": usage_total,
        "gemini_generate_content_requests_reserved": gemini_requests_reserved,
        "response_json_status": "valid_json",
        "analysis_status": analysis_status,
        "match_count": len(matches),
        "chunk_count": total_chunks,
        "targeted_kda_recheck_count": targeted_recheck_count,
        "targeted_kda_recheck_failures": targeted_recheck_failures,
        "deterministic_validation": response["deterministic_validation"]["status"],
        "validation_issue_count": len(deterministic_issues),
    }, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    finally:
        VIDEO_PATH.unlink(missing_ok=True)
        for chunk in CHUNK_DIR.glob("*.mp4") if CHUNK_DIR.exists() else []:
            chunk.unlink(missing_ok=True)
        if CHUNK_DIR.exists():
            CHUNK_DIR.rmdir()
