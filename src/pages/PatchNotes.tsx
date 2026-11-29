import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ScrollText } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import { useAsync } from "@/hooks/useAsync";
import { useDocumentMeta } from "@/hooks/useDocumentMeta";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { getHeroes } from "@/services/heroes";
import { Card, CardContent } from "@/components/ui/card";
import { HeroIcon } from "@/components/HeroIcon";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { BalanceIcon, BALANCE_TEXT_CLASS } from "@/features/balance/BalanceIcon";
import { BALANCE_LABEL, type BalanceKind } from "@/services/balance";
import { locale, t } from "@/i18n";

type Row = {
  id: string;
  hero_id: string;
  kind: BalanceKind;
  tag: string | null;
  reason: string | null;
  skill_changes: { slot: string; name?: string; content: string }[] | null;
  changed_at: string;
  patches: { code: string } | null;
};

type PatchGroup = { code: string; rows: (Row & { hero: Awaited<ReturnType<typeof getHeroes>>[number] | null })[] };

async function loadPatchNotes(): Promise<PatchGroup[]> {
  if (!isSupabaseConfigured) return [];
  const [{ data, error }, { data: patches, error: patchesError }, heroes] = await Promise.all([
    supabase.from("hero_balance_changes")
      .select("id, hero_id, kind, tag, reason, skill_changes, changed_at, patches(code)")
      .order("changed_at", { ascending: false })
      .limit(250),
    supabase.from("patches").select("code, released_at").order("released_at", { ascending: false }),
    getHeroes(),
  ]);
  if (error) throw new Error(error.message);
  if (patchesError) throw new Error(patchesError.message);
  const patchByReleaseDate = new Map((patches ?? []).filter((patch) => patch.released_at).map((patch) => [patch.released_at, patch.code]));
  const byId = new Map(heroes.map((hero) => [hero.id, hero]));
  const groups = new Map<string, PatchGroup>();
  for (const raw of (data ?? []) as unknown as Row[]) {
    // Imported balance rows can be linked to the currently selected patch even when their
    // change date belongs to an earlier patch. Prefer an exact release-date match.
    const code = patchByReleaseDate.get(raw.changed_at) || raw.patches?.code || t("ไม่ระบุแพตช์");
    if (!groups.has(code)) groups.set(code, { code, rows: [] });
    groups.get(code)!.rows.push({ ...raw, hero: byId.get(raw.hero_id) ?? null });
  }
  return Array.from(groups.values());
}

const dateLabel = (value: string) => new Date(value + "T00:00:00").toLocaleDateString(locale, {
  day: "numeric", month: "short", year: "numeric",
});

