# Seasonal Events

## Current implementation

- A single global mount in `AppShell`; the layer is omitted on `/admin`.
- Event windows use explicit UTC timestamps that represent Thailand (Asia/Bangkok) local boundaries.
- Event definitions carry a priority. New Year outranks Christmas while Christmas ambient effects may continue underneath.
- Loy Krathong has two selectable R2 artworks (banana-leaf and lotus), a 120-character prayer, randomized vertical launch lanes, and immediate local animation.
- Prayer bubbles render in a separate overflow-visible layer so long messages are not clipped by the river viewport. The launch control is positioned on the lower-left to avoid the Coach AI FAB default lower-right position.
- Decorative layers use CSS only, respect `prefers-reduced-motion`, and do not intercept clicks outside the composer controls.
- The shared Settings page (`/settings`) exposes a seasonal-events toggle in both desktop Sidebar and mobile Drawer navigation. Its preference is stored locally on the device and updates the event layer immediately; there is intentionally no close (X) button on the event itself.
- Preview-only activation is available on localhost and Vercel preview hosts with `?seasonalPreview=loy-krathong`.

## Shared community API

The shared Loy Krathong API now runs on a dedicated Cloudflare Worker and D1 database:

- Worker: `rovlab-seasonal-events`
- D1: `rovlab-seasonal-events` (APAC primary, read replication disabled)
- Endpoint: `https://rovlab-seasonal-events.rovlab.workers.dev`
- Source and migration: `workers/seasonal-events/`
- The frontend polls the shared feed every 10 seconds only while the event layer is mounted.
- New prayers are persisted and become visible to other visitors; the sender's krathong still launches immediately after the API accepts it.
- The API accepts only the two supported krathong types and up to 120 Unicode characters.
- Each client address is HMAC-SHA256 hashed with a Worker secret; raw IP addresses are never stored. A client can submit once every eight seconds. Links and control characters are rejected; full human moderation is still a separate follow-up.
- Old records are deleted by a D1 trigger when a new krathong is inserted; the feed only returns the last 35 seconds.
- CORS permits the production RoV LAB origin, RoV LAB Vercel previews, and localhost for development.

The Worker is isolated from the existing Discord Bot and Main Proxy. It has no custom route on `rovlab.app`; the frontend calls its dedicated `workers.dev` hostname. Supabase, DNS, and existing production routing are untouched.

## Remaining merge gate

The backend and frontend integration are in place, but the public shared experience must remain behind review until the latest Preview is tested across at least two separate browser sessions. Confirm that submissions appear across sessions, rate limiting works, and the existing event animation and Settings toggle still behave correctly.

## R2 assets

Assets are in the existing `rovlab-assets` bucket and served from `https://assets.rovlab.app`:

- `event/Loy_krathong/Krathong_banana_leaf.webp`
- `event/Loy_krathong/Krathong_Lotus.webp`

The filenames and directory casing are intentionally used exactly as uploaded. No R2 objects were modified by the application change.

## Manual preview

Open a Vercel Preview URL with:

```text
?seasonalPreview=loy-krathong
```

Check mobile and desktop layouts, safe-area spacing, bottom navigation clearance, composer controls, both R2 images, and the immediate left-to-right launch animation.
