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

    prompt = r"""
You are a forensic Arena of Valor (RoV) replay analyst. Inspect the ENTIRE supplied public YouTube replay from beginning to end.
Return JSON only, with exactly these top-level keys:
{
 "analysis_status":"complete|partial",
 "game":"Arena of Valor",
 "controlled_player":{"player_name":null,"hero":null,"team":null,"identity_evidence":null},
 "match":{"start_time":null,"end_time":null,"duration_estimate":null,"result":null},
 "final_scoreboard":{"video_time":null,"player_name":null,"hero":null,"kills":null,"deaths":null,"assists":null,"confidence":"HIGH|MEDIUM|LOW","evidence":null},
 "scoreboard_checkpoints":[{"video_time":null,"player_name":null,"kills":null,"deaths":null,"assists":null,"confidence":"HIGH|MEDIUM|LOW","evidence":null}],
 "events":[{"video_time":null,"event_type":"KILL|DEATH","killer":null,"victim":null,"assistants":[],"controlled_player_role":"KILLER|VICTIM|ASSISTANT|UNKNOWN","evidence_type":"KILL_FEED|HUD|DEATH_RECAP|OTHER","confidence":"HIGH|MEDIUM|LOW","attribution_status":"CONFIRMED|PROBABLE|UNKNOWN","evidence":null}],
 "objectives":[{"video_time":null,"objective":null,"team":null,"status":"TAKEN|CONTESTED|UNKNOWN","confidence":"HIGH|MEDIUM|LOW","evidence":null}],
 "limitations":[],
 "validation":{"status":"NOT_RUN","notes":[]}
}
Rules:
- Identify the controlled player only from readable player-name/hero-row evidence. Never confuse hero name with player name.
- Read final post-match scoreboard, exact player row, and Kills / Deaths / Assists columns in that order. Never infer final KDA from an in-game checkpoint.
- Inspect the full video, including all visible kill-feed rows. Record every distinct controlled-player kill, death, and assist. Do not invent events to force KDA arithmetic.
- In kill-feed rows, primary attacker is killer; victim is opposing main portrait/name; smaller participant portraits are assistants. If controlled hero appears only among secondary portraits, classify ASSISTANT, never KILLER.
- Confirmed attribution requires direct readable game UI. AI inference or KDA delta alone is never CONFIRMED.
- Do not count one victim event twice; do not confuse stream chat/overlays with game UI.
- Timestamps must be relative to the original YouTube video in MM:SS. Do not fabricate timestamps or unreadable names.
- If any section cannot be inspected reliably, mark analysis_status partial and explain the limitation.
- Include all available readable scoreboard checkpoints and objectives. Return valid JSON only, no markdown.
"""
    started = time.monotonic()
    interaction = client.interactions.create(
        model=MODEL,
        input=[{"type": "video", "uri": YOUTUBE_URL}, {"type": "text", "text": prompt}],
    )
    elapsed = round(time.monotonic() - started, 2)
    raw = getattr(interaction, "output_text", None) or ""
    if not raw.strip():
        raise RuntimeError("Gemini returned no analysis text.")
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"Gemini response was not valid JSON: {exc}; prefix={raw[:500]}") from exc
    if not isinstance(data, dict) or not isinstance(data.get("events"), list):
        raise RuntimeError("Gemini response did not match the required replay-analysis schema.")
    scoreboard = data.get("final_scoreboard") or {}
    kda_fields = ("kills", "deaths", "assists")
    valid_kda = all(type(scoreboard.get(k)) is int and scoreboard[k] >= 0 for k in kda_fields)
    confirmed_post_match = valid_kda and str(scoreboard.get("evidence") or "").upper() == "POST_MATCH"
    data["validation"] = {
        "status": "PARTIAL" if confirmed_post_match else "BLOCKED",
        "final_post_match_kda_confirmed": confirmed_post_match,
        "event_count": len(data["events"]),
        "confirmed_event_count": sum(1 for e in data["events"] if isinstance(e, dict) and e.get("attribution_status") == "CONFIRMED"),
        "notes": [] if confirmed_post_match else ["No independently confirmed final post-match KDA was returned; do not treat event ledger as complete."],
    }
    result = {
        "analysis_status": data.get("analysis_status", "partial"),
        "mode": "youtube_direct_full_replay_analysis",
        "model": MODEL,
        "video_url": YOUTUBE_URL,
        "ingestion_method": "Gemini Interactions API YouTube URI",
        "downloaded_by_runner": False,
        "elapsed_seconds": elapsed,
        "gemini_requests_reserved": 1,
        "budget": {"period": period, "daily_reserved": daily, "limit": LIMIT},
        "response": data,
    }
    Path("rov-replay-benchmark-result.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"analysis_status": result["analysis_status"], "elapsed_seconds": elapsed,
                      "daily_reserved": daily, "validation": data["validation"],
                      "final_scoreboard": scoreboard, "events": len(data["events"]),
                      "limitations": data.get("limitations", [])}, ensure_ascii=False))


if __name__ == "__main__":
    main()
