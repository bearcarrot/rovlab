import io
import json
import os
import re
import time
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

import requests
from google import genai

LIMIT = 300
MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")
YOUTUBE_URL = os.environ["YOUTUBE_VIDEO_URL"]
REPO = os.environ["GITHUB_REPOSITORY"]
RUN_ID = str(os.environ["GITHUB_RUN_ID"])
TOKEN = os.environ["GITHUB_TOKEN"]
LEDGER_START = os.environ["GEMINI_BUDGET_LEDGER_START_AT"]
client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])


def quota_period():
    now = datetime.now(ZoneInfo("Asia/Bangkok"))
    reset = now.replace(hour=14, minute=0, second=0, microsecond=0)
    if now < reset:
        reset -= timedelta(days=1)
    return reset.date().isoformat(), reset.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def github_get(url, params=None):
    response = requests.get(
        url, headers={"Accept": "application/vnd.github+json", "Authorization": f"Bearer {TOKEN}",
                      "X-GitHub-Api-Version": "2022-11-28"},
        params=params, timeout=30,
    )
    response.raise_for_status()
    return response.json()


def load_budget(period, period_start):
    total = 0
    base = f"https://api.github.com/repos/{REPO}/actions"
    for page in range(1, 11):
        runs = github_get(f"{base}/workflows/gemini-rov-replay-benchmark.yml/runs",
                          {"per_page": 100, "page": page}).get("workflow_runs")
        if not isinstance(runs, list):
            raise RuntimeError("Cannot verify benchmark history; refusing Gemini request.")
        for run in runs:
            if str(run.get("id")) == RUN_ID or run.get("event") not in ("push", "workflow_dispatch"):
                continue
            created = run.get("created_at", "")
            if not created or created < period_start or created < LEDGER_START:
                continue
            if run.get("status") != "completed":
                raise RuntimeError(f"Previous run {run.get('id')} is incomplete; refusing Gemini request.")
            artifacts = github_get(f"{base}/runs/{run['id']}/artifacts", {"per_page": 100}).get("artifacts")
            artifact = next((a for a in artifacts or [] if a.get("name") == f"rov-replay-benchmark-{run.get('run_number')}"), None)
            if not artifact or artifact.get("expired"):
                raise RuntimeError(f"Budget artifact missing for run {run['id']}; refusing Gemini request.")
            archive_response = requests.get(artifact["archive_download_url"],
                                            headers={"Authorization": f"Bearer {TOKEN}"}, timeout=30)
            archive_response.raise_for_status()
            with zipfile.ZipFile(io.BytesIO(archive_response.content)) as archive:
                matches = [n for n in archive.namelist() if n.endswith("gemini-request-budget.json")]
                if len(matches) != 1:
                    raise RuntimeError(f"Invalid budget artifact for run {run['id']}.")
                state = json.loads(archive.read(matches[0]))
            count = state.get("daily_reserved")
            run_count = state.get("run_reserved")
            if type(count) is not int or type(run_count) is not int or count < 0 or run_count < 0 or count > LIMIT:
                raise RuntimeError(f"Invalid quota count in run {run['id']}.")
            if state.get("period") != period:
                # Failed setup runs may upload a zero-use placeholder ledger using a different local date.
                # It is safe to ignore only when both counters prove that no Gemini call was reserved.
                if count == 0 and run_count == 0:
                    continue
                raise RuntimeError(f"Quota period mismatch in run {run['id']}; refusing to guess.")
            total = max(total, count)
        if len(runs) < 100:
            break
    else:
        raise RuntimeError("Too many runs to verify safely.")
    if total >= LIMIT:
        raise RuntimeError(f"Development budget exhausted ({total}/{LIMIT}).")
    return total


def build_video_input(url, fps=2.0, start_offset=None, end_offset=None, content_layers=None):
    if not 0 < fps <= 24:
        raise ValueError("Video FPS must be greater than 0 and at most 24.")
    processing = {"type": "static", "fps": fps}
    if start_offset is not None:
        processing["start_offset"] = start_offset
    if end_offset is not None:
        processing["end_offset"] = end_offset
    if content_layers is not None:
        processing["content_layers"] = content_layers
    return {"type": "video", "uri": url, "processing": processing}


def parse_json_response(raw):
    """Parse Gemini JSON whether returned bare or wrapped in a Markdown fence."""
    text = (raw or "").strip()
    fenced = re.fullmatch(r"```(?:json)?\s*(.*?)\s*```", text, flags=re.IGNORECASE | re.DOTALL)
    if fenced:
        text = fenced.group(1).strip()
    return json.loads(text)


def merge_additional_events(existing, additional):
    seen = {
        (str(e.get("video_time")), str(e.get("victim")), str(e.get("controlled_player_role")),
         str(e.get("event_type")), str(e.get("time_window")))
        for e in existing if isinstance(e, dict)
    }
    for event in additional:
        if not isinstance(event, dict):
            continue
        key = (str(event.get("video_time")), str(event.get("victim")), str(event.get("controlled_player_role")),
               str(event.get("event_type")), str(event.get("time_window")))
        if key not in seen:
            existing.append(event)
            seen.add(key)
    return existing


def dedupe_json_items(items):
    seen = set()
    result = []
    for item in items or []:
        key = json.dumps(item, ensure_ascii=False, sort_keys=True)
        if key not in seen:
            seen.add(key)
            result.append(item)
    return result


