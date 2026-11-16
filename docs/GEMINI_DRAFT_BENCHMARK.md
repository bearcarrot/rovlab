# Gemini 3.8 Live Draft benchmark

This is an isolated benchmark of the **Gemini 3.8 Live API** over a real Live WebSocket session. It does not call the RoV LAB Supabase project, production `ai-coach`, Draft UI, or deployment.

## Run without a local computer

1. In GitHub, open **Settings → Secrets and variables → Actions**.
2. Add a repository secret named `GEMINI_API_KEY`. Paste the key directly into GitHub; never put it in a file, commit, issue, or chat.
3. Open **Actions → Gemini Live Draft Benchmark**. A PR update runs the benchmark automatically; manual dispatch is available after the workflow is merged into the default branch.
4. Download the `gemini-live-draft-benchmark-*` artifact from the completed run.

The existing Supabase secret cannot be read or transferred into GitHub by this workflow. Adding the same API key as a GitHub Actions secret is required; do not expose it in chat.

## What is actually tested

- Model ID defaults to `gemini-3.8-live`.
- Connects to the Gemini **Live API** using the `v1beta` Live WebSocket session, not `generateContent`.
- Sends the draft context as text through Live session client content.
- Requests a structured result through a declared function, because Gemini 3.8 Live does not support Structured Outputs. It does support Function Calling.
- Uses audio response modality as required by the native-audio Live model and captures output transcription for readable diagnostics.
- Validates required Draft fields and records latency, usage metadata when returned, transcript, and function arguments.

The function call is the machine-readable result; the transcript is diagnostic only. The model is required to call `submit_draft_analysis`.

## Test case

The default fixture `tests/fixtures/gemini-draft-benchmark.json` uses the latest draft context and the user-supplied RoV LAB Patch 10.30 skill pack for Riktor and Omen. Other heroes intentionally have no verified skill data, and both Roam slots are blank. The model must limit its claims and identify those gaps. Add complete, patch-matched skill packs before drawing conclusions about the full team matchup.

## Safety and cost

- One Live API session per workflow run; no automatic retry.
- No Supabase calls, no production quota use, no application changes.
- Google currently lists a Free Tier for Gemini 3.8 Live, but free-tier content may be used to improve Google products. Do not send private or user-identifying data.
- Keep runs deliberate. The workflow has a 5-minute job timeout and stores the result artifact for 14 days.

## Acceptance criteria

1. Live WebSocket connection succeeds with the exact model ID.
2. The model invokes `submit_draft_analysis` with every required field.
3. No unsupported hero, skill, stat, or patch claims.
4. Explicit `data_gaps` when relevant verified skill data is absent.
5. Strategic recommendations change appropriately when team sides are swapped.
6. Review latency, returned usage metadata, transcript, and output for each case.

Do not connect this output to the user-facing Draft UI until a 30–50 case benchmark has been reviewed. Backend draft state, pick/ban legality, statistics, and verified game mechanics remain the source of truth.
