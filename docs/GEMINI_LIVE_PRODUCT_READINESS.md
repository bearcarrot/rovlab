# Gemini Live — Universal Coach rollout

## Scope and dependency

- PR #467 introduces the dedicated structured Live adapter for Draft evaluation.
- PR #468 stacks on #467 and expands Gemini 3.8 Live to every Coach AI action, open-ended text chat, Combo, and verified Game Data detail.
- Merge order is #467 first, then #468. Neither PR is merged to `main` by this implementation pass.

## Provider routing

The authenticated `ai-coach` Supabase Edge Function retains its existing request/response contract (`{ text }`), user authentication, email-confirmation check, daily quota, response cache, feedback path, and hero/item validation.

- Gemini 3.8 Live is primary for all actions by default.
- Draft uses `submit_draft_analysis` with the existing structured nine-field result.
- Other actions use `submit_coach_answer` and return a Thai answer string.
- The existing server-side model router is the fallback when Live is unavailable, times out, hits provider quota, omits its Function Call, fails Thai-language validation, or returns an answer rejected by existing hero/item checks.
- A Live failure does not trigger a tight Live retry loop. The request falls back to the existing router immediately.
- Hard timeouts are 25 seconds for structured Draft and 20 seconds for generic Coach chat; timeout triggers fallback.
- `GEMINI_LIVE_COACH_ENABLED=false` disables Live as an incident switch; default is enabled.
- `GEMINI_LIVE_COACH_MODEL` optionally overrides the model; default is `gemini-3.8-live`.
- The existing server-side `GEMINI_API_KEY` is reused. No new secret value or browser credential is introduced.

Gemini 3.8 Live is audio-native and requires `responseModalities: [\"AUDIO\"]`. Coach AI sends text input and receives structured Function Call arguments; generated audio is not played or returned to the browser. Do not change the modality to `TEXT` for this model.

## Coach actions and context

- Hero Detail: hero facts, verified skills, stats, counters, and selected build context.
- Counter Pick: selected enemy, its verified skills, and counter records.
- Matchup: both heroes, available skills, and matchup context.
- Draft Assistant: current teams, draft rules, skills, counters, and combos.
- Build: selected database build, patch provenance, items, runes, spell, and enchantments.
- Combo: up to eight currently filtered Combo records and the heroes already loaded for the page.
- Game Data: the verified catalog item currently open in Game Data detail.
- Freeform chat: user text plus relevant page context and up to four recent user/Coach messages (maximum 500 characters each). When page context is already large, history is omitted rather than truncating important game data.

Context is assembled from data the page already loaded. Combo and Game Data Coach registration does not add another Supabase query.

## Resource and fallback controls

- A per-isolate admission guard permits one Live session at a time and estimates a conservative 12,000-token rolling-minute budget, including a fixed output reserve.
- This guard is not a project-wide/global TPM coordinator. Supabase Edge Function isolates do not share this in-memory state. Gemini's project-level TPM is authoritative; provider 429/1011 quota responses trigger fallback.
- Provider quota errors activate a 60-second per-isolate cooldown, aligned with the minute-level TPM window. Other Live errors activate a 2-minute cooldown.
- The per-user daily quota remains 20 requests; this is separate from Google's project-level RPM/TPM/RPD.
- The context cap remains 8,000 characters. Freeform history is bounded before it reaches the Edge Function.
- Logs record action, provider, status, elapsed time, usage metadata, fallback reason, and validation outcome; prompts, context, user IDs, and credentials are not logged.

A global cross-isolate limiter would require shared coordination infrastructure. It is intentionally not added in this low-resource pass; do not describe the local guard as a guaranteed project-wide TPM cap.

## Benchmark and Preview gate

Latest real API validation on PR #468:

- Draft WebSocket smoke: passed.
- Generic Coach WebSocket smoke: passed; returned a grounded Thai answer through its Function Call.
- One complete four-case Draft suite passed: repeated baseline, side-swapped teams, and sparse-skill context. All four returned `insufficient_data` with low confidence, and the cross-case consistency evaluator reported no errors.
- The suite showed material variance in latency and reasoning-token use. Successful Draft cases were roughly 5K–9.6K total tokens when prompt, response, and thought-token counts are considered; the generic Coach smoke was roughly 1.3K.
- Duplicate concurrent validation also exposed both expected fallback conditions: one run received a provider 429, and another Draft run completed without the required Function Call after its corrective turn. These are not hidden as successes; the Edge Function falls back to the existing model router in both cases.
- This confirms the fallback path is required. Live is the primary attempt, not a guarantee that every request will complete through Live.

Routine PR updates run deterministic tests only. The actual Live API benchmark is intentionally not run automatically because it consumes the same project TPM shared by all Coach users.

Before any Production rollout:

1. Run CI, Security, deterministic Live adapter tests, and the raw Deno WebSocket adapter smoke.
2. Wait until the Gemini project quota has recovered, then explicitly trigger the real Live benchmark.
3. Review repeated baseline, side-swapped, sparse-context, and multi-action cases for Thai consistency and correct hero/team attribution. The latest complete four-case suite passed, but duplicate runs exposed a 429 and a missing Function Call; keep fallback enabled.
4. Verify Draft schema, Combo grounding, Game Data facts, build item grounding, and no invented skill names or statistics.
5. Validate all actions on Supabase Preview with `GEMINI_LIVE_COACH_ENABLED=true`.
6. Test fallback by forcing a Live quota/transport/validation failure and confirm the existing router returns a usable answer.
7. Observe real token usage, latency, provider quota errors, and fallback rate.
8. Keep Production unchanged until the owner explicitly approves deployment and any required secret/configuration changes.

## Rollback

Set `GEMINI_LIVE_COACH_ENABLED=false` on the Supabase Edge Function to route all Coach AI requests through the existing model router. No client rollback or database migration is required.

## References

- Gemini 3.8 Live model capabilities and audio-only response modality: https://ai.google.dev/gemini-api/docs/models/gemini-3.8-live
- Gemini Live API output transcription and function calling: https://ai.google.dev/gemini-api/docs/live-api/capabilities
- Gemini API project-level rate limits: https://ai.google.dev/gemini-api/docs/rate-limits
- Supabase Edge Functions outbound WebSockets: https://supabase.com/docs/guides/functions/websockets
