# RoV LAB — Coach AI

> Last reviewed: 2026-11-16

## Purpose

Coach AI provides contextual gameplay analysis based on data available to RoV LAB.

It is an analytical assistant, not an official RoV game service or authoritative source of game information.

## Current Integrations

The project documentation has reported Coach AI integration with:

- Hero Detail
- Counter Pick
- Matchup
- Draft Assistant
- Item Build
- Combo
- Verified Game Data detail

Home insights are intentionally separate while the Home insight dataset remains mock/placeholder data. The Coach FAB is a Universal Coach: players can ask any RoV-related question in free text, with page-specific Quick Chats retained as optional starters. Freeform turns merge the available contexts registered by that page, prioritize the topic inferred from the question, and retain up to four recent user/Coach messages when the bounded context budget allows.

Operational details should be verified against the deployed Edge Function before being treated as current.

## Universal freeform behavior

- Freeform chat accepts questions on any topic; it does not require a predefined Quick Chat or action ID. RoV questions use available RoV LAB context and general game knowledge, while unrelated general questions can also be answered when the model has sufficient confidence. It uses the generic `coach-chat` route and the same server-side Live-first/fallback pipeline.
- Quick Chats are optional shortcuts, not a limit on the questions users may ask.
- The client merges the page's registered Quick Chat contexts rather than selecting only one. Topic selection prioritizes draft, build, combo, balance, counter, or matchup data when available; duplicate fields retain the richer supplied value.
- Context and recent conversation history are bounded before serialization. History is limited to the last four user/Coach turns, each trimmed to 500 characters, and is omitted when it would exceed the budget.
- Hero Detail shares the already-loaded balance changes shown on the page with Coach AI; this reuses the existing balance request and does not add a query.
- The model may answer from general RoV knowledge when appropriate, but must label it as general knowledge rather than RoV LAB-verified data. Patch-sensitive values, current meta, and unsupported statistics must be qualified or left unanswered.
- Server-side hero/item name validation remains strict for structured Quick Chats. Generic `coach-chat` skips page-only name validation and the associated catalog reads so valid general-knowledge examples are not rejected; the prompt still forbids invented LAB statistics and unsupported patch details.
- Combo analysis uses the Combo and hero summary data already loaded by the page. If skill-level detail is not present in that context, Coach AI must not invent skill names or combo sequences.
- Patch Notes questions trigger an on-demand read of `patches`, `hero_balance_changes`, and hero names in the `ai-coach` Edge Function. It resolves the newest patch by `released_at`, maps balance rows using the release date before the joined patch code (matching the Patch Notes page), and sends a compact set of changes to Gemini. Ordinary Coach questions do not run these queries. No migration, client query, Realtime subscription, or new table is required. If the query fails or no rows exist for the newest patch, Coach must say the data is unavailable rather than inventing patch details; if the context is capped, it must disclose omitted entries.

## Additional on-demand knowledge (1.6.7)\n\n- Hero and item names are always English, including patch-note and guide answers.\n- Patch History is loaded only for historical/specific-patch questions; it returns the requested patch or the latest five patches.\n- Published guides are queried only for guide/how-to questions.\n- Item counter questions load the item catalog on demand and ground recommendations in English names, stats, and passives. Anti-heal advice must explain effects and limitations.\n- These lookups reuse existing tables and do not require migrations, Realtime, or client queries.\n\n## Context Supplied to the Model

Depending on the feature, Coach AI may receive assembled information such as:

- hero information
- hero statistics
- counters
- synergies
- matchup information
- items
- item builds
- draft context
- heuristic labels
- user-selected context

The model should reason from supplied context instead of inventing unavailable statistics or skill names/slots. Hero skill context includes the original database slot, a normalized `slotLabel`, and an explicit availability flag.

## AI Limitations

AI output can:

- contain factual errors
- misinterpret game mechanics
- overgeneralize from limited data
- inherit errors from source datasets
- become outdated after game patches
- provide recommendations that are not optimal in a particular match

AI output should therefore be treated as assistance rather than a guarantee.

## API Key Security

Private AI provider credentials must remain server-side.

The Gemini API key must not be exposed through frontend variables such as:

```text
VITE_GEMINI_API_KEY
```

The intended architecture is to keep provider credentials in Supabase Edge Function secrets and call the model from the server-side function.

## Provider routing

The Universal Coach implementation is being introduced in stacked PR #468 on top of Draft Live PR #467.

- Gemini 3.8 Live is the primary provider for all Coach actions when the Universal Coach code is deployed.
- Draft keeps its dedicated structured Function Call; other actions use a generic answer Function Call.
- The existing server-side model router remains the fallback for Live quota, transport, timeout, missing Function Call, Thai-language, and answer-validation failures.
- The server-only override `GEMINI_LIVE_COACH_ENABLED=false` disables Live and returns all actions to the existing router. The default is enabled.
- `GEMINI_LIVE_COACH_MODEL` overrides the model; default is `gemini-3.8-live`.
- `GEMINI_API_KEY` remains server-side. No client key, new table, migration, Realtime channel, or extra Combo/Game Data query is required.
- Live admission control is conservative but per Edge Function isolate; it is not a globally shared TPM counter. Gemini's project-level TPM remains authoritative and provider quota errors must always fall back.

## Edge Function

The project has used an Edge Function named:

```text
ai-coach
```

The exact deployed implementation, model configuration, retry behavior, and fallback behavior should be verified before documenting them as guaranteed production behavior.

## Avatar Processing

The project has also used an `avatar` Edge Function for AI-assisted profile image inspection.

Uploaded images should be validated for:

- file type
- file size
- processing result

The system should fail safely when validation or AI processing fails.

## AI Output Policy

