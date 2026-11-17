# RoV LAB Cloudflare Request Proxy

This Worker consolidates public read-only API traffic and the Supabase REST proxy on the existing Cloudflare Worker.

## Routes

- \`/api/sb\`: allowlisted public Supabase table reads and the announcement snapshot.
- \`/api/public-visitors\`: approximate distinct client-IP count for the current Bangkok calendar day, sourced from Cloudflare adaptive analytics.
- \`/api/public-stats\`: rounded public account count from the \`get_public_account_count()\` RPC.
- \`/api/public-sponsors\`: published sponsor list, validated and limited to six safe fields/rows.
- \`/sb-rest/*\`: transparent Supabase PostgREST pass-through. Only allowlisted anonymous GETs are cached; user-authorized traffic and writes bypass cache.

The three public endpoints keep their existing response shapes and URLs, so the Home page does not need a client change. The Vercel handlers remain in the repository as rollback/fallback implementations until the Cloudflare routes are verified.

## Worker secrets

Set these secrets on the Worker (never commit their values):

- \`SUPABASE_URL\`: Supabase project URL.
- \`SUPABASE_ANON_KEY\`: public anon/publishable key only; never use a service-role key.
- \`CF_ANALYTICS_TOKEN\`: Cloudflare API token with read-only \`Analytics:Read\` permission for the RoV LAB zone.
- \`CF_ZONE_ID\`: RoV LAB zone ID.

The visitors endpoint returns \`{ "visitors": null }\` with \`503 no-store\` if either Cloudflare analytics setting is missing. Other endpoints do not require the Cloudflare analytics token.

## Cache policy

| Endpoint | Edge TTL | Stale-while-revalidate |
| --- | ---: | ---: |
| \`/api/public-visitors\` | 1 hour | 5 minutes |
| \`/api/public-stats\` | 24 hours | 7 days |
| \`/api/public-sponsors\` | 1 hour | 24 hours |

Errors are not cached. A per-isolate 5-minute cooldown prevents repeated upstream calls after failures; a last-good response may be served briefly when available. Visitor fallback is restricted to the same Bangkok calendar day. Sponsor fields are revalidated before being returned; links must be HTTPS and logos must be hosted on \`assets.rovlab.app\`.

Game-data TTLs are aligned with the currently deployed Worker: stable/imported data (including \`hero_stats\`, \`hero_roles\`, and \`hero_lanes\`) 6 hours; tier-list community data 5 minutes.

## Preview validation

1. Set all four Worker secrets above.
2. Deploy to the workers.dev preview (do not attach production routes yet).
3. Test each endpoint twice and verify the second response is served from edge cache:
   - \`GET /api/public-visitors\`
   - \`GET /api/public-stats\`
   - \`GET /api/public-sponsors\`
4. Confirm method/query rejection, response shape, error fallback, and that sponsor rows never expose extra columns.
5. Compare bodies with the existing Vercel endpoints.

## Production cutover (separate, explicit step)

After preview validation and approval:

1. Add Cloudflare Worker routes for \`rovlab.app/api/public-visitors\`, \`rovlab.app/api/public-stats\`, and \`rovlab.app/api/public-sponsors\` (and \`www.rovlab.app\` equivalents if that hostname is actively used).
2. Keep the Vercel handlers in place for rollback until the Cloudflare routes are verified.
3. Monitor Worker errors, Vercel Function Invocations/Requests, Supabase Egress, and Cloudflare GraphQL API calls for at least 24 hours.
4. Remove the Vercel handlers only in a later cleanup after rollback is no longer needed.

Do not attach a catch-all route, change DNS, alter RLS, or use a service-role key as part of this migration.
