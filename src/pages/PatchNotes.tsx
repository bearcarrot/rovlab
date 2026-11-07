import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ScrollText, Search } from "lucide-react";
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
    const code = patchByReleaseDate.get(raw.changed_at) || raw.patches?.code || "ไม่ระบุแพตช์";
    if (!groups.has(code)) groups.set(code, { code, rows: [] });
    groups.get(code)!.rows.push({ ...raw, hero: byId.get(raw.hero_id) ?? null });
  }
  return Array.from(groups.values());
}

const dateLabel = (value: string) => new Date(value + "T00:00:00").toLocaleDateString("th-TH", {
  day: "numeric", month: "short", year: "numeric",
});

export function PatchNotes() {
  const [query, setQuery] = useState("");
  const [expandedPatch, setExpandedPatch] = useState<string | null>(null);
  const [selectedHeroId, setSelectedHeroId] = useState<string | null>(null);
  const notes = useAsync(() => loadPatchNotes(), []);
  useDocumentMeta({
    title: "Patch Notes — ประวัติการอัปเดต RoV | RoV LAB",
    description: "รวมประวัติการปรับสมดุลฮีโร่ของ RoV แยกตามแพตช์ พร้อมรายละเอียด Buff, Nerf, Adjust และ Rework",
    path: "/patch-notes",
    breadcrumbs: [{ name: "หน้าแรก", path: "/" }, { name: "Patch Notes", path: "/patch-notes" }],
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
    <div className="space-y-5 pb-4">
      <div>
        <h1 className="flex items-center gap-2 font-display text-2xl font-semibold"><ScrollText className="h-6 w-6 text-accent" />Patch Notes</h1>
        <p className="mt-1 text-sm text-text-muted">ประวัติการปรับสมดุลฮีโร่ แยกตามแพตช์</p>
      </div>
      <label className="flex h-11 items-center gap-2 rounded-lg border border-border bg-bg-surface px-3">
        <Search className="h-4 w-4 text-text-faint" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหาแพตช์หรือฮีโร่..." className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
      </label>
      {notes.status === "loading" ? <Skeleton className="h-48" /> : null}
      {notes.status === "error" ? <ErrorState message={notes.message} onRetry={notes.refetch} /> : null}
      {notes.status === "success" && groups.length === 0 ? (
        <EmptyState icon={ScrollText} title="ยังไม่พบประวัติแพตช์" description="เมื่อมีการนำเข้าข้อมูลปรับสมดุล รายการจะแสดงที่นี่" />
      ) : null}
      {notes.status === "success" && groups.map((group) => {
        const counts = group.rows.reduce((acc, row) => {
          acc[row.kind] = (acc[row.kind] ?? 0) + 1;
          return acc;
        }, {} as Partial<Record<BalanceKind, number>>);
        const latestDate = group.rows[0]?.changed_at;
        return (
          <Card key={group.code} className="overflow-hidden">
            <button
              type="button"
              aria-expanded={expandedPatch === group.code}
              onClick={() => {
                setExpandedPatch((current) => current === group.code ? null : group.code);
                setSelectedHeroId(null);
              }}
              className="w-full p-4 text-left transition-colors hover:bg-bg-raised/50"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-lg font-semibold">Patch {group.code}</span>
                    <span className="text-xs text-text-faint">{group.rows.length} รายการ</span>
                  </div>
                  {latestDate && <p className="mt-0.5 text-xs text-text-faint">อัปเดต {dateLabel(latestDate)}</p>}
                </div>
                <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-accent">
                  {expandedPatch === group.code ? "ย่อ" : "ดูรายละเอียด"}
                  <ChevronDown className={`h-4 w-4 transition-transform ${expandedPatch === group.code ? "rotate-180" : ""}`} />
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                {(["buff", "nerf", "adjust", "rework"] as BalanceKind[]).filter((kind) => counts[kind]).map((kind) => (
                  <span key={kind} className={`inline-flex items-center gap-1 text-xs font-medium ${BALANCE_TEXT_CLASS[kind]}`}>
                    <BalanceIcon kind={kind} className="h-3.5 w-3.5" />{BALANCE_LABEL[kind]} {counts[kind]}
                  </span>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {group.rows.slice(0, 12).map((row) => row.hero ? (
                  <span key={row.id} title={row.hero.name} className="relative">
                    <HeroIcon icon={row.hero.icon} name={row.hero.name} className="h-9 w-9 rounded-md" />
                    <span className={`absolute -right-0.5 -top-0.5 rounded-full bg-bg-surface p-0.5 ${BALANCE_TEXT_CLASS[row.kind]}`}>
                      <BalanceIcon kind={row.kind} className="h-3 w-3" />
                    </span>
                  </span>
                ) : null)}
                {group.rows.length > 12 && <span className="flex h-9 items-center px-2 text-xs text-text-faint">+{group.rows.length - 12}</span>}
              </div>
            </button>
            {expandedPatch === group.code && (
              <CardContent className="space-y-3 border-t border-border pt-4">
                <div className="flex flex-wrap gap-2">
                  {Array.from(new Map(group.rows.filter((row) => row.hero).map((row) => [row.hero_id, row])).values()).map((row) => (
                    <button
                      key={row.hero_id}
                      type="button"
                      onClick={() => setSelectedHeroId(row.hero_id)}
                      aria-pressed={selectedHeroId === row.hero_id}
                      className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-xs transition-colors ${selectedHeroId === row.hero_id ? "border-accent bg-accent/10 text-text" : "border-border text-text-muted hover:bg-bg-raised"}`}
                    >
                      <HeroIcon icon={row.hero!.icon} name={row.hero!.name} className="h-7 w-7 rounded-md" />
                      {row.hero!.name}
                    </button>
                  ))}
                </div>
                {!selectedHeroId ? (
                  <p className="py-3 text-center text-sm text-text-faint">เลือกฮีโร่เพื่อดูรายละเอียดการปรับสมดุล</p>
                ) : group.rows.filter((row) => row.hero_id === selectedHeroId).map((row) => (
                  <article key={row.id} className="space-y-2 border-t border-border pt-3 first:border-0 first:pt-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {row.hero && <Link to={`/heroes/${row.hero.slug}`} className="font-medium hover:text-accent">{row.hero.name}</Link>}
                      <span className={`inline-flex items-center gap-1 text-xs font-medium ${BALANCE_TEXT_CLASS[row.kind]}`}><BalanceIcon kind={row.kind} className="h-3.5 w-3.5" />{BALANCE_LABEL[row.kind]}</span>
                      <span className="text-xs text-text-faint">{dateLabel(row.changed_at)}</span>
                    </div>
                    {row.reason && <p className="text-sm text-text-muted">{row.reason}</p>}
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
      {notes.status === "success" && notes.data.length >= 250 ? <p className="text-center text-xs text-text-faint">แสดง 250 รายการล่าสุด</p> : null}
    </div>
  );
}
