# RoV LAB Seasonal Events API

An isolated Cloudflare Worker + D1 service for the shared Loy Krathong experience. Fixed-date seasonal events are scheduled annually in the frontend; lunar dates are explicitly configured per year.

## Isolation

- Worker: `rovlab-seasonal-events`
- D1: `rovlab-seasonal-events` (APAC primary, read replication disabled)
- Public endpoint: `https://rovlab-seasonal-events.rovlab.workers.dev`
- Does not attach routes to `rovlab.app`.
- Does not modify `rovlab-request-proxy`, `rovlab-discord-bot`, Supabase, or existing D1 databases.

## API

- `GET /health` — service and D1 health check.
- `GET /v1/krathongs` — recent public krathongs (last 35 seconds, maximum 12). If no recent items exist, returns one random existing prayer from the last one-day retention window with `ambient: true`.
- `POST /v1/krathongs` — create a krathong with `{ "kind": "banana-leaf" | "lotus", "prayer": "..." }`.

Ambient fallback is read-only: it reuses existing rows and does not create new submissions. Prayers are limited to 120 Unicode characters. Before insert, the Worker normalizes the prayer and checks it against the D1 `blocked_words` table; matches are rejected with `PROFANITY_DETECTED`. The starter list is seeded by `migrations/0002_create_blocked_words.sql`; set `enabled = 0` to disable an entry. A client address is HMAC-SHA256 hashed with the `RATE_LIMIT_SALT` secret; raw IP addresses are never stored. Each address can submit once every eight seconds. Records older than one day are removed by a D1 trigger when a new record is inserted.

CORS permits the production RoV LAB origin, RoV LAB Vercel previews, and localhost for development. This is not an authentication boundary; server-side validation and rate limiting are still enforced.

## Setup

1. Create the D1 database and apply all migrations in order (`0001_create_krathongs.sql`, then `0002_create_blocked_words.sql`).
2. Set the Worker secret: `wrangler secret put RATE_LIMIT_SALT`.
3. Deploy from this directory: `wrangler deploy`.

Do not add a route on the main RoV LAB domain. The frontend calls the dedicated `workers.dev` endpoint directly.
