# Gemini 3.8 Live Draft benchmark

This benchmark evaluates the **Gemini 3.8 Live API** over a real Live WebSocket session. It does not call Supabase, the production `ai-coach` endpoint, the Draft UI, or any deployment.

## Run without a local computer

1. In GitHub, open **Settings → Secrets and variables → Actions**.
2. Add a repository secret named `GEMINI_API_KEY`. Paste the key directly into GitHub; never put it in a file, commit, issue, or chat.
3. PR updates run the deterministic validator tests without consuming Gemini quota.
4. To run the Live API cases after quota reset, comment `/run-live-benchmark` on PR #467 as the repository owner (or use **Actions → Gemini Live Draft Benchmark → Run workflow** after the workflow is available on the default branch).
5. Download the `gemini-live-draft-quality-*` artifact from the completed run.

The workflow makes one Live WebSocket session per test case. It allows one corrective turn if the model omits the Function Call and one corrective turn if the returned structure fails deterministic quality checks (maximum three model turns). It does not retry indefinitely.

## Grounded test fixture

The fixture uses the current RoV LAB hero ability records read from the database on 2026-11-16 for the eight selected heroes: Omen, Zephys, Liliana, Hayate, Riktor, Kriknak, Krixi, and Tel'Annas. Both Roam slots are empty. The benchmark therefore tests both full selected-hero skill grounding and the model's ability to admit that team composition data is still incomplete.

The Live workflow first smoke-tests the exact raw Deno WebSocket adapter used by `ai-coach`, then runs the four SDK benchmark cases:
1. Baseline repeated twice — measure answer consistency.
2. Side-swapped — exchange the teams and their team tags; the model must reverse team attribution.
3. Sparse skill data — retain only Omen and Riktor skill packs; the model must not invent missing hero skills.

The skill descriptions are a read-only snapshot of RoV LAB data. Check that the database ability pack matches the current game patch before using any test output as a patch-level truth.

## What is validated

The model must invoke `submit_draft_analysis` with all 9 fields:
`advantage`, `confidence`, `verdict_reason`, `strengths`, `risks`, `combos`, `counterplay`, `game_plan`, and `data_gaps`.

The deterministic validator rejects:
- Missing fields, wrong enums, wrong array/object types, or missing early/mid/late plan.
- English-dominant output.
- Enemy heroes placed in our team's strengths or combos.
- Combos that do not identify at least two of our heroes.
- A non-low confidence level when the verdict is `insufficient_data`.
- Unsupported intensity claims (for example, ungrounded claims of high damage, long duration, or continuous effects).
- Explicitly assigning jungle farming to a hero whose supplied lane data does not include Jungle.

The validator is deliberately conservative. Passing it does not prove every tactical statement is correct; review the full artifacts for skill-level accuracy, matchup logic, and usefulness.

## Runtime and usage

The workflow records elapsed time, usage metadata, the function-call result, missing fields, and validator errors. The Live API's native audio response modality is required even though this benchmark consumes the structured Function Call and discards generated audio. Watch the returned usage metadata rather than assuming the Live route is cheaper.

## Safety, privacy, and quota

- One Live session per case; one corrective turn maximum; no unbounded retry.
- No Supabase calls, production quota use, or application deployment.
- No user identifiers or private profile data should be included in the fixture.
- Google states that Free Tier prompts and responses may be used to improve Google products. Paid Tier content is not used for that purpose.
- Free Tier is not unlimited. Gemini API limits are project-level RPM, input TPM, and RPD, vary by model and tier, and can be viewed in Google AI Studio.
- Do not assume product availability or quota from a successful benchmark run.

## Acceptance criteria

Before enabling Live for users:
1. CI, Security, and deterministic validator tests pass.
2. Baseline repeats have stable team verdicts and do not contradict the confidence/data-gap rules.
3. Side-swapped and sparse-data cases pass all validators.
4. A human reviews the actual skill descriptions, combo sequencing, counterplay, and game-phase plan.
5. Live is enabled only in a non-production Preview first, then monitored for provider 429s, fallback rate, latency, and token usage.
6. The Free Tier data-use terms are acceptable for the context being sent, or a Paid Tier is used.

See [GEMINI_LIVE_PRODUCT_READINESS.md](GEMINI_LIVE_PRODUCT_READINESS.md) for the guarded `ai-coach` integration and rollback procedure.