Coach AI should:

1. Separate supplied facts from analysis.
2. Avoid inventing unavailable statistics.
3. Avoid claiming that AI analysis is official.
4. Mention uncertainty when the underlying data is incomplete.
5. Prefer patch-aware information.
6. Make recommendations conditional on the match context.
7. Avoid presenting heuristics as guaranteed outcomes.
8. Use natural, player-friendly Thai; never expose internal JSON keys or raw heuristic field names such as `mobility`, `frontline`, `cc`, `lateGame`, or `teamCombos`.
9. Translate heuristic scores into qualitative explanations and describe what they mean for the match; do not show internal scores unless the user asks.
10. Pair each weakness with a practical response, and explain combo order (initiator, follow-up, finisher) only when supported by supplied skill data.
11. Whenever an answer discusses a hero skill, identify both its slot (Skill 1, Skill 2, Ultimate, or passive) and its supplied skill name when the context explicitly maps the name to that slot.
12. Never infer a skill slot from a skill name or its order in a list. Frontend context maps `hero_abilities.slot` values `1`–`4` to Skill 1–4 and `passive` to passive; `-ex` / `-ex2` variants retain the original slot and are labeled as an extra form. Use only the supplied `slotLabel`; unknown slots remain unmapped. If `skillsAvailable` is false, do not describe specific skills.
13. For combos and enemy counterplay, connect each named skill to its practical role or threat, then explain the response in actionable terms. Counter Pick now sends the selected enemy’s actual skill data alongside counter records; Matchup sends all available skill rows without an arbitrary six-row cap.
14. Use short sentences and clear headings for draft analysis; omit sections that lack supporting context rather than filling them with guesses.

## Answer Feedback (Like / Dislike)

Every Coach AI answer (floating chat and inline ask buttons) has a "คำตอบนี้ถูกต้องไหม?" row.

- **Like** is saved immediately.
- **Dislike** opens a required "ผิดตรงไหน?" field (3 to 500 characters), then saves a report.
- Reports store the question, the answer, the page path and, for dislikes only, the exact data given to the AI
  (same 8000-character cut as the Edge Function). This lets an admin tell "the AI made it up" apart from "our data is wrong".
- Storage is the `coach_feedback` table (migration `20261010_coach_feedback.sql`). Clients never touch the table:
  they call `submit_coach_feedback` (own rows, validated, 30 per user per 24h). Only admins read and triage, via
  `admin_list_coach_feedback`, `admin_update_coach_feedback` and `admin_coach_feedback_counts` (all check `is_admin()`).
- Admins review in `/admin` under the "รีวิว Coach AI" tab and set a status: new, reviewed, fixed or dismissed, with a note.

## Hero Detail build context

On Hero Detail the quick chats "ทำไมบิลด์นี้เหมาะ" and "ปรับไอเทมตามศัตรู" send the build currently selected in the
"บิลด์แนะนำ" card (`features/heroes/buildCoachContext.ts`). It is loaded once by `useHeroBuilds`, so the card and Coach AI
always use the same build.

- `build` carries: `buildId`, `kind` (curated/heuristic), `patch`, `latestPatch`, `patchIsLatest` (false = older than the
  current patch; null = latest patch unknown), `createdAt`, ordered `items` (`id` = `items.slug`, Thai name, phase, cost,
  a few stats, trimmed passive/reason), `runes`, `challengerSpell`, `enchantments`. Items missing from the `items` table
  are skipped, never invented. Text is trimmed step by step to stay under the 8000-char cut; the item/rune lists are never cut.
- No build for the hero: context has `build: { available: false }` so the model must say so instead of inventing one.
  While builds are loading or failed, the two build chats are not registered (the other quick chats work as before).
- `ai-coach` rules 6-10 separate "ข้อมูลในระบบ" (database facts) from "คำแนะนำจาก AI", forbid calling an old-patch build
  the latest meta, and limit item swaps to `build.items` (anything else only as a category, e.g. magic resist).
- When the context has `build.items`, `ai-coach` also checks the answer for item names that are not in the context
  (retry once, then error), same idea as the hero-name check. Item names shorter than 6 Thai / 5 Latin characters are
  skipped (too ambiguous). This check does nothing for requests without a build, so other pages are unaffected.

## Coach AI prompt regression tests

`tests/coach/prompt.test.ts` checks the player-facing prompt contract: consistent CC terminology, skill-slot grounding, actionable combo/counterplay guidance, separation of facts from heuristic estimates, grounded game plans, and omission of unsupported claims. Run with `npm test`.

## CC terminology

Use **CC** as the standard player-facing term for Crowd Control in every Coach AI response, for both the user's team and the enemy team. Do not replace it with longer Thai phrases such as "พลังควบคุมฝูงชน", "การควบคุมฝูงชน" or "การคุมฝูงชน". When the supplied skill data supports it, name the specific CC effect (for example: ลอยขึ้น, สตัน, สโลว์, ผลัก or ดึง) so the advice remains precise. This is terminology guidance only; it does not change draft scoring or skill data.

## Skill slot context mapping

`src/features/heroes/coachSkills.ts` is the shared mapper used by Hero Detail, Counter Pick, and Matchup. It preserves the raw slot, adds a player-facing `slotLabel`, trims descriptions, and explicitly marks whether skill data is available. Draft Assistant uses the same slot-label mapper in its per-hero skill context. Extra-form suffixes (`-ex`, `-ex2`) are variants of the base slot, not a new skill number. Unknown slot values are intentionally left unmapped.

## Updating Coach AI

When changing Coach AI:

- update the Edge Function
- review prompt/context assembly
- verify secret handling
- test failure states
- update this document
- update the roadmap if the feature behavior changes
