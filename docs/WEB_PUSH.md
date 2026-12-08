# Web Push

Phase 3 of `docs/MOBILE_APP_PLAN.md`. The decided scope covers three events:

- replies and mentions on a member's comments;
- admin announcements that an admin chooses to push;
- **Admin Alerts** (1.6.0): a short list of items that wait for an admin, sent to admins only (see below).

Supported browsers:

- Chrome, Edge, Samsung Internet and Firefox on Android and desktop;
- Safari on macOS;
- the Android app (TWA, through notification delegation);
- iPhone/iPad (iOS/iPadOS 16.4+) only when the site was **added to the Home Screen** and opened from that icon.

The LINE and Facebook in-app browsers cannot receive push.

## How it works

```
reply/mention notification row ──trigger──┐
admin "ส่งแจ้งเตือน" (admin_push_announcement) ┤
admin alert event (4 tables, see below) ─trigger─> admin_alert_enqueue() ┴─> push_enqueue()
   -> push_jobs row (unique per kind+ref: a retry never sends twice)
   -> pg_net POST /functions/v1/push  { job }  + x-push-secret (Vault)
   -> push Edge Function: push_claim_job() (atomic) -> encrypt + VAPID -> push service (FCM / Mozilla / Apple / WNS)
   -> push_finish_job(): 404/410 devices deleted, a device failing 10 times deleted
```

| Piece | Where |
|---|---|
| Tables, RPCs, trigger, queue | `supabase/migrations/20261202130000_web_push.sql` |
| Admin Alerts (kinds, triggers, preference, claim) | `supabase/migrations/20261207100000_admin_push_alerts.sql` |
| Sender | `supabase/functions/push/` (`webpush.ts` = RFC 8291 aes128gcm + RFC 8292 VAPID, no libraries; `message.ts` = text and links) |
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

## Permission guidance by platform (1.6.0, issue #542)

`src/features/push/support.ts` decides what Settings → การแจ้งเตือน tells the member. Each state has its own message, so a blocked permission never gets the same advice everywhere:

| State | When | Message points to |
|---|---|---|
| `ready` | Notification permission is `default` (not asked yet) or `granted`, and the APIs exist | nothing; the switch works |
| `ios-install` | iPhone/iPad in a browser tab (no `PushManager`) | add RoV LAB to the Home Screen first (iOS 16.4+), open it from that icon |
| `in-app` | LINE / Facebook in-app browser | open the site in Safari or Chrome |
| `denied-ios` | iOS/iPadOS **Home Screen app** (standalone) with permission `denied` | **iOS Settings › Notifications › RoV LAB**. If RoV LAB is not listed there: remove the icon, open the site in Safari, Share › Add to Home Screen again, open it from the new icon |
| `denied` | every other browser with permission `denied` | the browser's site settings |
| `unsupported` | no service worker / `PushManager` / `Notification` (not iOS Safari) | this browser does not support notifications |

A Home Screen web app has no browser site settings, which is why `denied-ios` is separate from `denied`. The on-device check (Home Screen app and normal browser; Allow, Denied and Default) is manual; `tests/push/iosPermission.test.ts` covers the state logic.

`Notification.requestPermission()` must run inside the user's tap: iOS drops the user activation after an async step. The chain Settings switch → `usePushDevice.toggle` → `enablePush` has no `await` before the prompt, and `enablePush` is the only place that asks. Do not put a fetch, RPC or dialog in front of it (the test fails if you do).

## Admin Alerts (1.6.0, issue #542)

Push to admins when something needs a decision, so nobody has to keep the Sidebar open. It reuses the queue, sender, VAPID keys and service worker above: no new Worker, no polling.

### Event matrix

Events are the same queues that already drive the badges in `/admin` (`admin_menu_counts()`), plus comment reports. Ordinary activity (views, edits, new content) never sends a push.

