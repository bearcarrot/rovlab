# Seasonal Events

## Scheduler and event windows

- One page-wide scheduler in `AppShell`; it wakes only at event boundaries and makes no scheduler network requests.
- Event windows use Thailand (`Asia/Bangkok`) local dates; the scheduler computes upcoming boundaries and wakes only when needed.
- Fixed-date events (Christmas and New Year) recur automatically every year without manual activation.
- Christmas runs only on 25 December (00:00–23:59:59 Thailand time); Santa and snow are ambient effects.
- New Year begins at 23:59:50 Thailand time with a synchronized 10-second countdown to midnight. After the countdown, multi-ring fireworks launch in randomized sizes, colors, shapes, and intervals for a randomized 3–5 minutes. A short HAPPY NEW YEAR title appears at the start of the celebration. Sound is synthesized with Web Audio after the visitor explicitly enables it; no audio files or dependencies are downloaded.
- Lunar events such as Loy Krathong use an explicitly confirmed Gregorian date for each year; the 2026 date is 24 November. Future dates are added when confirmed.
- The Settings seasonal-events toggle remains the user's opt-out and updates the event layer immediately.
- Preview-only activation is available on localhost and Vercel preview hosts with `?seasonalPreview=loy-krathong`, `?seasonalPreview=christmas`, or `?seasonalPreview=new-year`.

## Loy Krathong experience

- Two selectable R2 artworks (banana-leaf and lotus), 120-character prayer, randomized vertical launch lanes, and immediate local animation.
- The shared feed is polled immediately when the event becomes active, then every 60 seconds while the browser tab is visible. Polling pauses while the tab is hidden and refreshes immediately when the visitor returns.
- When recent submissions exist, they are shown normally. When the feed is quiet, the Worker selects one existing prayer from the one-day retention window at random; the client replays one ambient prayer at most every 30 seconds.
- Ambient replay creates no new database records and does not change submission counts. This prevents an empty river when community activity is low.
- The sender's own krathong launches immediately after the API accepts the prayer.
- Prayer bubbles render in a separate overflow-visible layer; decorative layers do not intercept page interactions.
- Animations respect `prefers-reduced-motion`.

## Christmas experience

- Santa artwork: `event/Christmas/Santa.gif (animated, 1.35 MB)` from the existing R2 bucket.
- Santa appears at randomized intervals and travels across the viewport in either direction.
- The uploaded artwork faces left. Right-to-left uses the source orientation; left-to-right flips it horizontally.
- Each flight receives a randomized tilt. Snowfall is CSS-only and decorative.
- Santa and snowfall respect `prefers-reduced-motion`.

## New Year experience

- The preview starts a 10-second countdown when the preview component mounts; the live event aligns the countdown to midnight in Thailand.
- Multi-ring CSS fireworks vary in size, color, shape, position, and launch interval. Concurrent bursts are capped to keep mobile rendering light.
- A HAPPY NEW YEAR title appears briefly at the start of the celebration.
- Firework sound is synthesized with Web Audio only after the visitor taps the sound toggle; no audio files or dependencies are downloaded.
- Each visitor gets a randomized 3–5 minute fireworks window after midnight. Reduced-motion preferences disable visual fireworks.

## Shared community API

- Dedicated Worker: `rovlab-seasonal-events`
- D1: `rovlab-seasonal-events` (APAC primary, read replication disabled)
- Endpoint: `https://rovlab-seasonal-events.rovlab.workers.dev`
- Source and migration: `workers/seasonal-events/`
- `GET /v1/krathongs` returns recent submissions (last 35 seconds, max 12); if none exist, it returns one random existing prayer from the last day with `ambient: true`.
- `POST /v1/krathongs` accepts only the two supported krathong types and up to 120 Unicode characters. Before insert, the Worker normalizes the prayer and checks it against the `blocked_words` table in D1; rejected submissions return `PROFANITY_DETECTED`.
- Client addresses are HMAC-SHA256 hashed; raw IP addresses are never stored. One submission per address every eight seconds. Links and control characters are rejected.
- Old records are deleted by a D1 trigger when a new krathong is inserted.
- The `blocked_words` table is seeded by migration `0002_create_blocked_words.sql`; entries can be enabled or disabled directly in D1. This automated word filter is a first-pass filter, not full human moderation.

## Isolation and assets

The Worker is isolated from the existing Discord Bot and Main Proxy. It has no custom route on `rovlab.app`; the frontend calls its dedicated `workers.dev` hostname. Supabase, DNS, Main Proxy, and Discord Bot are untouched.

Assets are served from the existing `rovlab-assets` R2 bucket:
- `event/Loy_krathong/Krathong_banana_leaf.webp`
- `event/Loy_krathong/Krathong_Lotus.webp`
- `event/Christmas/Santa.gif`

No new npm dependencies or external services are introduced.
