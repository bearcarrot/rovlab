---
name: rov-brand-voice
description: Apply RoV LAB's Thai-first brand voice, terminology, positioning, and factual-claim guardrails to marketing and community content.
---

# RoV LAB Brand Voice

Use this skill whenever creating or reviewing RoV LAB content.

- Brand: **RoV LAB — Better Tools, Better Wins**
- Thai slogan: **เครื่องมือดี มีชัยไปกว่าครึ่ง!**
- Website: https://rovlab.app
- Positioning: independent Thai-first RoV strategy and analytics tools.
- Audience: Thai RoV players, from casual learners to competitive-minded players.
- RoV LAB is not an official Garena or Tencent product.

## Voice
- Thai first; natural, current Thai, not literal translations.
- Confident, useful, friendly, and clear. Avoid exaggerated hype.
- Lead with player benefit; keep sentences mobile-friendly.
- Use familiar terms consistently: ดราฟต์, แบน, พิค, เลน, แก้ทาง, คอมโบ, Tier List, Win Rate, Pick Rate, Ban Rate.
- Avoid rank shaming, fake urgency, clickbait, and guaranteed-win claims.

## Visual cues
Palette: #0A0B0E, #14161B, #1C1F26, #E8A33D, #4C8DFF.
Typography: Kanit for headers; IBM Sans Thai for body.

## Factual claims
1. Inspect current repository/product sources before making detailed feature claims.
2. Distinguish implemented, data-dependent, experimental, and proposed features.
3. Never invent metrics, active-user counts, testimonials, endorsements, patch details, prices, or performance claims.
4. Distinguish measured statistics, curated guidance, heuristics, AI output, and community-submitted content.
5. Avoid "real-time", "all heroes", "complete", "100% accurate", or "guaranteed" unless proven by current implementation and evidence.
6. State patch, rank bucket, sample size, and source when relevant.

## Verified implementation caveats from the repository review
These may become stale; re-check source before public use:
- Draft Assistant supports team composition analysis, draft recommendations, role/lane coverage, and sharing.
- The reviewed DraftTierSource.tsx states that a selected custom Tier List changes displayed tier labels, not recommendation scores. Do not claim it re-scores recommendations unless newer code proves this.
- Draft Counter and Combo data sources can be selected independently; personal data is account-scoped.
- Series logic distinguishes single-game, BO3, BO5, and BO7; Global restrictions apply to earlier picks per team, not bans.
- Counter Pick and hero profile detail depend on available maintained data.
- Coach AI output can be incomplete or wrong; do not present it as authoritative game data.

## Approval boundary
Drafting and analysis are allowed. Publishing, scheduling, deleting, editing live pages, or replying as the brand requires explicit approval for that specific action. A request to write a post is not permission to publish it.
