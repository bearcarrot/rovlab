# Gemini Flash-Lite Draft benchmark (experimental)

This is an isolated API feasibility test. It does not change the production AI Coach,
call Supabase, consume the RoV LAB per-user quota, or deploy any application code.

## Why this exists

The current `ai-coach` endpoint returns free-form text. This experiment checks whether
the configured Gemini Flash-Lite API model can return a predictable JSON object for
Draft analysis using Gemini Structured Outputs. It measures response time and reports
provider token usage so the model can be evaluated before any production integration.

## Model

The default is `gemini-3.5-flash-lite`, matching the current repository fallback default.
Override it with `GEMINI_BENCH_MODEL` only when intentionally comparing another model.

## Input file

Create a local JSON file (do not commit private or user-specific draft data):

```json
{
  "prompt": "ประเมินดราฟต์ทั้งสองทีม แยกข้อเท็จจริงกับข้อสันนิษฐาน",
  "context": {
    "patch": "ใส่แพตช์ที่กำลังทดสอบ",
    "mine": ["Omen", "Zephys", "Liliana", "Hayate", null],
    "enemy": ["Riktor", "Kriknak", "Krixi", "Tel'Annas", "Baldum"],
    "heroes": []
  }
}
```

For a meaningful test, populate `heroes` with verified skill packs from the same
patch as the draft. Missing or incomplete skill data should remain missing; do not
fill it with guessed descriptions.

## Run

Requires Node.js 18+ (native `fetch`).

```bash
GEMINI_API_KEY="your-key" node scripts/bench-gemini-draft.mjs --input ./draft-case.json
```

The key is read from the environment and is never printed. The script prints:
- model ID and elapsed time;
- finish reason;
- provider usage metadata (including thinking tokens when supplied);
- whether JSON parsing and required-field checks passed;
- the structured answer or raw text if parsing failed.

The script does not automatically retry requests. Run each case deliberately so
benchmark counts and provider usage remain clear.

## Initial acceptance criteria

1. HTTP success and valid JSON on every run.
2. All required fields present; `advantage` and `confidence` use allowed values.
3. No unsupported hero, skill, stat, or patch claims.
4. Explicit `data_gaps` when relevant skill data is absent.
5. Strategic recommendations change appropriately when team sides are swapped.
6. Record latency and input/output/thinking tokens for each run.

Do not connect this output to the user-facing Draft UI until a 30–50 case benchmark
has been reviewed. Keep backend draft state, pick/ban legality, statistics, and
verified game mechanics as the source of truth.
