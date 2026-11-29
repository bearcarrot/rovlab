import type { QuickChat } from "@/features/coach/CoachChatContext";
import { getHeroes } from "@/services/heroes";
import { getDraftRelations } from "@/services/draft";
import { registerCoachContextResolver } from "../contextRegistry";
import { t } from "@/i18n";

const DRAFT_INTENT = /(ดราฟต์|draft|จัดทีม|คอมโพสิชัน|ทีมเรา|ทีมศัตรู|synergy|counter pick|counter|แพ้ทาง|ชนะทาง|matchup|ดวล)/i;

function normalize(value: string) {
  return value.toLocaleLowerCase().replace(/[\s._-]+/g, "");
}

async function resolveDraft(question: string, _activeChats: QuickChat[]): Promise<QuickChat[] | null> {
  if (!DRAFT_INTENT.test(question)) return null;
  const [heroes, relations] = await Promise.all([getHeroes(), getDraftRelations()]);
  const q = normalize(question);
  const mentioned = heroes.filter((hero) =>
    [hero.name, hero.nameTh, hero.thaiName, hero.slug].some((name) => name && q.includes(normalize(name))),
  );
  if (mentioned.length === 0) return null;

  const ids = new Set(mentioned.map((hero) => hero.id));
  const byId = new Map(heroes.map((hero) => [hero.id, hero.nameTh]));
  const counters = relations.counters
    .filter((row) => ids.has(row.victimId) || ids.has(row.counterId))
    .slice(0, 40)
    .map((row) => ({
      hero: byId.get(row.victimId) ?? row.victimId,
      counter: byId.get(row.counterId) ?? row.counterId,
      strength: row.strength,
      reason: row.reason,
      laneTip: row.laneTip,
    }));
  const synergies = relations.synergies
    .filter((row) => ids.has(row.heroId) || ids.has(row.partnerId))
    .slice(0, 40)
    .map((row) => ({
      hero: byId.get(row.heroId) ?? row.heroId,
      partner: byId.get(row.partnerId) ?? row.partnerId,
      reason: row.reason,
    }));

  return [{
    id: "global-draft-relations",
    label: t("ข้อมูล Draft และความสัมพันธ์ฮีโร่"),
    prompt: t("วิเคราะห์ความสัมพันธ์ของฮีโร่ที่ถามในบริบท Draft โดยใช้ข้อมูล Counter และ Synergy ที่ให้เท่านั้น แยกข้อมูลจริงออกจากข้อเสนอแนะ และอย่าแต่งความสัมพันธ์ที่ไม่มีในข้อมูล"),
    context: {
      source: "rovlab-draft-relations",
      heroes: mentioned.map((hero) => hero.nameTh),
      counters,
      synergies,
    },
  }];
}

registerCoachContextResolver("draft", resolveDraft);
