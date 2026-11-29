import type { QuickChat } from "@/features/coach/CoachChatContext";
import { getHeroes } from "@/services/heroes";
import { listFeaturedCombos, listFeaturedCombosForHero } from "@/services/combos";
import { registerCoachContextResolver } from "../contextRegistry";
import { t } from "@/i18n";

const COMBO_INTENT = /(คอมโบ|combo|ประสานสกิล|ต่อสกิล)/i;

function normalize(value: string): string {
  return value.toLocaleLowerCase().replace(/[\s._-]+/g, "");
}

async function resolveCombo(question: string, activeChats: QuickChat[]): Promise<QuickChat[] | null> {
  if (!COMBO_INTENT.test(question)) return null;

  const heroes = await getHeroes();
  const q = normalize(question);
  const explicitlyMentioned = heroes
    .filter((hero) => [hero.name, hero.nameTh, hero.thaiName, hero.slug].some((name) => name && q.includes(normalize(name))))
    .sort((a, b) => Math.max(b.name.length, b.nameTh.length) - Math.max(a.name.length, a.nameTh.length));

  // หากไม่ได้ระบุชื่อ ให้ใช้ฮีโร่ที่อยู่ใน Context ปัจจุบัน เช่น ทีมที่กำลังจัดใน Draft
  const serialized = explicitlyMentioned.length > 0 ? "" : activeChats.map((chat) => JSON.stringify(chat.context ?? {})).join(" ");
  const inferred = explicitlyMentioned.length > 0
    ? explicitlyMentioned.slice(0, 1)
    : heroes.filter((hero) => [hero.name, hero.nameTh, hero.thaiName].some((name) => name && serialized.includes(name)));

  if (inferred.length === 0) {
    return [{
      id: "global-combo-clarify",
      label: t("เลือกฮีโร่สำหรับดู Combo"),
      prompt: t("ผู้ใช้ถามเรื่อง Combo แต่ไม่มีชื่อฮีโร่หรือทีมที่เลือกอยู่ในบริบท ให้ถามสั้นๆ ว่าต้องการดู Combo ของฮีโร่ตัวไหนก่อน ห้ามเดาชื่อฮีโร่"),
      context: { source: "rovlab-featured-combos", requiresHero: true },
    }];
  }

  // ถ้ารู้ฮีโร่ตัวเดียว ใช้ query แบบเจาะจงเดียวกับ Hero Detail;
  // ถ้าเป็นทีม Draft ใช้ featured list ชุดเดียวกับหน้า Combo แล้วกรองในหน่วยความจำ (ไม่ยิงแยกทีละฮีโร่)
  const selectedIds = new Set(inferred.map((hero) => hero.id));
  const combos = inferred.length === 1
    ? await listFeaturedCombosForHero(inferred[0].id)
    : (await listFeaturedCombos()).filter((combo) => combo.heroIds.some((id) => selectedIds.has(id)));
  const byId = new Map(heroes.map((entry) => [entry.id, entry]));
  const rows = combos.map((combo) => ({
    name: combo.name,
    note: combo.note,
    heroes: combo.heroIds.map((id) => byId.get(id)?.nameTh ?? id),
  }));
  const heroNames = inferred.map((hero) => hero.nameTh);

  return [{
    id: "global-hero-combos",
    label: inferred.length === 1 ? t("Combo ของ {v}", { v: heroNames[0] }) : t("Combo ของฮีโร่ในทีม"),
    prompt: inferred.length === 1
      ? t("อธิบาย Combo แนะนำของ {v} จากข้อมูลระบบ ระบุชื่อฮีโร่ที่เล่นร่วมกัน เหตุผล และแนวทางประสานกัน หากไม่มีรายการให้บอกว่าไม่มีข้อมูล Combo แนะนำ ห้ามแต่งข้อมูลที่ไม่มีในรายการ", { v: heroNames[0] })
      : t("วิเคราะห์ Combo แนะนำที่เกี่ยวข้องกับฮีโร่ในทีม Draft ({heroNames}) โดยอ้างอิงเฉพาะรายการที่ให้ หากไม่มีข้อมูลให้บอกตรงๆ", { heroNames: heroNames.join(", ") }),
    context: {
      source: "rovlab-featured-combos",
      heroes: heroNames,
      comboDataStatus: "loaded",
      comboCount: rows.length,
      combos: rows,
    },
  }];
}

registerCoachContextResolver("combo", resolveCombo);