| Kind (`push_jobs.kind`) | Trigger | Only when | Payload | Opens |
|---|---|---|---|---|
| `admin_comment_report` | insert on `comment_reports` | the comment is not already hidden | event, hero slug, comment id | `/heroes/:slug?c=:comment` (the admin moderates the comment in place), `/admin` if there is no hero |
| `admin_content_report` | insert on `community_content_reports` | `status = 'new'` | event, pending count | `/admin?tab=reports` |
| `admin_rank_request` | insert on `rank_verification_requests` | `status = 'pending'` | event, pending count | `/admin?tab=rank` |
| `admin_contact` | insert on `contact_messages` | `status = 'new'` | event, pending count | `/admin?tab=contact` |

Verified Creator has no request flow (admins grant it on a user), so it has no event. Coach AI feedback has a queue too but is not in this scope.

The payload never holds an email, a display name, a handle, message text, a comment body or an OpenID. The title and body are fixed text in `message.ts` (Thai and English, by device language) plus a count.

### Recipients and preference

- **Admin only**: `admin` and `super_admin` in `public.admin_users` (same rule as `public.is_admin()`). **Moderators are not recipients.** The list is never taken from the client.
- The role is checked in the database at three points: when the event is queued (an admin with Admin Alerts on and at least one device must exist, otherwise nothing is written), when the Edge Function claims the job (live join on `admin_users`, so a demoted admin stops at once) and in `set_admin_push_alerts()`.
- Preference `push_preferences.admin_alerts`, **default off (opt-in)**. Settings → การแจ้งเตือน → "แจ้งเตือนงานแอดมิน" appears only when `get_push_settings()` returns `adminAlerts`, which it does only for admins. `set_push_preferences()` never writes it.
- Turning it off means no job is queued for that user, and a job already queued skips them at claim time.

### Dedupe and rate limit

- `unique (kind, ref_id)`: a retry or a duplicate trigger never queues the same row twice.
- At most **one push per kind per 10 minutes** and **12 admin pushes per hour** in total, serialized by an advisory lock so simultaneous inserts cannot both pass.
- A push states how many items are pending at send time, so events skipped inside the window are covered by the next push and by the badge counts. The notification tag is per kind, so a newer push replaces the older one on the device.
- An item that was already handled before the job is claimed (status changed, comment hidden) sends nothing.

### Failure behavior

The triggers never block the user's action (report, contact form, rank request): an error becomes a warning. With the push URL secret removed (emergency stop below), `push_enqueue()` returns false and admin alerts stop with everything else.

### Verification checklist (run on a non-production database before applying)

The migration shape and the message builder are covered by `tests/push/adminAlerts.test.ts`. The SQL itself has to be exercised against Postgres with the Supabase stubs, the way the first push migration was:

- no subscriber, and an admin without Admin Alerts: no `push_jobs` row;
- a non-admin cannot call `set_admin_push_alerts` and `get_push_settings()` has no `adminAlerts` for them;
- role change: demote an admin with the preference on, then insert an event. The job may exist but `targets` is empty; moderators never get targets;
- retry: calling `push_enqueue` twice for one row creates one job; a second event of the same kind inside 10 minutes creates none;
- expired endpoint: 404/410 removes the device through `push_finish_job`;
- several devices: one admin with two devices gets one push per device.

Rollback is listed at the top of the migration.

## Setup (once per project)

1. Apply the migrations. The first creates the Vault secrets `push_webhook_secret` (random) and `push_function_url`.
2. Deploy the function with JWT verification off (redeploy it after 1.6.0 so `message.ts` knows the admin kinds):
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
-- admins who receive Admin Alerts right now
select count(*) from public.push_preferences pp join public.admin_users a on a.user_id = pp.user_id and a.role in ('admin', 'super_admin') where pp.admin_alerts;
-- pg_net responses (last hour)
select status_code, count(*) from net._http_response where created > now() - interval '1 hour' group by 1;
```

**Emergency stop.** This stops all pushes immediately, and nothing else breaks:
```sql
update vault.secrets set name = 'push_function_url_off' where name = 'push_function_url';
```
`push_enqueue()` then returns false. Rename the secret back to turn pushes on again.

**Rotating the VAPID keys.** Delete both `push_vapid_*` Vault secrets. Every member then has to turn push on again in Settings: the old subscriptions stop working and are cleaned up on their next 410.