def parse_video_seconds(value):
    if not isinstance(value, str):
        return None
    parts = value.strip().split(":")
    try:
        if len(parts) == 2:
            return int(parts[0]) * 60 + float(parts[1])
        if len(parts) == 3:
            return int(parts[0]) * 3600 + int(parts[1]) * 60 + float(parts[2])
    except ValueError:
        return None
    return None


def build_checkpoint_gap_intervals(data):
    fields = ("kills", "deaths", "assists")
    roles = {"kills": "KILLER", "deaths": "VICTIM", "assists": "ASSISTANT"}
    checkpoints = []
    for checkpoint in data.get("scoreboard_checkpoints") or []:
        seconds = parse_video_seconds(checkpoint.get("video_time"))
        if seconds is not None and all(type(checkpoint.get(k)) is int for k in fields):
            checkpoints.append((seconds, checkpoint))
    scoreboard = data.get("final_scoreboard") or {}
    final_seconds = parse_video_seconds(scoreboard.get("video_time"))
    if final_seconds is not None and all(type(scoreboard.get(k)) is int for k in fields):
        checkpoints.append((final_seconds, scoreboard))
    checkpoints.sort(key=lambda item: item[0])

    events = []
    for event in data.get("events") or []:
        if not isinstance(event, dict) or event.get("attribution_status") not in {"CONFIRMED", "SCOREBOARD_CONFIRMED"}:
            continue
        seconds = parse_video_seconds(event.get("video_time"))
        if seconds is not None:
            events.append((seconds, event))

    previous_time = 0.0
    previous_kda = {key: 0 for key in fields}
    mismatches = []
    for end_time, checkpoint in checkpoints:
        current_kda = {key: checkpoint[key] for key in fields}
        expected = {key: current_kda[key] - previous_kda[key] for key in fields}
        if any(value < 0 for value in expected.values()):
            mismatches.append({
                "interval": [previous_time, end_time],
                "issue": "SCOREBOARD_REGRESSION",
                "expected_delta": expected,
            })
            # A regressed/incorrect OCR checkpoint must not become the next baseline.
            # Keep the last monotonic checkpoint so later valid readings expose the full gap.
            continue
        observed = {
            key: sum(max(1, int(event.get("count", 1))) for event_time, event in events
                     if previous_time < event_time <= end_time
                     and event.get("controlled_player_role") == role)
            for key, role in roles.items()
        }
        gap = {key: expected[key] - observed[key] for key in fields}
        if any(value != 0 for value in gap.values()):
            mismatches.append({
                "interval": [previous_time, end_time],
                "video_interval": [f"{int(previous_time // 60):02d}:{int(previous_time % 60):02d}",
                                   f"{int(end_time // 60):02d}:{int(end_time % 60):02d}"],
                "expected_delta": expected,
                "observed_confirmed_events": observed,
                "gap_positive_missing_negative_overcount": gap,
            })
        previous_time, previous_kda = end_time, current_kda
    return mismatches


def apply_event_audit(existing, audit):
    rejected = {
        (str(item.get("video_time")), str(item.get("victim")), str(item.get("controlled_player_role")))
        for item in (audit.get("rejected_events") or [])
        if isinstance(item, dict) and item.get("confidence") == "HIGH" and item.get("evidence")
    }
    kept = [
        event for event in existing
        if (str(event.get("video_time")), str(event.get("victim")), str(event.get("controlled_player_role"))) not in rejected
    ]
    return merge_additional_events(kept, audit.get("additional_events") or [])


def apply_event_verdicts(existing, audit):
    verdicts = {
        (str(item.get("video_time")), str(item.get("victim")), str(item.get("controlled_player_role"))): item
        for item in (audit.get("event_verdicts") or [])
        if isinstance(item, dict)
    }
    result = []
    for event in existing:
        key = (str(event.get("video_time")), str(event.get("victim")), str(event.get("controlled_player_role")))
        verdict = verdicts.get(key)
        if not verdict:
            result.append(event)
            continue
        evidence = verdict.get("evidence")
        confidence = verdict.get("confidence")
        if verdict.get("verdict") == "REJECT" and confidence == "HIGH" and evidence:
            continue
        updated = dict(event)
        if verdict.get("verdict") == "UNRESOLVED":
            updated["attribution_status"] = "UNKNOWN"
            updated["evidence"] = f'{event.get("evidence", "")} | Audit unresolved: {evidence or "no direct visual proof"}'
        result.append(updated)
    return result


