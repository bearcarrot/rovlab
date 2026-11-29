import type { QuickChat } from "@/features/coach/CoachChatContext";
import { getHeroes } from "@/services/heroes";
import { getBuildsForHero, getItems, getArcana } from "@/services/items";
import { registerCoachContextResolver } from "../contextRegistry";
import { t } from "@/i18n";

const BUILD_INTENT = /(บิลด์|build|ออกของ|ไอเทมของ|ไอเท็มของ|รูนของ|พลังแฝงของ)/i;

function normalize(value: string) {
  return value.toLocaleLowerCase().replace(/[\s._-]+/g, "");
}

async function resolveBuild(question: string, _activeChats: QuickChat[]): Promise<QuickChat[] | null> {
  if (!BUILD_INTENT.test(question)) return null;
  const heroes = await getHeroes();
  const q = normalize(question);
  const hero = heroes
    .filter((entry) => [entry.name, entry.nameTh, entry.thaiName, entry.slug].some((name) => name && q.includes(normalize(name))))
    .sort((a, b) => Math.max(b.name.length, b.nameTh.length) - Math.max(a.name.length, a.nameTh.length))[0];
  if (!hero) return null;

  // ใช้ service/cache เดียวกับ Hero Detail และ Item Build; โหลดเฉพาะฮีโร่ที่ถาม
  const [builds, items, arcana] = await Promise.all([
    getBuildsForHero(hero),
    getItems(),
    getArcana(),
  ]);
  const itemBySlug = new Map(items.map((item) => [item.slug, item]));
  const runeByName = new Map(arcana.map((rune) => [rune.name.toLocaleLowerCase(), rune]));
  const rows = builds.slice(0, 5).map((build) => ({
    patch: build.patch,
    source: build.source,
    items: build.items.map((entry) => ({
      name: itemBySlug.get(entry.itemSlug)?.nameTh ?? entry.itemSlug,
      stats: itemBySlug.get(entry.itemSlug)?.stats ?? [],
      passive: itemBySlug.get(entry.itemSlug)?.passive ?? "",
      phase: entry.phase,
      reason: entry.reason,
    })),
    arcana: build.arcana.map((entry) => ({
      name: entry.name,
      description: entry.description ?? runeByName.get(entry.name.replace(/\s*[x×]\s*\d+\s*$/i, "").trim().toLocaleLowerCase())?.description ?? "",
      quantity: entry.quantity ?? null,
      reason: entry.reason,
    })),
    spell: build.spell ?? null,
    enchantments: build.enchantments ?? [],
  }));

  return [{
    id: "global-hero-build",
    label: t("Build ของ {nameTh}", { nameTh: hero.nameTh }),
    prompt: t("อธิบายบิลด์ของ {nameTh} จากข้อมูล RoV LAB ที่ให้ ระบุไอเทม รูน สกิลชาเลนเจอร์ พลังแฝง และเหตุผล หากไม่มีบิลด์ที่บันทึกไว้ให้บอกตรงๆ ห้ามสร้างรายการไอเทมขึ้นเอง", { nameTh: hero.nameTh }),
    context: { source: "rovlab-hero-builds", hero: hero.nameTh, buildCount: rows.length, builds: rows },
  }];
}

registerCoachContextResolver("build", resolveBuild);
