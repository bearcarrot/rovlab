import type { QuickChat } from "@/features/coach/CoachChatContext";
import { getHeroes } from "@/services/heroes";
import { listFeaturedCombosForHero } from "@/services/combos";
import { registerCoachContextResolver } from "../contextRegistry";

const COMBO_INTENT = /(คอมโบ|combo|ประสานสกิล|ต่อสกิล)/i;

function normalize(value: string): string {
  return value.toLocaleLowerCase().replace(/[\s._-]+/g, "");
}

function findHero(question: string, activeChats: QuickChat[], heroes: Awaited<ReturnType<typeof getHeroes>>) {
  const q = normalize(question);
  const mentioned = heroes
    .filter((hero) => [hero.name, hero.nameTh, hero.thaiName, hero.slug].some((name) => name && q.includes(normalize(name))))
    .sort((a, b) => Math.max(b.name.length, b.nameTh.length) - Math.max(a.name.length, a.nameTh.length));
  if (mentioned.length > 0) return mentioned[0];

  // หากผู้ใช้ไม่ได้พิมพ์ชื่อฮีโร่ ให้ลองอนุมานจาก Context ปัจจุบัน (เช่น ฮีโร่ที่กำลังดู)
  const serialized = activeChats.map((chat) => JSON.stringify(chat.context ?? {})).join(" ");
  const candidates = heroes.filter((hero) =>
    [hero.name, hero.nameTh, hero.thaiName].some((name) => name && serialized.includes(name)),
  );
  return candidates.length === 1 ? candidates[0] : null;
}

async function resolveCombo(question: string, activeChats: QuickChat[]): Promise<QuickChat[] | null> {
  if (!COMBO_INTENT.test(question)) return null;

  const heroes = await getHeroes();
  const hero = findHero(question, activeChats, heroes);
  if (!hero) return null;

  // Service ใช้ cache + in-flight dedupe ร่วมกับการ์ด Combo บนหน้า Hero Detail
  const combos = await listFeaturedCombosForHero(hero.id);
  const byId = new Map(heroes.map((entry) => [entry.id, entry]));
  const rows = combos.map((combo) => ({
    name: combo.name,
    note: combo.note,
    heroes: combo.heroIds.map((id) => byId.get(id)?.nameTh ?? id),
  }));

  return [{
    id: "global-hero-combos",
    label: `Combo ของ ${hero.nameTh}`,
    prompt: `อธิบาย Combo แนะนำของ ${hero.nameTh} จากข้อมูลระบบ ระบุชื่อฮีโร่ที่เล่นร่วมกัน เหตุผล และแนวทางประสานกัน หากไม่มีรายการให้บอกว่าไม่มีข้อมูล Combo แนะนำ ห้ามแต่งข้อมูลที่ไม่มีในรายการ`,
    context: {
      source: "rovlab-featured-combos",
      hero: hero.nameTh,
      comboDataStatus: "loaded",
      comboCount: rows.length,
      combos: rows,
    },
  }];
}

registerCoachContextResolver("combo", resolveCombo);
