import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Hammer, Plus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { ReadOnlyBuild } from "@/features/build/buildView";
import { BuildCard } from "@/features/build/BuildCard";
import { toViewBuild } from "@/features/build/toViewBuild";
import { buildSourceLabel, IN_GAME_TOP_SERVER_NOTE } from "@/features/build/provenance";
import { useAsync } from "@/hooks/useAsync";
import { listCommunityBuilds } from "@/services/userBuilds";
import { Chip } from "./HeroFilters";
import type { HeroBuildsState } from "./useHeroBuilds";
import { locale } from "@/i18n";
import { t as tr } from "@/i18n";

const dateTh = (iso?: string) => (iso ? new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short", year: "2-digit" }) : "");

type BuildTab = "recommended" | "community";
const BUILD_TABS: [BuildTab, string][] = [
  ["recommended", "Build แนะนำ"],
  ["community", "Community"],
];

type BuildHero = { id: string; slug: string; nameTh: string };

// Community Build ของฮีโร่ตัวนี้ — การ์ดเดียวกับหน้า Item Build (แท็บ Community)
function HeroCommunityBuilds({ hero }: { hero: BuildHero }) {
  const q = useAsync(() => listCommunityBuilds(hero.id), [hero.id]);
  return (
    <div className="space-y-3">
      {/* หัวข้อ + ปุ่มสร้างบิลด์ แบบเดียวกับแท็บ Community ในหน้า Item Build */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-base font-semibold">Community Build: {hero.nameTh}</h2>
        <Link
          to={`/build/edit/new?hero=${hero.slug}`}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 text-center text-sm font-medium text-accent-fg hover:brightness-110 sm:w-auto"
        >
          <Plus className="h-4 w-4" />{tr("สร้างบิลด์ {nameTh}", { nameTh: hero.nameTh })}
        </Link>
      </div>
      {q.status === "loading" && <Skeleton className="h-32" />}
      {q.status === "error" && <ErrorState message={q.message} onRetry={q.refetch} />}
      {q.status === "success" && q.data.length === 0 && (
        <EmptyState icon={Hammer} title={tr("ยังไม่มี Community Build")} description={tr("สร้างบิลด์ของคุณแล้วเผยแพร่เป็นคนแรกของฮีโร่ตัวนี้")} />
      )}
      {q.status === "success" && q.data.length > 0 && (
        <div className="space-y-3">{q.data.map((b) => <BuildCard key={b.id} b={b} showHero={false} />)}</div>
      )}
    </div>
  );
}

// บิลด์ของฮีโร่บนหน้า Hero Detail — chip สลับระหว่าง Build แนะนำ (ตาราง item_builds*) และ Community Build (ไม่ปนกัน)
export function HeroBuilds({ hero, state }: { hero: BuildHero; state: HeroBuildsState }) {
  const { q, data, selected, index, setIndex } = state;
  const [tab, setTab] = useState<BuildTab>("recommended");
  const view = useMemo(() => (data && selected ? toViewBuild(selected, data.items, true) : null), [data, selected]);


  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Hammer className="h-4 w-4 text-accent" />
          <CardTitle>{tr("บิลด์ {nameTh}", { nameTh: hero.nameTh })}</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label={tr("หมวดบิลด์")}>
          {BUILD_TABS.map(([t, label]) => (
            <Chip key={t} active={tab === t} onClick={() => setTab(t)} label={tr(label)} />
          ))}
        </div>

        {tab === "community" && <HeroCommunityBuilds hero={hero} />}

        {tab === "recommended" && (
          <>
            {q.status === "loading" && <Skeleton className="h-48" />}
            {q.status === "error" && <ErrorState message={q.message} onRetry={q.refetch} />}

            {q.status === "success" && data && data.builds.length === 0 && (
              <p className="text-sm text-text-faint">
                {tr("ยังไม่มีบิลด์แนะนำของฮีโร่นี้ในระบบ ·")}{" "}
                <button type="button" onClick={() => setTab("community")} className="text-accent hover:underline">{tr("ดู Community Build")}</button>
              </p>
            )}

            {q.status === "success" && data && selected && view && (
              <>
                {data.builds.length > 1 && (
                  <div className="flex flex-wrap gap-2" role="tablist" aria-label={tr("เลือกบิลด์")}>
                    {data.builds.map((b, i) => (
                      <Chip key={b.id ?? i} active={i === index} onClick={() => setIndex(i)} label={tr("บิลด์ {v} · Patch {patch}", { v: i + 1, patch: b.patch })} />
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-text-muted">
                  <span className="rounded-full border border-accent/40 px-2 py-0.5 text-accent">
                    {buildSourceLabel(selected)}
                  </span>
                  <span className="rounded-full border border-border px-2 py-0.5">Patch {selected.patch}</span>
                  {selected.createdAt && <span>{tr("บันทึกเมื่อ {dateTh}", { dateTh: dateTh(selected.createdAt) })}</span>}
                </div>

                <p className="text-xs text-text-faint">{tr(IN_GAME_TOP_SERVER_NOTE)}</p>

                {/* ห้ามเรียกบิลด์ที่เก่ากว่าแพตช์ปัจจุบันว่าเมต้าล่าสุด */}
                {data.latestPatch && selected.patch !== data.latestPatch && (
                  <p className="flex items-start gap-1.5 rounded-lg border border-accent/30 bg-accent/5 px-3 py-2 text-xs text-accent">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{tr("บิลด์นี้มาจาก Patch {patch} (ล่าสุด", { patch: selected.patch })}{" "}{data.latestPatch}{tr(") อาจไม่ตรงเมต้าปัจจุบัน")}</span>
                  </p>
                )}

                <ReadOnlyBuild build={view} />
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
