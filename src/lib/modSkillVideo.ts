// Hero Detail hides community "Mod Skill / สกิลมอด" YouTube videos (#539).
//
// The same rule lives in supabase/functions/hero-videos/filter.ts (isModSkillTitle) so new fetches never store them.
// This copy runs on the client over whatever the API/edge cache returns, so rows cached before the Edge Function was
// redeployed (hero_video_cache TTL 48h + Cloudflare edge cache 12h) stop showing immediately too.
// tests/videos/modSkill.test.ts checks that both copies behave the same.
//
// Title only: search.list carries no category/tag, and a bare "มอด" must never match ("ความอดทน" contains it once
// spaces are removed). Needs mod + skill together, English or Thai.

const SEP = String.raw`[\s._\-·•]*`;
const MOD_SKILL_LATIN = new RegExp(String.raw`(?<![a-z0-9])mod${SEP}skills?(?![a-z0-9])`, "i");
const MOD_SKILL_THAI = /สกิลม็?อด|ม็?อดสกิล/;

const compactThai = (s: string) => s.normalize("NFKC").replace(/[\s\u200b-\u200d\u2060\ufeff._\-·•|/\\]+/g, "");

export function isModSkillVideoTitle(title: string): boolean {
  return MOD_SKILL_LATIN.test(title.normalize("NFKC").toLowerCase()) || MOD_SKILL_THAI.test(compactThai(title));
}
