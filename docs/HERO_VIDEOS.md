# RoV LAB — Hero Videos (YouTube)

Hero Detail shows the latest Thai YouTube guide videos for the hero (`features/heroes/HeroVideos.tsx`).

## How it works

- The browser calls the Supabase Edge Function `hero-videos` with `{ slug }` (`services/heroVideos.ts`). The YouTube API key never reaches the client.
- The function validates the slug against `heroes`, then serves from `hero_video_cache` if the row is younger than the TTL.
- Otherwise it calls YouTube Data API `search.list` (`q = "<hero name> ROV"`, `order=date`, up to 50 results), filters with `supabase/functions/hero-videos/filter.ts`, and upserts the cache row.
- UI shows each video's publish date (from YouTube) separately from "ตรวจกับ YouTube ล่าสุด" (`hero_video_cache.fetched_at`).
- Quota/key/network failure: serves the cached row marked `stale` if there is one, else an "unavailable" empty state. After a failure the function waits 30 min before calling YouTube again (per instance).
- Missing `YOUTUBE_API_KEY`: the card shows a neutral "not enabled" message; the page keeps working.

## Filter (`filter.ts`)

A video is kept only if **all** of these hold:

1. **Hero relevance (unchanged):** the title names the hero (word boundary for Latin names, `heroes.name` or `heroes.name_th`; names shorter than 3 characters are ignored) AND the title/description mentions RoV / AoV / Arena of Valor.
2. **No banned term in the title** (see below) — dropped immediately.
3. **Thai evidence** from metadata only (see below). If Thai cannot be confirmed, the video is not shown.
4. **No banned term in the description**, unless the description is clearly a warning / anti-cheat message (see below).
5. Not a duplicate, not an upcoming live stream, valid `publishedAt`, https thumbnail. Result is sorted by YouTube's `publishedAt` (newest first), max 6.

### Thai evidence

The hero's own name (English or Thai) is removed from the text before counting, so the hero name alone never counts as Thai evidence. `relevanceLanguage=th` / `regionCode=TH` in the search request are only ranking hints and are **not** treated as evidence. A video passes if any of these is true:

- the title has at least 3 Thai letters (excluding the hero name), or
- the title is not in another script (CJK, Hangul, Cyrillic, Arabic, Vietnamese letters) and the description is clearly Thai (>= 20 Thai letters and >= 30% of its letters, after removing URLs and the hero name), or
- the channel title has at least 2 Thai letters and the description has at least 10 Thai letters.

### Filtered content types

Checked case-insensitively (NFKC-normalized, so full-width text is handled); English terms use word boundaries (`description`, `javascript`, `Hackett`, `hackathon` do not match); separators `space . _ -` or none are accepted (`mid-skin`, `MidSkin`); Thai terms are matched after removing spaces.

- Mod / skin tools: Mid Skin, Mod Skin, Skin Hack / Skin Mod / Skin Changer / Skin Injector, Mod Menu / Mod APK, modded, injector, มิดสกิน, มอดสกิน, ม็อดสกิน, สกินเถื่อน, โปรแกรมเปลี่ยนสกิน
- Cheats: Hack (hacks, hacker, hacking), Map Hack, Auto Hack, Wall Hack, Cheat (cheats, cheater, cheating), Script(s), Aimbot, โปรแกรมโกง, โปรแกรมช่วยเล่น, โปรโกง, โกงเกม, แฮ็ก/แฮก, สคริปต์
- Not matched on purpose (normal meaning): "cheat sheet", "life hack", "growth hack".
- Non-Thai videos and videos that are not about playing the hero (no hero name in the title, no RoV marker) are dropped by rules 1 and 3.

**Description rule:** a banned term in the description drops the video, except when the title/description has a protective context (e.g. ระวัง, ป้องกัน, กันโกง, เตือน, anti-cheat, beware, warning, report) **and** no promotional signal (undetected, bypass, anti-ban, download/ดาวน์โหลด, แจกฟรี, ไม่โดนแบน, ...). A banned term in the **title** always drops the video, even for warning clips.

### Limits of metadata-based language detection

- It reads text only; it does not listen to audio. A Thai-titled video narrated in another language (or the reverse) cannot be told apart.
- `search.list` returns a truncated description (~160 characters), so description-based checks only see the beginning.
- English-only titles from Thai creators are kept only if the description/channel shows enough Thai; otherwise they are hidden (by design: hiding is preferred over letting foreign clips through).
- Keyword matching can hide a legitimate clip that uses a banned word in its title.

### Cost

No change in API usage or cost: filtering runs on the `search.list` response that was already fetched (one request per refresh, 100 quota units as before). No extra YouTube request, external API, AI/LLM call, Supabase table/migration, or log line. TTL (24h), server cache, client cache, stale fallback and the 30-minute cooldown are unchanged.

### Existing cache rows

Rows cached before this filter keep their old videos until they expire (TTL) and are refreshed. When a refresh finds nothing that passes, the previous videos are kept only if they still pass the title-only checks (`sanitizeCached`: no banned term, at least 3 Thai letters in the title). To refresh a hero immediately, delete its cache row (see below).

## Setup (manual)

1. Apply `supabase/migrations/20261013_hero_video_cache.sql`.
2. Enable "YouTube Data API v3" in Google Cloud, create an API key (restrict it to that API).
3. Set Edge Function secrets: `YOUTUBE_API_KEY` (required), `YOUTUBE_CACHE_TTL_HOURS` (optional, default 48, minimum 36).
4. Deploy: `supabase functions deploy hero-videos`.

Quota: `search.list` costs 100 units; the default 10,000 units/day is about 100 refreshes per day across all heroes. With ~130 heroes each refreshed once per TTL, 24h needs 13,000 units/day (over quota), 36h about 8,700 and 48h 6,500. The function therefore uses 48h by default and never less than 36h, even if `YOUTUBE_CACHE_TTL_HOURS` is set lower (`cacheTtlHours` in `filter.ts`). Raise `MIN_TTL_HOURS` if the roster grows past ~150 heroes.

## Refreshing without redeploying

- Change `YOUTUBE_CACHE_TTL_HOURS` (applies on the next request that finds an older row).
- Force a hero: `delete from public.hero_video_cache where hero_id = '<hero uuid>';` (or delete all rows).

## Tests

`node --experimental-strip-types --test tests/videos/filter.test.ts`
