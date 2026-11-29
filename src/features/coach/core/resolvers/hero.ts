import type { QuickChat } from "@/features/coach/CoachChatContext";
import { getHeroes, getHeroBySlug } from "@/services/heroes";
import { registerCoachContextResolver } from "../contextRegistry";
import { t } from "@/i18n";

const HERO_INTENT = /(สถิติ|win\s?rate|pick\s?rate|ban\s?rate|winrate|pickrate|banrate|แพ้ทาง|ชนะทาง|เคาน์เตอร์|counter|matchup|ดวล|สกิล|จุดแข็ง|จุดอ่อน|เล่นยังไง|tier|แรงก์)/i;

function normalize(value: string) {
  return value.toLocaleLowerCase().replace(/[\s._-]+/g, "");
}

async function resolveHero(question: string, activeChats: QuickChat[]): Promise<QuickChat[] | null> {
  if (!HERO_INTENT.test(question)) return null;
  const heroes = await getHeroes();
  const q = normalize(question);
  const mentioned = heroes
    .filter((hero) => [hero.name, hero.nameTh, hero.thaiName, hero.slug].some((name) => name && q.includes(normalize(name))))
    .sort((a, b) => Math.max(b.name.length, b.nameTh.length) - Math.max(a.name.length, a.nameTh.length))
    .slice(0, /(matchup|ดวล|เทียบ|สู้กับ)/i.test(question) ? 2 : 1);

  if (mentioned.length === 0) return null;
  if (/สถิติ|win\s?rate|pick\s?rate|ban\s?rate|winrate|pickrate|banrate|tier|แรงก์/i.test(question)) {
    const rows = mentioned.map((hero) => ({
      hero: hero.nameTh,
      role: hero.role,
      lane: hero.lane,
      winRate: hero.stat.hasStats ? hero.stat.winRate : null,
      pickRate: hero.stat.hasStats ? hero.stat.pickRate : null,
      banRate: hero.stat.hasStats ? hero.stat.banRate : null,
      tier: hero.stat.hasStats ? hero.stat.tier : null,
      patch: hero.stat.patch,
      rank: hero.stat.rankTier,
      hasStats: hero.stat.hasStats,
    }));
    return [{
      id: "global-hero-stats",
      label: t("สถิติฮีโร่"),
      prompt: t("วิเคราะห์สถิติของ {heroes} จากข้อมูลจริงที่ให้ โดยระบุ Patch และแรงก์ ห้ามแต่งตัวเลข", { heroes: rows.map((row) => row.hero).join(t(" และ ")) }),
      context: { source: "rovlab-hero-stats", heroes: rows },
    }];
  }

  const details = await Promise.all(mentioned.map((hero) => getHeroBySlug(hero.slug)));
  const rows = details.filter((hero): hero is NonNullable<typeof hero> => !!hero).map((hero) => ({
    hero: hero.nameTh,
    role: hero.role,
    lane: hero.lane,
    difficulty: hero.difficulty,
    stats: hero.stat.hasStats ? {
      winRate: hero.stat.winRate, pickRate: hero.stat.pickRate, banRate: hero.stat.banRate,
      tier: hero.stat.tier, patch: hero.stat.patch, rank: hero.stat.rankTier,
    } : null,
    description: hero.description,
    strengths: hero.strengths,
    weaknesses: hero.weaknesses,
    abilities: hero.abilities.map((ability) => ({ slot: ability.slot, name: ability.name, description: ability.description })),
    counteredBy: hero.counteredBy,
    countersAgainst: hero.countersAgainst,
    synergies: hero.synergies,
  }));
  if (rows.length === 0) return null;
  return [{
    id: "global-hero-detail",
    label: t("ข้อมูลฮีโร่"),
    prompt: t("ตอบคำถามเกี่ยวกับ {heroes} โดยอ้างอิงข้อมูลฮีโร่ที่ให้เท่านั้น หากข้อมูลไม่ครอบคลุมให้บอกตรงๆ", { heroes: rows.map((row) => row.hero).join(t(" และ ")) }),
    context: { source: "rovlab-hero-detail", heroes: rows },
  }];
}

registerCoachContextResolver("hero", resolveHero);