export function PatchNotes() {
  const [query, setQuery] = useState("");
  const [expandedPatch, setExpandedPatch] = useState<string | null>(null);
  const [selectedHeroId, setSelectedHeroId] = useState<string | null>(null);
  const notes = useAsync(() => loadPatchNotes(), []);
  useDocumentMeta({
    title: t("Patch Notes — ประวัติการอัปเดต RoV | RoV LAB"),
    description: t("รวมประวัติการปรับสมดุลฮีโร่ของ RoV แยกตามแพตช์ พร้อมรายละเอียด Buff, Nerf, Adjust และ Rework"),
    path: "/patch-notes",
    breadcrumbs: [{ name: t("หน้าแรก"), path: "/" }, { name: "Patch Notes", path: "/patch-notes" }],
  });

  const groups = useMemo(() => {
    if (notes.status !== "success") return [];
    const q = query.trim().toLowerCase();
    if (!q) return notes.data;
    return notes.data.map((group) => ({
      ...group,
      rows: group.rows.filter(({ hero, kind, reason, tag }) =>
        [group.code, hero?.name, hero?.nameTh, kind, reason, tag].some((v) => String(v ?? "").toLowerCase().includes(q))
      ),
    })).filter((group) => group.rows.length > 0);
  }, [notes, query]);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 pb-4">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-semibold">Patch Notes</h1>
        <p className="mt-1 text-sm text-text-muted">{t("ประวัติการปรับสมดุลฮีโร่ แยกตามแพตช์")}</p>
      </header>
      <div className="rounded-2xl border border-border bg-bg-surface p-3 sm:p-4">
      <SearchField
        value={query}
        onChange={setQuery}
        placeholder={t("ค้นหาแพตช์หรือฮีโร่...")}
        ariaLabel={t("ค้นหาแพตช์หรือฮีโร่")}
        className="w-full"
      />
      </div>
      {notes.status === "loading" ? <Skeleton className="h-48" /> : null}
      {notes.status === "error" ? <ErrorState message={notes.message} onRetry={notes.refetch} /> : null}
      {notes.status === "success" && groups.length === 0 ? (
        <EmptyState icon={ScrollText} title={t("ยังไม่พบประวัติแพตช์")} description={t("เมื่อมีการนำเข้าข้อมูลปรับสมดุล รายการจะแสดงที่นี่")} />
      ) : null}
      {notes.status === "success" && groups.map((group) => {
        const counts = group.rows.reduce((acc, row) => {
          acc[row.kind] = (acc[row.kind] ?? 0) + 1;
          return acc;
        }, {} as Partial<Record<BalanceKind, number>>);
        const latestDate = group.rows[0]?.changed_at;
        const heroRows = Array.from(new Map(group.rows.filter((row) => row.hero).map((row) => [row.hero_id, row])).values());
        return (
          <Card key={group.code} className="overflow-hidden rounded-2xl border-border bg-bg-surface transition-colors hover:border-accent/30">
            <div className="p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-lg font-semibold">Patch {group.code}</span>
                    <span className="text-xs text-text-faint">{t("{length} รายการ", { length: group.rows.length })}</span>
                  </div>
                  {latestDate && <p className="mt-0.5 text-xs text-text-faint">{t("อัปเดต")}{" "}{dateLabel(latestDate)}</p>}
                </div>
                <button
                  type="button"
                  aria-expanded={expandedPatch === group.code}
                  onClick={() => {
                    if (expandedPatch === group.code) {
                      setExpandedPatch(null);
                      setSelectedHeroId(null);
                    } else {
                      setExpandedPatch(group.code);
                      setSelectedHeroId(heroRows[0]?.hero_id ?? null);
                    }
                  }}
                  className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-accent hover:bg-bg-raised"
                >
                  {expandedPatch === group.code ? t("ย่อ") : t("ดูรายละเอียด")}
                  <ChevronDown className={`h-4 w-4 transition-transform ${expandedPatch === group.code ? "rotate-180" : ""}`} />
                </button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                {(["buff", "nerf", "adjust", "rework"] as BalanceKind[]).filter((kind) => counts[kind]).map((kind) => (
                  <span key={kind} className={`inline-flex items-center gap-1 text-xs font-medium ${BALANCE_TEXT_CLASS[kind]}`}>
                    <BalanceIcon kind={kind} className="h-3.5 w-3.5" />{t(BALANCE_LABEL[kind])} {counts[kind]}
                  </span>
                ))}
              </div>
              <div className="-mx-1 mt-3 flex flex-nowrap gap-2 overflow-x-auto overscroll-x-contain px-1 pb-2">
                {heroRows.map((row) => (
                  <button
                    key={row.hero_id}
                    type="button"
                    title={row.hero!.name}
                    aria-label={t("ดูการปรับสมดุล {name}", { name: row.hero!.name })}
                    aria-pressed={expandedPatch === group.code && selectedHeroId === row.hero_id}
                    onClick={() => {
                      setExpandedPatch(group.code);
                      setSelectedHeroId(row.hero_id);
                    }}
                    className={`relative h-10 w-10 shrink-0 rounded-md transition-all hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${expandedPatch === group.code && selectedHeroId === row.hero_id ? "ring-2 ring-accent ring-offset-2 ring-offset-bg-surface" : ""}`}
                  >
                    <HeroIcon icon={row.hero!.icon} name={row.hero!.name} className="h-10 w-10 rounded-md" />
                    <span className={`absolute -bottom-0.5 -right-0.5 rounded-full bg-bg-surface p-0.5 ${BALANCE_TEXT_CLASS[row.kind]}`}>
                      <BalanceIcon kind={row.kind} className="h-3 w-3" />
                    </span>
                  </button>
                ))}
                
              </div>
              <p className="mt-2 text-xs text-text-faint">{t("เลือกไอคอนฮีโร่เพื่อดูรายละเอียดของฮีโร่ตัวนั้น")}</p>
            </div>
            {expandedPatch === group.code && selectedHeroId && (
              <CardContent className="space-y-3 border-t border-border pt-4">
                {group.rows.filter((row) => row.hero_id === selectedHeroId).map((row) => (
                  <article key={row.id} className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {row.hero && <Link to={`/heroes/${row.hero.slug}`} className="font-medium hover:text-accent">{row.hero.name}</Link>}
                      <span className={`inline-flex items-center gap-1 text-xs font-medium ${BALANCE_TEXT_CLASS[row.kind]}`}><BalanceIcon kind={row.kind} className="h-3.5 w-3.5" />{t(BALANCE_LABEL[row.kind])}</span>
                      <span className="text-xs text-text-faint">{dateLabel(row.changed_at)}</span>
                    </div>
                    {row.reason && <p lang="th" className="text-sm text-text-muted">{row.reason}</p>}
                    {(row.skill_changes ?? []).map((skill, index) => (
                      <div key={index} className="rounded-lg bg-bg-raised p-2 text-sm">
                        <p className={`text-xs font-medium ${BALANCE_TEXT_CLASS[row.kind]}`}>{skill.slot}{skill.name ? ` · ${skill.name}` : ""}</p>
                        <p className="break-words">{skill.content}</p>
                      </div>
                    ))}
                  </article>
                ))}
              </CardContent>
            )}
          </Card>
        );
      })}
      {notes.status === "success" && notes.data.length >= 250 ? <p className="text-center text-xs text-text-faint">{t("แสดง 250 รายการล่าสุด")}</p> : null}
    </div>
  );
}
