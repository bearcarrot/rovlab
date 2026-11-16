# Gemini Flash-Lite Draft benchmark

This is an isolated API feasibility test. It does not change the production AI Coach,
call Supabase, consume the RoV LAB per-user quota, or deploy application code.

## Run on GitHub (no local computer required)

1. In the repository, open **Settings → Secrets and variables → Actions**.
2. Add a repository secret named `GEMINI_API_KEY`. Paste the key directly into GitHub;
   never put it in a file, commit, issue, or chat.
3. Open **Actions → Gemini Draft Benchmark**.
4. The pull request version runs automatically when this PR is opened or updated.
   After the workflow is available on the default branch, use **Run workflow** to run
   it manually. You can optionally provide a JSON test case and model ID.
5. Open the completed run and download the `gemini-draft-benchmark-*` artifact.

GitHub requires a `workflow_dispatch` workflow to exist on the repository's default
branch before the manual **Run workflow** button is available. While this change remains
in a draft PR, its `pull_request` trigger can run on PR updates; manual dispatch becomes
available after the workflow is merged. This does not require deploying the app.

## Test case

The default smoke-test case is
`tests/fixtures/gemini-draft-benchmark.json`. It intentionally has no verified skill
packs, so the expected behavior is to report data gaps rather than invent mechanics.
Edit the fixture on the PR branch to test a different draft. For meaningful strategy
evaluation, include complete, patch-matched verified skill packs.

## Model

The default is `gemini-3.5-flash-lite`, matching the current repository fallback
default. Manual workflow runs can override the model ID.

## What the result contains

- model ID and elapsed time;
- finish reason;
- provider usage metadata, including thinking tokens when supplied;
- JSON parsing and required-field checks;
- structured answer or raw text if parsing failed.

The benchmark does not automatically retry requests. Each run makes one Gemini API
request. Keep the number of runs deliberate to control API usage.

## Acceptance criteria

1. HTTP success and valid JSON on every run.
2. All required fields present; `advantage` and `confidence` use allowed values.
3. No unsupported hero, skill, stat, or patch claims.
4. Explicit `data_gaps` when relevant skill data is absent.
5. Strategic recommendations change appropriately when team sides are swapped.
6. Record latency and input/output/thinking tokens for each run.

Do not connect this output to the user-facing Draft UI until a 30–50 case benchmark
has been reviewed. Keep backend draft state, pick/ban legality, statistics, and
verified game mechanics as the source of truth.
