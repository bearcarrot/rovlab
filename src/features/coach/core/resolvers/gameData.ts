import type { QuickChat } from "@/features/coach/CoachChatContext";
import { getCatalogItems, getCatalogRunes, getCatalogSpells, getCatalogEnchantments } from "@/services/gameCatalog";
import { registerCoachContextResolver } from "../contextRegistry";
import { t } from "@/i18n";

const CATALOG_INTENT = /(ไอเทม|ไอเท็ม|item|รูน|arcana|สกิลชาเลนเจอร์|spell|พลังแฝง|enchant|enchantment)/i;

async function resolveGameData(question: string, _activeChats: QuickChat[]): Promise<QuickChat[] | null> {
  if (!CATALOG_INTENT.test(question)) return null;
  const q = question.toLocaleLowerCase().replace(/(ช่วย|แนะนำ|อธิบาย|หน่อย|ให้หน่อย|อะไรบ้าง|มีอะไร|ตัวไหน|ควรใช้|ควรออก|ไอเทม|ไอเท็ม|รูน|arcana|สกิลชาเลนเจอร์|spell|พลังแฝง|enchantments?|คืออะไร|ในเกม|ของ)/gi, " ").trim();
  let category = "";
  let rows: unknown[] = [];

  // โหลดเฉพาะหมวดที่ถาม และใช้ service/cache เดียวกับหน้า Game Data / Item Build
  if (/รูน|arcana/i.test(q)) {
    category = "runes";
    const data = await getCatalogRunes();
    rows = q ? data.filter((item) => [item.name, item.description].some((v) => v.toLocaleLowerCase().includes(q))).slice(0, 12) : data.slice(0, 12);
  } else if (/สกิลชาเลนเจอร์|spell/i.test(q)) {
    category = "spells";
    const data = await getCatalogSpells();
    rows = q ? data.filter((item) => [item.name, item.nameTh, item.description].some((v) => v.toLocaleLowerCase().includes(q))).slice(0, 12) : data.slice(0, 12);
  } else if (/พลังแฝง|enchant/i.test(q)) {
    category = "enchantments";
    const data = await getCatalogEnchantments();
    rows = q ? data.list.filter((item) => [item.name, item.nameTh, item.description].some((v) => v.toLocaleLowerCase().includes(q))).slice(0, 12) : data.list.slice(0, 12);
  } else {
    category = "items";
    const data = await getCatalogItems();
    rows = q ? data.filter((item) => [item.name, item.nameTh, item.passive, ...item.stats].some((v) => v.toLocaleLowerCase().includes(q))).slice(0, 12) : data.slice(0, 12);
  }

  return [{
    id: "global-game-data",
    label: t("คลังข้อมูลเกม"),
    prompt: t("ตอบคำถามเกี่ยวกับ {category} โดยใช้ข้อมูลที่โหลดจากคลังข้อมูล RoV LAB เท่านั้น หากไม่พบรายการที่ตรงกับคำถามให้บอกว่าไม่พบข้อมูล ห้ามเดาข้อมูล", { category }),
    context: { source: "rovlab-game-catalog", category, resultCount: rows.length, entries: rows },
  }];
}

registerCoachContextResolver("game-data", resolveGameData);