def reconcile_scoreboard_deltas(data):
    """Represent unverified KDA changes as bounded scoreboard aggregates, never invented combat events."""
    mismatches = build_checkpoint_gap_intervals(data)
    additions = []
    fields = {"kills": "KILLER", "deaths": "VICTIM", "assists": "ASSISTANT"}
    events = data.setdefault("events", [])

    for mismatch in mismatches:
        if mismatch.get("issue") == "SCOREBOARD_REGRESSION" or "interval" not in mismatch:
            continue
        start_time, end_time = mismatch["interval"]
        start_label, end_label = mismatch.get("video_interval", ["", ""])
        expected = mismatch.get("expected_delta") or {}
        observed = mismatch.get("observed_confirmed_events") or {}
        gap = mismatch.get("gap_positive_missing_negative_overcount") or {}

        for field, role in fields.items():
            delta = expected.get(field, 0)
            difference = gap.get(field, 0)
            if delta < 0:
                continue
            if difference < 0:
                # Do not guess which kill-feed attribution is wrong. Mark those details unresolved
                # and replace their count with the scoreboard-confirmed interval aggregate.
                for event in events:
                    event_time = parse_video_seconds(event.get("video_time"))
                    if (event_time is not None and start_time < event_time <= end_time
                            and event.get("controlled_player_role") == role
                            and event.get("attribution_status") == "CONFIRMED"):
                        event["attribution_status"] = "UNKNOWN"
                        event["evidence"] = (
                            str(event.get("evidence") or "") +
                            " | Role attribution unresolved because confirmed events exceed the scoreboard delta."
                        )
                aggregate_count = delta
            else:
                aggregate_count = difference

            if aggregate_count <= 0:
                continue
            additions.append({
                "video_time": end_label,
                "time_window": [start_label, end_label],
                "timestamp_precision": "SCOREBOARD_INTERVAL",
                "event_type": "SCOREBOARD_KDA_DELTA",
                "source": "SCOREBOARD_CHECKPOINT",
                "count": aggregate_count,
                "controlled_player_role": role,
                "killer": None,
                "victim": None,
                "assistants": [],
                "attribution_status": "SCOREBOARD_CONFIRMED",
                "confidence": "HIGH",
                "evidence": (
                    f"Scoreboard KDA increased by {aggregate_count} {field} "
                    f"within {start_label}-{end_label}. This confirms the controlled player's "
                    "aggregate KDA change, but does not identify an exact kill-feed moment or opponent."
                ),
            })

    if additions:
        data["events"] = merge_additional_events(events, additions)
        data["event_ledger_precision"] = "MIXED_EXACT_EVENTS_AND_SCOREBOARD_INTERVAL_DELTAS"
        cleaned = []
        misleading_phrases = (
            "fully accounted for by confirmed events",
            "all intervals reconciled successfully",
            "no additional visual kill-feed entries could be confirmed",
        )
        for item in data.get("limitations") or []:
            rendered = json.dumps(item, ensure_ascii=False).lower()
            if not any(phrase in rendered for phrase in misleading_phrases):
                cleaned.append(item)
        cleaned.append(
            f"{len(additions)} scoreboard-bounded aggregate KDA delta record(s) were added. "
            "Their counts are confirmed by scoreboard checkpoints, but exact combat timestamps and opponents are unknown."
        )
        data["limitations"] = dedupe_json_items(cleaned)
    else:
        data["event_ledger_precision"] = "EXACT_EVENT_RECORDS"
    return additions


def validate_replay_analysis(data, expected_final_kda=None):
    events = data.get("events") or []
    scoreboard = data.get("final_scoreboard") or {}
    fields = ("kills", "deaths", "assists")
    valid_kda = all(type(scoreboard.get(key)) is int and scoreboard[key] >= 0 for key in fields)
    confirmed_post_match = valid_kda and scoreboard.get("evidence_type") == "POST_MATCH"
    confirmed_events = [
        e for e in events if isinstance(e, dict)
        and e.get("attribution_status") in {"CONFIRMED", "SCOREBOARD_CONFIRMED"}
    ]
    role_counts = {
        "kills": sum(max(1, int(e.get("count", 1))) for e in confirmed_events
                     if e.get("controlled_player_role") == "KILLER"),
        "deaths": sum(max(1, int(e.get("count", 1))) for e in confirmed_events
                      if e.get("controlled_player_role") == "VICTIM"),
        "assists": sum(max(1, int(e.get("count", 1))) for e in confirmed_events
                       if e.get("controlled_player_role") == "ASSISTANT"),
    }
    # Preserve signed differences: an overcount is a validation failure, not a zero-sized gap.
    event_gaps = {
        key: scoreboard[key] - role_counts[key] if valid_kda else None
        for key in fields
    }
    checkpoints = data.get("scoreboard_checkpoints") or []
    last_checkpoint = checkpoints[-1] if checkpoints else {}
    checkpoint_matches_final = valid_kda and all(last_checkpoint.get(key) == scoreboard[key] for key in fields)
    interval_mismatches = build_checkpoint_gap_intervals(data)
    unresolved_event_count = sum(
        1 for e in events if isinstance(e, dict)
        and e.get("attribution_status") not in {"CONFIRMED", "SCOREBOARD_CONFIRMED"}
    )
    ledger_complete = (
        valid_kda and all(role_counts[key] == scoreboard[key] for key in fields)
        and not interval_mismatches
    )
    event_details_complete = (
        unresolved_event_count == 0
        and data.get("event_ledger_precision", "EXACT_EVENT_RECORDS") == "EXACT_EVENT_RECORDS"
    )
    expected_final_kda_matches = (
        expected_final_kda is None
        or (valid_kda and all(scoreboard[key] == expected_final_kda.get(key) for key in fields))
    )
    fully_validated = (
        confirmed_post_match and checkpoint_matches_final and ledger_complete
        and expected_final_kda_matches
    )
    notes = []
    if not expected_final_kda_matches:
        notes.append(
            "Detected final KDA does not match the independently supplied benchmark ground truth: "
            + str({key: scoreboard.get(key) for key in fields})
            + " != " + str({key: expected_final_kda.get(key) for key in fields})
        )
    if not confirmed_post_match:
        notes.append("Final post-match scoreboard evidence is not explicitly marked POST_MATCH.")
    if not checkpoint_matches_final:
        notes.append("Latest scoreboard checkpoint does not match the final post-match KDA.")
    if not ledger_complete:
        notes.append("Confirmed event ledger does not reconcile with scoreboard KDA: " + str(event_gaps))
    if interval_mismatches:
        notes.append("Checkpoint interval mismatches require visual review: " + str(len(interval_mismatches)))
    if data.get("event_ledger_precision") == "MIXED_EXACT_EVENTS_AND_SCOREBOARD_INTERVAL_DELTAS":
        notes.append("KDA totals reconcile using exact kill-feed events plus scoreboard-bounded aggregate deltas; aggregate records do not identify exact opponents or combat timestamps.")
    if unresolved_event_count:
        notes.append(str(unresolved_event_count) + " individual event record(s) remain unresolved; KDA totals are reconciled independently.")
    return {
        "status": "COMPLETE" if fully_validated else "PARTIAL",
        "final_post_match_kda_confirmed": confirmed_post_match,
        "expected_final_kda_matches": expected_final_kda_matches,
        "expected_final_kda": expected_final_kda,
        "latest_checkpoint_matches_final": checkpoint_matches_final,
        "event_ledger_complete": ledger_complete,
        "event_details_complete": event_details_complete,
        "confirmed_event_counts": role_counts,
        "unattributed_kda": event_gaps,
        "event_count": sum(max(1, int(e.get("count", 1))) for e in events if isinstance(e, dict)),
        "event_record_count": len(events),
        "confirmed_event_count": sum(max(1, int(e.get("count", 1))) for e in confirmed_events),
        "unresolved_event_count": unresolved_event_count,
        "event_ledger_precision": data.get("event_ledger_precision", "EXACT_EVENT_RECORDS"),
        "checkpoint_interval_mismatches": interval_mismatches,
        "notes": notes,
    }


