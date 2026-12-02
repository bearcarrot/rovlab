# Web Push

Phase 3 of `docs/MOBILE_APP_PLAN.md`. The decided scope covers two events:

- replies and mentions on a member's comments;
- admin announcements that an admin chooses to push.

Supported browsers:

- Chrome, Edge, Samsung Internet and Firefox on Android and desktop;
- Safari on macOS;
- the Android app (TWA, through notification delegation);
- iPhone/iPad (iOS/iPadOS 16.4+) only when the site was **added to the Home Screen** and opened from that icon.

The LINE and Facebook in-app browsers cannot receive push.

## How it works

```
reply/mention notification row ──trigger──┐
admin "ส่งแจ้งเตือน" (admin_push_announcement) ┴─> push_enqueue()
   -> push_jobs row (unique per kind+ref: a retry never sends twice)
   -> pg_net POST /functions/v1/push  { job }  + x-push-secret (Vault)
   -> push Edge Function: push_claim_job() (atomic) -> encrypt + VAPID -> push service (FCM / Mozilla / Apple / WNS)
   -> push_finish_job(): 404/410 devices deleted, a device failing 10 times deleted
```

| Piece | Where |
|---|---|
| Tables, RPCs, trigger, queue | `supabase/migrations/20261202130000_web_push.sql` |
| Sender | `supabase/functions/push/` (`webpush.ts` = RFC 8291 aes128gcm + RFC 8292 VAPID, no libraries) |
| Browser | `public/sw.js` (`push`, `notificationclick`), `src/features/push/`, Settings → การแจ้งเตือน (Notifications) |
| Admin | `/admin` → ประกาศ (Announcements) → **ส่งแจ้งเตือน** (Send notification) on a published, live announcement |
| Clean-up | `push_jobs` older than 30 days: daily `run_daily_retention()` (`20261202150000_scheduled_retention.sql`) |

### Free tier

- A job is queued only when the recipient has at least one device and has not turned replies off. Members who never turn push on cost nothing.
- Each queued job is one Edge Function invocation (the plan includes 500k per month).
- Announcements are limited to 3 per 24 hours and once per announcement. Each job sends to at most 40 × 500 devices.
- The browser module loads only on Settings, at sign-in when this browser has push on, and at sign-out. It is not part of the first page load.

### Security

- Members never read the tables. The four member RPCs act only on `auth.uid()`.
- Endpoints must be on the push-service allowlist, checked both in SQL (`push_endpoint_ok`) and in `webpush.ts`. Redirects are not followed, so a stored endpoint cannot be used to reach other hosts (SSRF).
- The Edge Function runs with `verify_jwt = false`. A POST must carry `x-push-secret`, which equals Vault `push_webhook_secret`, compared in constant time. The GET returns only the public VAPID key.
- VAPID keys are generated once by the function (first caller wins, under an advisory lock) and kept in Vault. They never appear in the repo or in env vars.
- Push payloads contain only the actor name, a 140-character excerpt of a visible comment, and a same-origin path. The service worker opens only same-origin paths.
- Signing out removes this browser's subscription, so a shared device stops showing the previous member's replies.

## Setup (once per project)

1. Apply the migration. It creates the Vault secrets `push_webhook_secret` (random) and `push_function_url`.
2. Deploy the function with JWT verification off:
   ```bash
   supabase functions deploy push --no-verify-jwt
   ```
3. Optional: set `VAPID_SUBJECT` (default `https://rovlab.app`) as a function secret.

There are no other secrets to set.

On a different project or a branch database, update the URL:
```sql
select vault.update_secret((select id from vault.secrets where name = 'push_function_url'), 'https://<ref>.supabase.co/functions/v1/push');
```

## Operations

```sql
-- recent jobs (sent / failed / devices removed)
select id, kind, created_at, claimed_at, finished_at, sent, failed, removed from public.push_jobs order by id desc limit 20;
-- devices and preferences
select count(*), count(distinct user_id) from public.push_subscriptions;
-- pg_net responses (last hour)
select status_code, count(*) from net._http_response where created > now() - interval '1 hour' group by 1;
```

**Emergency stop.** This stops all pushes immediately, and nothing else breaks:
```sql
update vault.secrets set name = 'push_function_url_off' where name = 'push_function_url';
```
`push_enqueue()` then returns false. Rename the secret back to turn pushes on again.

**Rotating the VAPID keys.** Delete both `push_vapid_*` Vault secrets. Every member then has to turn push on again in Settings: the old subscriptions stop working and are cleaned up on their next 410.
