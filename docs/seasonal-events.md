# Seasonal Events

## Current implementation

- A single global mount in `AppShell`; the layer is omitted on `/admin`.
- Event windows use explicit UTC timestamps that represent Thailand (Asia/Bangkok) local boundaries.
- Event definitions carry a priority. New Year outranks Christmas while Christmas ambient effects may continue underneath.
- Loy Krathong has a client-side composer with four selectable styles, a 120-character prayer, and immediate local animation.
- Decorative layers use CSS only, respect `prefers-reduced-motion`, and do not intercept clicks outside the composer controls.
- Preview-only activation is available on localhost and Vercel preview hosts with `?seasonalPreview=loy-krathong`.

## Not yet included — merge gate

The current Loy Krathong interaction is local to the current browser tab. It does **not** yet persist prayers or display other visitors' krathongs. The randomized community queue, D1 storage, moderation/rate limiting, and separate Event Worker API must be implemented and tested before enabling the public shared experience.

No Event Worker or D1 database has been created or deployed in this change. The existing Main Proxy, Supabase, DNS, and production routing are intentionally untouched.

## R2 asset convention

Future event assets belong in the existing `rovlab-assets` bucket under `event/{eventname}/`, for example `event/loy-krathong/krathong-lotus.png`. This change uses CSS/emoji placeholders and does not upload or overwrite any R2 objects.

## Manual preview

Open a Vercel Preview URL with:

```text
?seasonalPreview=loy-krathong
```

Check mobile and desktop layouts, safe-area spacing, bottom navigation clearance, composer controls, and the immediate left-to-right launch animation.
