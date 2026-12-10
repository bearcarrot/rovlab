export type PatchRecord = { code: string; released_at: string | null };
export type PatchBalanceRecord = {
  hero_id: string;
  kind: string;
  tag: string | null;
  reason: string | null;
  skill_changes: unknown;
  changed_at: string;
  patches: { code: string } | null;
};
export type PatchHeroRecord = { id: string; name?: string | null; name_th?: string | null };

export function isPatchNotesQuestion(question: string): boolean {
  return /patch\\s*notes|patch|hotfix|แพตช์|แพทช์|แพต\\b|แพท\\b|บัฟ|เนิฟ|ปรับสมดุล|รีเวิร์ก/i.test(question);
}

function cleanText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text.slice(0, maxLength) : null;
}

function cleanSkillChanges(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 5).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const slot = cleanText(row.slot, 50);
    const content = cleanText(row.content, 320);
    if (!slot && !content) return [];
    return [{
      slot,
      name: cleanText(row.name, 100),
      content,
    }];
  });
}

/** Build a compact, source-grounded snapshot for the newest patch in the database. */
export function buildLatestPatchNotesContext(
  patches: PatchRecord[],
  changes: PatchBalanceRecord[],
  heroes: PatchHeroRecord[],
): Record<string, unknown> {
  const latest = [...patches]
    .filter((patch) => typeof patch.code === "string" && patch.code.trim())
    .sort((a, b) => String(b.released_at ?? "").localeCompare(String(a.released_at ?? "")))[0];

  if (!latest) {
    return {
      source: "RoV LAB database",
      status: "unavailable",
      message: "ไม่พบข้อมูลแพตช์ในฐานข้อมูล RoV LAB",
    };
  }

  const patchByReleaseDate = new Map(
    patches
      .filter((patch) => patch.released_at)
      .map((patch) => [String(patch.released_at).slice(0, 10), patch.code]),
  );
  const heroById = new Map(heroes.map((hero) => [hero.id, hero]));
  const latestChanges = changes.filter((change) => {
    const changedDate = String(change.changed_at ?? "").slice(0, 10);
    const code = patchByReleaseDate.get(changedDate) ?? change.patches?.code;
    return code === latest.code;
  });
  const visible = latestChanges.slice(0, 40).map((change) => {
    const hero = heroById.get(change.hero_id);
    return {
      hero: hero?.name_th || hero?.name || "ไม่ทราบชื่อฮีโร่",
      kind: change.kind,
      tag: cleanText(change.tag, 120),
      reason: cleanText(change.reason, 320),
      changedAt: change.changed_at,
      skillChanges: cleanSkillChanges(change.skill_changes),
    };
  });

  return {
    source: "RoV LAB database · hero_balance_changes",
    status: visible.length ? "available" : "no-data",
    latestPatch: latest.code,
    releasedAt: latest.released_at,
    totalChanges: latestChanges.length,
    changes: visible,
    omittedChanges: Math.max(0, latestChanges.length - visible.length),
    message: visible.length ? undefined : "ยังไม่มีรายการปรับสมดุลที่เชื่อมกับแพตช์ล่าสุดในฐานข้อมูล",
  };
}

export function unavailablePatchNotesContext(): Record<string, unknown> {
  return {
    source: "RoV LAB database",
    status: "unavailable",
    message: "ไม่สามารถโหลดข้อมูล Patch Notes จากฐานข้อมูลได้ในขณะนี้ ห้ามคาดเดารายละเอียดแพตช์",
  };
}
