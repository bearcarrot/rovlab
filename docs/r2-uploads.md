# Image uploads (Cloudflare R2)

App-managed images live in R2 bucket `rovlab-assets`, public at `https://assets.rovlab.app/{key}`.
Supabase is still used for Auth and Database only. Existing Supabase Storage objects are never touched.

## Flows
| Workflow | Path | Key | Who |
|---|---|---|---|
| Admin catalog icons (heroes, roles, lanes, abilities, items, rune, guides, challenger_spells, enchantments, enchantment_trees) | `POST /api/upload?kind=catalog&folder=<table>&name=<file>` | `hero-icons/<folder>/<ts>-<name>.<ext>` | `is_admin()` |
| Announcement images | `POST /api/upload?kind=announcement` | `announcements/<uuid>.<ext>` | `is_admin()` |
| Announcement image delete | `DELETE /api/upload?url=<public url>` | only `announcements/<uuid>.<ext>` on our domain | `is_admin()` |
| Community Guide cover images | `POST /api/guide-upload` | `guides/community/<userId>/<uuid>.<ext>` | any signed-in user; own user prefix is assigned server-side |
| Avatars | Supabase Edge Function `avatar` (moderation + 20 s cooldown) | `avatars/<userId>/<ts>.<ext>` | signed-in user, own folder only |
| Profile covers | Supabase Edge Function `avatar` (same moderation + 60 s cooldown) | `covers/<userId>/<ts>.<ext>` | signed-in user, own folder only; admins can remove reported covers |

## Authorization
`/api/upload` forwards the caller's Supabase JWT to `rpc/is_admin` (no service-role key). 401 = bad token, false = 403. `/api/guide-upload` validates the caller with Supabase Auth `/auth/v1/user`; it does not need `is_admin()` or a service-role key. The user ID and object key are generated server-side, so users cannot choose another folder or overwrite an existing image.
Requests to R2 are signed with a small WebCrypto SigV4 helper (`supabase/functions/_shared/r2.ts`, tested against the official AWS example) so no npm dependency is needed. Auth is checked before the body is read. Keys are built server-side from validated MIME (never client paths); PUT uses `If-None-Match: *`.
Limits: catalog 4 MB (Vercel body cap ~4.5 MB), announcements 2 MB, Community Guide covers 2 MB, avatars 500 KB, profile covers 1 MB (10 uploads per user per day). Guide covers accept JPEG/PNG/WebP only (no SVG). Types: JPEG/PNG/WebP only. SVG uploads are rejected at the server boundary; use rasterized PNG or WebP for catalog icons. Static catalog assets may use long immutable caching; user avatars, profile covers and community-guide covers use a short shared-cache lifetime so deletion does not leave a year-long stale copy.
DB order for replacements: upload -> save record -> only then delete the old object (announcements). A failed save removes the new object, never the old one. **Community Guide covers currently have no delete/replace cleanup path**: changing or deleting a guide can leave the old public R2 object orphaned. Add owner/admin cleanup before treating guide media deletion as complete.

## Env vars (server-only, never `VITE_*`)
Vercel server functions need these variables in every environment where uploads should work. The current project has the R2 variables on Production; add matching Preview targets (preferably scoped to the `feat/community-guides` branch) before testing uploads on a Preview deployment. Supabase function secrets (`supabase secrets set ...`) are also needed for `avatar` (covers reuse the same R2 + Gemini secrets):
`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME=rovlab-assets`, `R2_PUBLIC_BASE_URL=https://assets.rovlab.app`.
Create an R2 API token scoped to the `rovlab-assets` bucket with Object Read & Write only.
Local: put them in `.env.local` (git-ignored) and run `vercel dev` (plain `vite dev` does not serve `/api/*`).

## Diagnosing failures
- 503 `NOT_CONFIGURED`: an env var above is missing (Vercel function logs list names, never values).
- 401/403: session expired (guide upload) / user is not an admin (catalog and announcement upload). 503 `AUTH_UNAVAILABLE`: Supabase Auth or `rpc/is_admin` could not be reached.
- 502 `UPLOAD_FAILED`: see `r2 put failed <status>` in logs. 403 = token lacks write on the bucket; 412 = key already exists; 404 = wrong bucket/account id.
- Image uploaded but not visible: check the custom domain on the bucket, not `r2.dev`.

## Keeping Cloudflare CDN requests low (dashboard checklist)
Objects are already uploaded with `Cache-Control: public, max-age=31536000, immutable` and never overwritten, so they can be cached as long as possible. In the Cloudflare dashboard for `rovlab.app` (not configurable from this repo):
- Live Cache Rules (checked 2026-12-21): `assets.rovlab.app` is eligible for cache with Edge TTL and Browser TTL respecting origin headers; `/hero-icons/*` and `/tarot/*` override browser TTL to 1 year while edge respects origin. There is no dedicated TTL rule for user media or announcements. If user-media objects continue to use a one-year origin `max-age`, both edge and browser can retain them for that period.
- Caching > Tiered Cache: enable **Smart Tiered Cache** (fewer origin/R2 reads on a miss).
- Do not add a "Bypass cache" or short Edge/Browser TTL override for static catalog assets, and do not purge everything on deploy: keys are unique, so there is nothing to purge.

## Delete semantics for cached public objects

R2 DELETE removes the origin object, but it does **not** automatically invalidate a response already cached by Cloudflare for `assets.rovlab.app`. A cached object can remain publicly available until its TTL expires or the exact URL is purged. This matters for user-generated avatars/covers and moderation-sensitive announcement images, even though static catalog assets should keep the one-year immutable policy.

- For user media, prefer a shorter browser `max-age` (for example, 5 minutes) while keeping a longer CDN `s-maxage` if needed.
- When immediate removal is required, purge the exact public URL after the R2 DELETE succeeds. Do not purge the whole hostname for one user image.
- Remember that a CDN purge cannot clear copies already stored in a visitor's browser cache; short browser TTL is still important.
- The live bucket lifecycle configuration currently only aborts incomplete multipart uploads after 7 days; it does not expire orphaned guide-cover objects.
- Cloudflare reference: [R2 consistency model](https://developers.cloudflare.com/r2/reference/consistency/).
- Check Analytics > Cache: a healthy `assets.rovlab.app` shows a high cache-hit ratio; misses on repeated keys point to a rule overriding the origin headers.

## CORS (needed for share-image export)
The share-image canvas loads icons with `crossOrigin="anonymous"`, so `assets.rovlab.app` must answer with `Access-Control-Allow-Origin` for every site origin that exports images. The **live** `rovlab-assets` bucket CORS rule checked on 2026-12-21 allows `GET`/`HEAD` from `https://rovlab.app`, `https://rovlab.vercel.app`, and the old Preview host `https://rovlab-git-feat-official-tierlist-pip-poc-bearcarrot.vercel.app`; it does not include current Preview hosts or `www.rovlab.app`. Update only with the active origins you intend to support, then test each one. Quick check: `curl -sI -H "Origin: https://rovlab.app" https://assets.rovlab.app/<any key> | grep -i access-control`.