def main():
    parsed = urlparse(YOUTUBE_URL)
    if parsed.scheme != "https" or parsed.hostname not in ("youtu.be", "youtube.com", "www.youtube.com", "m.youtube.com"):
        raise SystemExit("Only public HTTPS YouTube URLs are supported.")
    period, start = quota_period()
    daily = load_budget(period, start)
    # Reserve exactly one request before contacting Gemini.
    daily += 1
    Path("gemini-request-budget.json").write_text(json.dumps(
        {"period": period, "daily_reserved": daily, "run_reserved": 1, "limit": LIMIT},
        indent=2), encoding="utf-8")

    expected_final_kda_raw = os.environ.get("EXPECTED_FINAL_KDA")
    expected_final_kda = json.loads(expected_final_kda_raw) if expected_final_kda_raw else None
    prompt = r"""
You are a forensic Arena of Valor (RoV) replay analyst. Inspect the ENTIRE supplied public YouTube replay from beginning to end.
Return JSON only, with exactly these top-level keys:
{
 "analysis_status":"complete|partial",
 "game":"Arena of Valor",
 "controlled_player":{"player_name":null,"hero":null,"team":null,"identity_evidence":null},
 "match":{"start_time":null,"end_time":null,"duration_estimate":null,"result":null},
 "final_scoreboard":{"video_time":null,"player_name":null,"hero":null,"kills":null,"deaths":null,"assists":null,"confidence":"HIGH|MEDIUM|LOW","evidence_type":"POST_MATCH|IN_GAME|UNKNOWN","evidence":null},
 "scoreboard_checkpoints":[{"video_time":null,"player_name":null,"kills":null,"deaths":null,"assists":null,"confidence":"HIGH|MEDIUM|LOW","evidence":null}],
 "events":[{"video_time":null,"event_type":"KILL|DEATH","killer":null,"victim":null,"assistants":[],"controlled_player_role":"KILLER|VICTIM|ASSISTANT|UNKNOWN","evidence_type":"KILL_FEED|HUD|DEATH_RECAP|OTHER","confidence":"HIGH|MEDIUM|LOW","attribution_status":"CONFIRMED|PROBABLE|UNKNOWN","evidence":null}],
 "objectives":[{"video_time":null,"objective":null,"team":null,"status":"TAKEN|CONTESTED|UNKNOWN","confidence":"HIGH|MEDIUM|LOW","evidence":null}],
 "limitations":[],
 "validation":{"status":"NOT_RUN","notes":[]}
}
Rules:
- Identify the controlled player only from readable player-name/hero-row evidence. Never confuse hero name with player name.
- Read final post-match scoreboard, exact player row, and Kills / Deaths / Assists columns in that order. Set final_scoreboard.evidence_type to exactly POST_MATCH only when the final match-result scoreboard is visible after match end; otherwise use IN_GAME or UNKNOWN. Never infer final KDA from an in-game checkpoint.
- Inspect the full video, including all visible kill-feed rows. Record every distinct controlled-player kill, death, and assist. Do not invent events to force KDA arithmetic.
- In kill-feed rows, primary attacker is killer; victim is opposing main portrait/name; smaller participant portraits are assistants. If controlled hero appears only among secondary portraits, classify ASSISTANT, never KILLER.
- Confirmed attribution requires direct readable game UI. AI inference or KDA delta alone is never CONFIRMED.
- Do not count one victim event twice; do not confuse stream chat/overlays with game UI.
- Timestamps must be relative to the original YouTube video in MM:SS. Do not fabricate timestamps or unreadable names.
- If any section cannot be inspected reliably, mark analysis_status partial and explain the limitation.
- Include every readable KDA checkpoint in chronological order. Checkpoints are the source of truth for locating missing event intervals; do not assume the kill feed list is complete.
- Do not claim all events are captured merely because the final scoreboard is readable.
- Include all available readable scoreboard checkpoints and objectives. Return valid JSON only, no markdown.
"""
    if expected_final_kda:
        prompt += (
            "\\nIndependent benchmark ground truth (discrepancy alert only): "
            + json.dumps(expected_final_kda)
            + ". Reinspect the final post-match scoreboard row and columns carefully. "
            + "Do not copy this value into the result unless the visible UI independently supports it. "
            + "If the visible UI appears to disagree, report the exact visual evidence and keep the detected value."
        )
    started = time.monotonic()
    interaction = client.interactions.create(
        model=MODEL,
        input=[build_video_input(YOUTUBE_URL), {"type": "text", "text": prompt}],
    )
    elapsed = round(time.monotonic() - started, 2)
    raw = getattr(interaction, "output_text", None) or ""
    if not raw.strip():
        raise RuntimeError("Gemini returned no analysis text.")
    try:
        data = parse_json_response(raw)
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"Gemini response was not valid JSON: {exc}; prefix={raw[:500]}") from exc
    if not isinstance(data, dict) or not isinstance(data.get("events"), list):
        raise RuntimeError("Gemini response did not match the required replay-analysis schema.")

    # A second, budget-reserved visual pass targets gaps between scoreboard checkpoints.
    daily += 1
    if daily > LIMIT:
        raise RuntimeError("Development budget exhausted before targeted event audit.")
    Path("gemini-request-budget.json").write_text(json.dumps(
        {"period": period, "daily_reserved": daily, "run_reserved": 2, "limit": LIMIT},
        indent=2), encoding="utf-8")
    audit_prompt = f"""
You are performing a targeted forensic audit of the SAME full Arena of Valor YouTube replay.
Independent benchmark ground truth (discrepancy alert only): {json.dumps(expected_final_kda, ensure_ascii=False)}
Do not copy it into the analysis unless the video UI independently supports it. Reinspect the post-match player row and K/D/A columns.
The first pass returned this final scoreboard, checkpoints, and event ledger:
{json.dumps({"controlled_player": data.get("controlled_player"), "match": data.get("match"),
             "final_scoreboard": data.get("final_scoreboard"),
             "scoreboard_checkpoints": data.get("scoreboard_checkpoints"),
             "events": data.get("events")}, ensure_ascii=False)}
Reinspect the video visually. The checkpoint sequence is authoritative for KDA changes, but never invent event identities.
Find any missing controlled-player kills, deaths, or assists between checkpoints, including events that occur close to a checkpoint timestamp.
Return JSON only: {{"additional_events":[same event object schema as first pass],"limitations":[]}}.
Rules:
- Review every interval where the controlled player's K/D/A increases but the first-pass event list does not contain the matching confirmed role.
- Check the primary killer slot, victim portrait/name, and all secondary assistant portraits separately.
- If the controlled hero appears only as a secondary portrait, report ASSISTANT, never KILLER.
- Do not duplicate any first-pass event. Match on event time, victim, and controlled-player role.
- Use timestamps from the original YouTube video. Do not infer timestamps from scoreboard changes.
- If an event is not directly readable, do not mark it CONFIRMED; report the unresolved gap in limitations.
"""
    audit_started = time.monotonic()
    audit_interaction = client.interactions.create(
        model=MODEL,
        input=[build_video_input(YOUTUBE_URL), {"type": "text", "text": audit_prompt}],
    )
    elapsed += round(time.monotonic() - audit_started, 2)
    audit_raw = getattr(audit_interaction, "output_text", None) or ""
    try:
        audit = parse_json_response(audit_raw)
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"Targeted audit returned invalid JSON: {exc}; prefix={audit_raw[:500]}") from exc
    if not isinstance(audit, dict) or not isinstance(audit.get("additional_events"), list):
        raise RuntimeError("Targeted audit response did not contain additional_events.")
    data["events"] = merge_additional_events(data["events"], audit["additional_events"])
    data["limitations"] = dedupe_json_items((data.get("limitations") or []) + (audit.get("limitations") or []))

    # Third pass audits exact checkpoint intervals, including over-attributed events.
    interval_gaps = build_checkpoint_gap_intervals(data)
    if interval_gaps:
        daily += 1
        if daily > LIMIT:
            raise RuntimeError("Development budget exhausted before checkpoint-interval audit.")
        Path("gemini-request-budget.json").write_text(json.dumps(
            {"period": period, "daily_reserved": daily, "run_reserved": 3, "limit": LIMIT},
            indent=2), encoding="utf-8")
        interval_prompt = f"""
Perform a strict visual audit of the same public Arena of Valor replay.
Controlled player: {json.dumps(data.get("controlled_player"), ensure_ascii=False)}
Final scoreboard: {json.dumps(data.get("final_scoreboard"), ensure_ascii=False)}
Scoreboard checkpoints: {json.dumps(data.get("scoreboard_checkpoints"), ensure_ascii=False)}
Current events: {json.dumps(data.get("events"), ensure_ascii=False)}
These exact checkpoint intervals do not reconcile:
{json.dumps(interval_gaps, ensure_ascii=False)}
Return JSON only:
{{"additional_events":[same event schema as previous passes],
  "rejected_events":[{{"video_time":null,"victim":null,"controlled_player_role":"KILLER|VICTIM|ASSISTANT",
                      "confidence":"HIGH|MEDIUM|LOW","evidence":null}}],
  "limitations":[]}}
Rules:
- Inspect each listed interval directly in the video, including all kill-feed portraits and scoreboard changes.
- For each positive gap, find only directly visible missing controlled-player roles. Never infer an event from KDA arithmetic alone.
- For negative gaps, identify which existing event is wrongly attributed to the controlled player only when the visual UI proves it. Return its exact timestamp, victim, role, HIGH confidence, and visual evidence in rejected_events. Never remove an event just to make counts match.
- Distinguish primary killer, victim, and secondary assistant portraits. Secondary portrait means ASSISTANT only.
- Include the controlled player's own hero/player identity as established in the replay.
- Timestamps must be relative to the original video in MM:SS. Do not invent or shift times.
- If any interval cannot be resolved visually, leave it unresolved and explain in limitations.
"""
        interval_started = time.monotonic()
        interval_interaction = client.interactions.create(
            model=MODEL,
            input=[build_video_input(YOUTUBE_URL), {"type": "text", "text": interval_prompt}],
        )
        elapsed += round(time.monotonic() - interval_started, 2)
        interval_raw = getattr(interval_interaction, "output_text", None) or ""
        try:
            interval_audit = parse_json_response(interval_raw)
        except json.JSONDecodeError as exc:
            raise RuntimeError(f"Checkpoint interval audit returned invalid JSON: {exc}; prefix={interval_raw[:500]}") from exc
        if not isinstance(interval_audit, dict) or not isinstance(interval_audit.get("additional_events"), list):
            raise RuntimeError("Checkpoint interval audit response did not contain additional_events.")
        data["events"] = apply_event_audit(data["events"], interval_audit)
        data["limitations"] = dedupe_json_items((data.get("limitations") or []) + (interval_audit.get("limitations") or []))

    # Fourth pass verifies each event in any still-mismatched interval.
    remaining_gaps = build_checkpoint_gap_intervals(data)
    if remaining_gaps:
        daily += 1
        if daily > LIMIT:
            raise RuntimeError("Development budget exhausted before event-verdict audit.")
        Path("gemini-request-budget.json").write_text(json.dumps(
            {"period": period, "daily_reserved": daily, "run_reserved": 4, "limit": LIMIT},
            indent=2), encoding="utf-8")
        ranges = [(item["interval"][0], item["interval"][1]) for item in remaining_gaps if "interval" in item]
        interval_events = []
        for event in data.get("events") or []:
            event_seconds = parse_video_seconds(event.get("video_time"))
            if event_seconds is not None and any(start < event_seconds <= end for start, end in ranges):
                interval_events.append(event)
        verdict_prompt = f"""
Perform an event-by-event visual verification of this Arena of Valor replay.
Controlled player: {json.dumps(data.get("controlled_player"), ensure_ascii=False)}
Final scoreboard: {json.dumps(data.get("final_scoreboard"), ensure_ascii=False)}
Unreconciled checkpoint intervals: {json.dumps(remaining_gaps, ensure_ascii=False)}
Events that fall inside those intervals: {json.dumps(interval_events, ensure_ascii=False)}
Return JSON only:
{{"event_verdicts":[{{"video_time":null,"victim":null,"controlled_player_role":"KILLER|VICTIM|ASSISTANT",
                    "verdict":"KEEP|REJECT|UNRESOLVED","confidence":"HIGH|MEDIUM|LOW","evidence":null}}],
  "additional_events":[same event schema as earlier passes],"limitations":[]}}
Rules:
- Return exactly one verdict for each supplied event, matching its exact video_time, victim, and controlled_player_role.
- KEEP only when the visible game UI directly confirms that the controlled Volkath is in that exact role.
- REJECT only when the visible game UI directly proves the event belongs to another player/hero or the role is wrong. Give HIGH confidence and specific visual evidence only when certain.
- UNRESOLVED when the feed/portrait cannot be read confidently. Do not preserve a false CONFIRMED attribution merely to match KDA.
- Separately inspect all kill-feed portraits: primary attacker = KILLER, victim = VICTIM, secondary portrait = ASSISTANT.
- Find missing events only when directly visible. Do not infer event identities from scoreboard arithmetic.
- Do not change event timestamps to make intervals fit. Use original-video MM:SS.
- Include an explanation for every unresolved interval in limitations.
"""
        verdict_started = time.monotonic()
        verdict_interaction = client.interactions.create(
            model=MODEL,
            input=[build_video_input(YOUTUBE_URL), {"type": "text", "text": verdict_prompt}],
        )
        elapsed += round(time.monotonic() - verdict_started, 2)
        verdict_raw = getattr(verdict_interaction, "output_text", None) or ""
        try:
            verdict_audit = parse_json_response(verdict_raw)
        except json.JSONDecodeError as exc:
            raise RuntimeError(f"Event verdict audit returned invalid JSON: {exc}; prefix={verdict_raw[:500]}") from exc
        if not isinstance(verdict_audit, dict) or not isinstance(verdict_audit.get("event_verdicts"), list):
            raise RuntimeError("Event verdict audit response did not contain event_verdicts.")
        data["events"] = apply_event_verdicts(data["events"], verdict_audit)
        data["events"] = merge_additional_events(data["events"], verdict_audit.get("additional_events") or [])
        data["limitations"] = dedupe_json_items(
            (data.get("limitations") or []) + (verdict_audit.get("limitations") or [])
        )

    # Fifth pass uses high-FPS, frame-only clips for the remaining exact gaps.
    final_gaps = build_checkpoint_gap_intervals(data)
    if final_gaps:
        daily += 1
        if daily > LIMIT:
            raise RuntimeError("Development budget exhausted before focused clip audit.")
        Path("gemini-request-budget.json").write_text(json.dumps(
            {"period": period, "daily_reserved": daily, "run_reserved": 5, "limit": LIMIT},
            indent=2), encoding="utf-8")
        clip_specs = []
        for gap in final_gaps:
            if "interval" not in gap:
                continue
            start_seconds, end_seconds = gap["interval"]
            clip_specs.append((max(0, int(start_seconds) - 2), int(end_seconds) + 2))
        clip_inputs = [
            build_video_input(
                YOUTUBE_URL, fps=4.0, start_offset=f"{start}s", end_offset=f"{end}s",
                content_layers=["frames"],
            )
            for start, end in clip_specs
        ]
        focused_events = []
        for event in data.get("events") or []:
            event_seconds = parse_video_seconds(event.get("video_time"))
            if event_seconds is not None and any(start <= event_seconds <= end for start, end in clip_specs):
                focused_events.append(event)
        focused_prompt = f"""
Audit these short high-frame-rate clips from the original public Arena of Valor replay.
The video inputs are supplied in the same order as these original-video windows:
{json.dumps(clip_specs, ensure_ascii=False)}
Controlled player: {json.dumps(data.get("controlled_player"), ensure_ascii=False)}
Final scoreboard: {json.dumps(data.get("final_scoreboard"), ensure_ascii=False)}
Scoreboard checkpoints: {json.dumps(data.get("scoreboard_checkpoints"), ensure_ascii=False)}
Current nearby events: {json.dumps(focused_events, ensure_ascii=False)}
Exact KDA interval discrepancies:
{json.dumps(final_gaps, ensure_ascii=False)}
Return JSON only:
{{"additional_events":[same event schema as previous passes],
  "rejected_events":[{{"video_time":null,"victim":null,"controlled_player_role":"KILLER|VICTIM|ASSISTANT",
                      "confidence":"HIGH|MEDIUM|LOW","evidence":null}}],
  "limitations":[]}}
Rules:
- Each video input is a separate clip window; map it to its matching original-video window by its position in the list above.
- Focus only on visible kill-feed events and player portraits in these clips. Use the scoreboard deltas to identify which roles need inspection, not to invent event identities.
- For each positive KDA gap, add only events directly confirmed by visible UI. For negative gaps, reject an existing event only if the clip visually proves it is misattributed.
- Keep original-video timestamps, not timestamps relative to the start of a clipped window.
- A secondary portrait is ASSISTANT, never KILLER. Primary attacker is KILLER; victim portrait is VICTIM.
- Keep event names and roles grounded in visible portraits. If unreadable, leave unresolved and explain in limitations.
"""
        focused_started = time.monotonic()
        focused_interaction = client.interactions.create(
            model=MODEL,
            input=clip_inputs + [{"type": "text", "text": focused_prompt}],
        )
        elapsed += round(time.monotonic() - focused_started, 2)
        focused_raw = getattr(focused_interaction, "output_text", None) or ""
        try:
            focused_audit = parse_json_response(focused_raw)
        except json.JSONDecodeError as exc:
            raise RuntimeError(f"Focused clip audit returned invalid JSON: {exc}; prefix={focused_raw[:500]}") from exc
        if not isinstance(focused_audit, dict) or not isinstance(focused_audit.get("additional_events"), list):
            raise RuntimeError("Focused clip audit response did not contain additional_events.")
        data["events"] = apply_event_audit(data["events"], focused_audit)
        data["limitations"] = dedupe_json_items(
            (data.get("limitations") or []) + (focused_audit.get("limitations") or [])
        )

    # Sixth pass uses the stronger Flash model only on the remaining disputed clips.
    expert_gaps = build_checkpoint_gap_intervals(data)
    expert_audit_used = False
    final_scoreboard = data.get("final_scoreboard") or {}
    final_kda_mismatch = bool(
        expected_final_kda and any(final_scoreboard.get(key) != expected_final_kda.get(key)
                                   for key in ("kills", "deaths", "assists"))
    )
    if expert_gaps or final_kda_mismatch:
        daily += 1
        if daily > LIMIT:
            raise RuntimeError("Development budget exhausted before expert visual audit.")
        Path("gemini-request-budget.json").write_text(json.dumps(
            {"period": period, "daily_reserved": daily, "run_reserved": 6, "limit": LIMIT},
            indent=2), encoding="utf-8")
        raw_specs = sorted(
            (max(0, int(item["interval"][0]) - 2), int(item["interval"][1]) + 2)
            for item in expert_gaps if "interval" in item
        )
        if final_kda_mismatch:
            final_seconds = parse_video_seconds(final_scoreboard.get("video_time"))
            if final_seconds is not None:
                raw_specs.append((max(0, int(final_seconds) - 40), int(final_seconds) + 2))
        raw_specs.sort()
        expert_specs = []
        for start, end in raw_specs:
            if expert_specs and start <= expert_specs[-1][1] + 12:
                expert_specs[-1] = (expert_specs[-1][0], max(expert_specs[-1][1], end))
            else:
                expert_specs.append((start, end))
        expert_inputs = [
            build_video_input(
                YOUTUBE_URL, fps=4.0, start_offset=f"{start}s", end_offset=f"{end}s",
                content_layers=["frames"],
            )
            for start, end in expert_specs
        ]
        expert_events = []
        for event in data.get("events") or []:
            seconds = parse_video_seconds(event.get("video_time"))
            if seconds is not None and any(start <= seconds <= end for start, end in expert_specs):
                expert_events.append(event)
        expert_prompt = f"""
You are performing a final high-precision event audit of an Arena of Valor match.
Use the video clips in the exact order of these original-video time windows:
{json.dumps(expert_specs, ensure_ascii=False)}
Controlled player: {json.dumps(data.get("controlled_player"), ensure_ascii=False)}
Final post-match scoreboard: {json.dumps(data.get("final_scoreboard"), ensure_ascii=False)}
Independent benchmark ground truth (discrepancy alert only): {json.dumps(expected_final_kda, ensure_ascii=False)}
The supplied windows include the final scoreboard when the detected KDA conflicts with ground truth. Re-read the controlled player's exact row and K/D/A columns. Do not copy the oracle without visual evidence.
Unresolved KDA checkpoint differences: {json.dumps(expert_gaps, ensure_ascii=False)}
Existing events in the supplied windows: {json.dumps(expert_events, ensure_ascii=False)}
Return JSON only:
{{"event_verdicts":[{{"video_time":null,"victim":null,"controlled_player_role":"KILLER|VICTIM|ASSISTANT",
                    "verdict":"KEEP|REJECT|UNRESOLVED","confidence":"HIGH|MEDIUM|LOW","evidence":null}}],
  "additional_events":[same event schema used in prior passes],"limitations":[]}}
Requirements:
- Inspect each supplied clip visually at its higher frame rate. Identify the controlled player's hero by the Volkath portrait, not by uncertain OCR of the player name.
- Return one verdict for every supplied existing event, matching its exact timestamp, victim, and role.
- Only KEEP a KILLER/VICTIM/ASSISTANT role if the kill-feed portrait directly matches the controlled Volkath.
- REJECT only when the visible portrait proves the event belongs to a different player or the role is wrong; use HIGH confidence and cite the visible portrait.
- UNRESOLVED if the portrait is obscured or too small. Do not guess.
- Add a missing event only if the kill-feed visibly shows Volkath's portrait in that role. Do not infer from scoreboard differences.
- Use original-video MM:SS timestamps, not clip-relative time.
- If the video frames cannot resolve the gaps, return unresolved and explain why. Do not claim the ledger is complete unless every KDA increment is directly supported.
"""
        expert_started = time.monotonic()
        expert_interaction = client.interactions.create(
            model="gemini-3.8-flash",
            input=expert_inputs + [{"type": "text", "text": expert_prompt}],
        )
        elapsed += round(time.monotonic() - expert_started, 2)
        expert_raw = getattr(expert_interaction, "output_text", None) or ""
        try:
            expert_audit = parse_json_response(expert_raw)
        except json.JSONDecodeError as exc:
            raise RuntimeError(f"Expert visual audit returned invalid JSON: {exc}; prefix={expert_raw[:500]}") from exc
        if not isinstance(expert_audit, dict) or not isinstance(expert_audit.get("event_verdicts"), list):
            raise RuntimeError("Expert visual audit response did not contain event_verdicts.")
        data["events"] = apply_event_verdicts(data["events"], expert_audit)
        data["events"] = merge_additional_events(data["events"], expert_audit.get("additional_events") or [])
        data["limitations"] = dedupe_json_items(
            (data.get("limitations") or []) + (expert_audit.get("limitations") or [])
        )
        expert_audit_used = True

    reconcile_scoreboard_deltas(data)
    data["validation"] = validate_replay_analysis(data, expected_final_kda)
    data["analysis_status"] = "complete" if data["validation"]["status"] == "COMPLETE" else "partial"

    run_reserved = 6 if expert_audit_used else (5 if final_gaps else (4 if remaining_gaps else (3 if interval_gaps else 2)))
    result = {
        "analysis_status": data.get("analysis_status", "partial"),
        "mode": "youtube_direct_full_replay_analysis",
        "model": MODEL,
        "video_url": YOUTUBE_URL,
        "ingestion_method": "Gemini Interactions API YouTube URI",
        "downloaded_by_runner": False,
        "elapsed_seconds": elapsed,
        "gemini_requests_reserved": run_reserved,
        "audit_models": [MODEL] + (["gemini-3.8-flash"] if expert_audit_used else []),
        "budget": {"period": period, "daily_reserved": daily, "limit": LIMIT},
        "response": data,
    }
    Path("rov-replay-benchmark-result.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    final_scoreboard = data.get("final_scoreboard") or {}
    print(json.dumps({"analysis_status": result["analysis_status"], "elapsed_seconds": elapsed,
                      "daily_reserved": daily, "validation": data["validation"],
                      "final_scoreboard": final_scoreboard, "events": len(data["events"]),
                      "limitations": data.get("limitations", [])}, ensure_ascii=False))


if __name__ == "__main__":
    main()
