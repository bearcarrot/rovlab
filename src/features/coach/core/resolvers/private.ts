import type { QuickChat } from "@/features/coach/CoachChatContext";
import { cached, CACHE_TTL_MS } from "@/lib/ttlCache";
import { getHeroes } from "@/services/heroes";
import { listMyDrafts, getMyDraft } from "@/services/draftSeries";
import { listMyBuilds } from "@/services/userBuilds";
import { listMyCounterPicks } from "@/services/userCounterPicks";
import { registerCoachContextResolver } from "../contextRegistry";

const PRIVATE_TTL = Math.min(CACHE_TTL_MS, 30_000);

async function resolvePrivate(question: string, _activeChats: QuickChat[], userId?: string): Promise<QuickChat[] | null> {
  if (!userId) return null;
  const q = question.toLocaleLowerCase();
  const wantsDrafts = /(draft|ดราฟต์).*(ของฉัน|ที่บันทึก|ส่วนตัว)|(ของฉัน|ที่บันทึก|ส่วนตัว).*(draft|ดราฟต์)/i.test(question);
  const wantsBuilds = /(build|บิลด์).*(ของฉัน|ที่บันทึก|ส่วนตัว)|(ของฉัน|ที่บันทึก|ส่วนตัว).*(build|บิลด์)/i.test(question);
  const wantsCounters = /(counter|เคาน์เตอร์).*(ของฉัน|ที่บันทึก|ส่วนตัว)|(ของฉัน|ที่บันทึก|ส่วนตัว).*(counter|เคาน์เตอร์)/i.test(question);

  if (wantsDrafts) {
    const summaries = await cached(`coach:private-drafts:${userId}`, PRIVATE_TTL, () => listMyDrafts());
    const matched = summaries.find((draft) => q.includes(draft.name.toLocaleLowerCase()));
    const selected = matched ?? (summaries.length === 1 || /(ล่าสุด|ล่าสุดที่บันทึก|อันล่าสุด)/i.test(question) ? summaries[0] : undefined);
    const full = selected
      ? await cached(`coach:private-draft:${userId}:${selected.id}`, PRIVATE_TTL, () => getMyDraft(selected.id))
      : null;
    return [{
      id: "global-private-drafts",
      label: "Draft ส่วนตัวของฉัน",
      prompt: "ตอบโดยใช้ Draft ส่วนตัวของบัญชีนี้เท่านั้น หากมีหลายรายการและยังไม่ชัดว่าหมายถึงรายการใด ให้ถามชื่อ Draft ก่อน ห้ามเปิดเผยหรือสมมติข้อมูลของผู้ใช้อื่น",
      context: {
        source: "user-private-drafts",
        drafts: summaries.map((draft) => ({ name: draft.name, description: draft.description, format: draft.format, visibility: draft.visibility, updatedAt: draft.updatedAt })),
        selectedDraft: full ? { name: full.name, description: full.description, format: full.format, series: full.series } : null,
      },
    }];
  }

  if (wantsBuilds) {
    const builds = await cached(`coach:private-builds:${userId}`, PRIVATE_TTL, () => listMyBuilds(userId));
    const named = builds.filter((build) => q.includes(build.hero.name.toLocaleLowerCase()) || q.includes(build.name.toLocaleLowerCase()));
    const rows = (named.length ? named : builds).slice(0, 12).map((build) => ({
      hero: build.hero.nameTh || build.hero.name,
      name: build.name,
      note: build.note,
      isPublic: build.isPublic,
      updatedAt: build.updatedAt,
      ...build.view,
    }));
    return [{
      id: "global-private-builds",
      label: "Build ส่วนตัวของฉัน",
      prompt: "วิเคราะห์เฉพาะ Build ที่บัญชีนี้บันทึกไว้ หากไม่มี Build ให้บอกตรงๆ ห้ามเปิดเผยข้อมูลของผู้ใช้อื่น",
      context: { source: "user-private-builds", buildCount: rows.length, builds: rows },
    }];
  }

  if (wantsCounters) {
    const [picks, heroes] = await Promise.all([
      cached(`coach:private-counters:${userId}`, PRIVATE_TTL, () => listMyCounterPicks()),
      getHeroes(),
    ]);
    const byId = new Map(heroes.map((hero) => [hero.id, hero.nameTh]));
    const rows = picks.map((pick) => ({
      enemy: byId.get(pick.enemyHeroId) ?? "ไม่พบฮีโร่",
      counter: byId.get(pick.counterHeroId) ?? "ไม่พบฮีโร่",
      strength: pick.strength,
      reason: pick.reason,
      updatedAt: pick.updatedAt,
    }));
    return [{
      id: "global-private-counters",
      label: "Counter ส่วนตัวของฉัน",
      prompt: "วิเคราะห์เฉพาะ Counter Pick ที่บัญชีนี้บันทึกไว้ หากไม่มีข้อมูลให้บอกตรงๆ ห้ามเปิดเผยข้อมูลของผู้ใช้อื่น",
      context: { source: "user-private-counter-picks", count: rows.length, entries: rows },
    }];
  }

  return null;
}

registerCoachContextResolver("private-user-data", resolvePrivate);
