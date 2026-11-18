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

## Not yet included — merge gate

The current Loy Krathong interaction is local to the current browser tab. It does **not** yet persist prayers or display other visitors' krathongs. The randomized community queue, D1 storage, moderation/rate limiting, and separate Event Worker API must be implemented and tested before enabling the public shared experience.

No Event Worker or D1 database has been created or deployed in this change. The existing Main Proxy, Supabase, DNS, and production routing are intentionally untouched.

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
