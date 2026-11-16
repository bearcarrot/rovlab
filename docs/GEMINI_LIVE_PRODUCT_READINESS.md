# Gemini Live Draft — product rollout

## Current integration

The existing Draft Coach request continues to use the same authenticated `ai-coach` Edge Function and the same JSON response contract (`{ text }`). When the server-side flag is enabled, only the `draft-eval` action uses the Gemini Live API over a short-lived outbound WebSocket session.

- `GEMINI_LIVE_DRAFT_ENABLED=true`: opt in to Live for Draft evaluation only. Default is off.
- `GEMINI_LIVE_DRAFT_MODEL=gemini-3.8-live`: optional model override.
- `GEMINI_API_KEY`: existing server-side Gemini key; never expose it to the browser.
- All other Coach actions retain the existing model router.
- A Live connection, Function Call, schema, Thai-language, team-side, combo, confidence, and lane-role validation failure falls back to the existing server-side model route.
- Existing authenticated-user checks and the RoV LAB daily quota remain in force.
- No migration, Realtime channel, new database table, or client-side API key is required.

The Live response is a structured Function Call. The server formats it into Markdown so Draft UI and share-card consumers continue to receive the same `text` field. Generated audio is not played or returned to the browser.

## Safety and resource controls

- One Live WebSocket session per Draft analysis request.
- 35-second hard timeout for the Live session; the existing text model route is used if Live fails.
- A provider quota response (HTTP 429 or quota-related WebSocket close) activates a 60-minute per-isolate cooldown; other Live errors activate a 2-minute cooldown. Requests during cooldown skip Live and use the existing model router.
- At most one corrective turn if the model completes without the required Function Call, plus one corrective turn if the structured result fails quality validation (maximum three model turns).
- Only the structured game Draft context is sent; do not add account identifiers, email addresses, or private profile fields to the Live prompt.
- API key is passed to Google's WebSocket endpoint in its authentication query parameter and is never logged.
- Logs record model, connection status, elapsed time, token usage metadata, function-call count, correction attempts, and fallback reason; they do not log the prompt or model response.
- Successful Live results are cached using the existing per-isolate response cache and the updated cache schema.
- The Live feature flag is server-only and defaults to disabled.

## Quota and privacy caveats

The Gemini Developer API Free Tier is not unlimited. Google applies project-level request-per-minute (RPM), input-token-per-minute (TPM), and request-per-day (RPD) limits; RPD resets at midnight Pacific. Exact limits depend on the model and the project's current tier and must be checked in Google AI Studio. Experimental and Preview models have stricter limits. A 429 or quota-related WebSocket close triggers the existing fallback route.

Google's published pricing page states that Free Tier prompts and responses may be used to improve Google products. Paid Tier content is not used for that purpose and offers higher production rate limits. Before sending any personal or sensitive user content, review the applicable Google terms and use a suitable paid tier if the data-use terms are not acceptable.

Gemini Live is a stateful audio-native WebSocket API and Google documents the Live API as Preview. This Draft integration uses text input and a Function Call, but the native audio response modality is still required by the Live model; the audio itself is discarded. Model IDs, quotas, and behavior may change while Preview. Validate actual token usage and latency before choosing it as the default for all users.

## Benchmark trigger

Routine PR updates run deterministic tests only. After the provider quota resets, the repository owner can comment `/run-live-benchmark` on PR #467 to run the four Live API cases against the PR head. The workflow checks the comment author before exposing the Gemini API secret.

## Preview acceptance checklist

1. Run CI, Security, deterministic validator tests, the raw Deno WebSocket adapter smoke, and the four-case Live benchmark.
2. Review both repeated baseline answers for consistency, plus the side-swapped and sparse-skill cases.
3. Verify no enemy hero appears in our-team strengths or combos.
4. Verify no non-jungler is assigned jungle farming, no unsupported intensity/duration claims appear, and insufficient-data verdicts use low confidence.
5. Verify the Live route is enabled only in a non-production Preview environment first.
6. Observe provider 429 rate, fallback rate, latency, and tokens per successful Draft analysis.
7. Keep the feature flag off if the provider quota, quality, or data-use terms are not acceptable.

## Rollback

Set `GEMINI_LIVE_DRAFT_ENABLED=false` (or remove the secret) to return Draft evaluation to the existing model router. No client rollback or database migration is required.

## References

- Gemini Live API WebSocket setup and authentication: https://ai.google.dev/gemini-api/docs/live-api/get-started-websocket
- Gemini API rate limits: https://ai.google.dev/gemini-api/docs/rate-limits
- Gemini API pricing and data-use terms: https://ai.google.dev/gemini-api/docs/pricing
- Supabase Edge Functions outbound WebSockets: https://supabase.com/docs/guides/functions/websockets
- Supabase Edge Function runtime limits: https://supabase.com/docs/guides/functions/limits
