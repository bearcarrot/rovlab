import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { GitCompareArrows } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import { getHeroBySlug, getHeroes } from "@/services/heroes";
import { useAsync } from "@/hooks/useAsync";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { HeroIcon } from "@/components/HeroIcon";
import { useCoachQuickChats } from "@/features/coach/CoachChatContext";
import { buildCoachAbilities } from "@/features/heroes/coachSkills";
import { CounterList } from "@/features/heroes/CounterList";
import { StarLegend } from "@/features/heroes/MatchupStars";
import { HeroFilterBar, useHeroFilters } from "@/features/heroes/HeroFilterBar";
import { HeroBalanceBadge } from "@/features/balance/HeroBalanceBadge";
import { Chip } from "@/features/heroes/HeroFilters";
import { MyCounterPicks } from "@/features/counter/MyCounterPicks";
import { heroMatchesQuery } from "@/lib/heroSearch";
import { cn } from "@/lib/utils";

export function CounterPick() {
  const heroes = useAsync(() => getHeroes(), []);
  const [query, setQuery] = useState("");
  // เก็บฮีโร่ที่เลือกใน URL (?hero=slug) เหมือนหน้า Item Build: รีเฟรชแล้วไม่รีเซ็ต และแชร์ลิงก์ได้
  const [params, setParams] = useSearchParams();
  const selected = params.get("hero");
  // ?tab=mine = Counter ของฉัน (ข้อมูลส่วนตัว); ไม่ระบุ = Counter แนะนำ ทำงานเหมือนเดิมทุกอย่าง
  const tab: "recommended" | "mine" = params.get("tab") === "mine" ? "mine" : "recommended";
  const setTab = (t: "recommended" | "mine") =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (t === "mine") n.set("tab", "mine");
        else n.delete("tab");
        return n;
      },
      { replace: true }
    );
  const setSelected = (slug: string) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        n.set("hero", slug);
        return n;
      },
      { replace: true }
    );
  const [editing, setEditing] = useState(false);
  const filters = useHeroFilters();
  const resultRef = useRef<HTMLDivElement>(null);

  // ผลลัพธ์อยู่ใต้ตารางฮีโร่ทั้งหมด: เลื่อนไปหาเมื่อเลือกฮีโร่ ไม่งั้นบนมือถือจะดูเหมือนกดแล้วไม่มีอะไรเกิดขึ้น
  useEffect(() => {
    if (!selected) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    resultRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [selected]);

  // ข้อมูลฮีโร่ที่ชนะทางจริงจาก Supabase (hero_counters) ผ่าน getHeroBySlug — ไม่ใช้ mock แล้ว
  const detailQ = useAsync(() => (selected ? getHeroBySlug(selected) : Promise.resolve(null)), [selected]);

  const filtered = useMemo(() => {
    if (heroes.status !== "success") return [];
    return heroes.data.filter((h) => filters.match(h) && heroMatchesQuery(h, query));
  }, [heroes, query, filters.match]);

  // slug → icon URL จากรายชื่อฮีโร่ที่โหลดแล้ว ใช้เป็น fallback แสดงไอคอนในรายการฮีโร่ที่ชนะทาง
  const iconBySlug = useMemo<Record<string, string>>(() => {
    if (heroes.status !== "success") return {};
    return Object.fromEntries(heroes.data.map((h) => [h.slug, h.icon]));
  }, [heroes]);

  const selectedHero = selected ? heroes.status === "success" ? heroes.data.find((h) => h.slug === selected) : undefined : undefined;
  // พับกริดเมื่อเลือกแล้ว (เหมือน showGrid ใน Matchup) ฮีโร่ที่เลือกยังอยู่ระหว่างกดเปลี่ยน
  const showGrid = !selectedHero || editing;
  const counters = detailQ.status === "success" && detailQ.data ? detailQ.data.counteredBy : [];

  // FAB Coach Ai: ถามได้เมื่อเลือกศัตรูแล้วและข้อมูลของตัวที่เลือกโหลดครบ (ตรวจ slug กันข้อมูลของตัวก่อนหน้าค้าง)
  const coachReady =
    !!selected &&
    !!selectedHero &&
    detailQ.status === "success" &&
    detailQ.data?.slug === selected &&
    counters.length > 0;
  useCoachQuickChats(
    coachReady && selectedHero
      ? [
          {
            id: "how-to-face",
            label: `เจอ ${selectedHero.nameTh} ต้องเล่นยังไง`,
            prompt: `ผู้เล่นต้องเจอ ${selectedHero.nameTh} ฝั่งศัตรู แนะนำวิธีเล่นให้ชนะทางและจังหวะที่ต้องระวัง ไม่เกิน 4 ประโยค`,
            context: {
              enemy: selectedHero.nameTh,
              ...buildCoachAbilities(detailQ.data?.abilities ?? []),
              counteredBy: counters,
            },
          },
        ]
      : [],
    selected ?? "",
  );

  const header = (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-accent/25 bg-accent/10 text-accent">
          <GitCompareArrows className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">Matchup advantage</p>
          <h1 className="font-display text-xl font-semibold sm:text-2xl">Counter Pick</h1>
          <p className="mt-1 text-sm text-text-muted">เลือกฮีโร่ฝั่งศัตรู เพื่อดูตัวที่ได้เปรียบและเหตุผลในการชนะทาง</p>
        </div>
      </div>
      <div className="flex w-fit gap-2" role="tablist" aria-label="หมวด Counter">
        <Chip active={tab === "recommended"} onClick={() => setTab("recommended")} label="Counter แนะนำ" />
        <Chip active={tab === "mine"} onClick={() => setTab("mine")} label="Counter ของฉัน" />
      </div>
    </div>
  );

  if (tab === "mine") {
    return (
      <div className="space-y-4">
        {header}
        <MyCounterPicks />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {header}

      {selectedHero && (
        <div className="flex items-center gap-3 rounded-xl border border-accent/40 bg-gradient-to-r from-accent/10 to-bg-surface p-3 shadow-sm md:max-w-lg">
          <HeroIcon
            icon={selectedHero.icon}
            name={selectedHero.nameTh}
            fallback={selectedHero.name.slice(0, 2).toUpperCase()}
            className="h-10 w-10 shrink-0 rounded-md border border-border"
          />
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-accent">กำลังวิเคราะห์ฮีโร่ศัตรู</span>
            <span className="block truncate text-sm">{selectedHero.nameTh}</span>
          </span>
          {!showGrid && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="shrink-0 rounded-lg border border-border bg-bg-surface px-3 py-2 text-sm font-medium text-text-muted transition-colors hover:border-accent/50 hover:text-text"
            >
              เปลี่ยนฮีโร่
            </button>
          )}
        </div>
      )}

      {showGrid && (
        <>
          <section aria-label="ค้นหาและกรองฮีโร่" className="space-y-3 rounded-xl border border-border bg-bg-surface p-3 sm:p-4">
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder="ค้นหาฮีโร่ศัตรู..."
              ariaLabel="ค้นหาฮีโร่ศัตรู"
            />
            <HeroFilterBar role={filters.role} lane={filters.lane} phase={filters.phase} onRole={filters.setRole} onLane={filters.setLane} onPhase={filters.setPhase} />
          </section>

          {heroes.status === "loading" && (
            <div className="grid grid-cols-5 gap-2 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-7 xl:grid-cols-9">
              {Array.from({ length: 16 }).map((_, i) => <Skeleton key={i} className="aspect-square" />)}
            </div>
          )}
          {heroes.status === "error" && <ErrorState message={heroes.message} onRetry={heroes.refetch} />}

          {heroes.status === "success" && filtered.length === 0 && (
            <p className="text-sm text-text-faint">ไม่พบฮีโร่ที่ตรงกับตัวกรอง</p>
          )}
          {heroes.status === "success" && filtered.length > 0 && (
            <section aria-label="รายชื่อฮีโร่" className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-text-muted">เลือกฮีโร่ที่ต้องการ Counter</p>
                <span className="text-[11px] tabular-nums text-text-faint">{filtered.length} ตัว</span>
              </div>
              <div className="grid grid-cols-5 gap-2 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-7 xl:grid-cols-9">
              {filtered.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  aria-pressed={selected === h.slug}
                  onClick={() => {
                    setSelected(h.slug);
                    setEditing(false);
                  }}
                  className={cn(
                    "flex flex-col items-center gap-1 overflow-hidden rounded-lg border p-0 pb-1 text-center transition-colors",
                    selected === h.slug ? "border-accent bg-accent/10" : "border-border bg-bg-surface hover:border-accent/40"
                  )}
                >
                  <div className="relative flex aspect-square w-full items-center justify-center bg-bg-raised font-display text-xs text-text-faint">
                    <HeroIcon
                      icon={h.icon}
                      name={h.nameTh}
                      fallback={h.name.slice(0, 2).toUpperCase()}
                      className="h-full w-full rounded-none text-sm sm:text-base"
                    />
                    <HeroBalanceBadge heroId={h.id} size="md" inside />
                  </div>
                  <span className="w-full truncate px-1 text-[11px] leading-tight sm:text-xs">{h.nameTh}</span>
                </button>
              ))}
              </div>
            </section>
          )}
        </>
      )}

      {selected && selectedHero && (
        <section ref={resultRef} aria-labelledby="counter-results-heading" className="scroll-mt-20 space-y-4 rounded-2xl border border-border bg-bg-surface p-3 sm:p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
              <GitCompareArrows className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-accent">Counter analysis</p>
              <h2 id="counter-results-heading" className="font-display text-base font-semibold">{selectedHero.nameTh} แพ้ทางใครบ้าง</h2>
            </div>
          </div>

          {detailQ.status === "loading" && <Skeleton className="h-40" />}
          {detailQ.status === "error" && <ErrorState message={detailQ.message} onRetry={detailQ.refetch} />}
          {detailQ.status === "success" && counters.length > 0 && (
            <>
              <StarLegend />
              <CounterList stars entries={counters} emptyText="" icons={iconBySlug} grid />
            </>
          )}
          {detailQ.status === "success" && counters.length === 0 && (
            <EmptyState
              icon={GitCompareArrows}
              title="ยังไม่มีข้อมูลว่าฮีโร่ตัวนี้เสียเปรียบฮีโร่ตัวไหน"
              description="ทีมงานกำลังเพิ่มข้อมูลเชิงลึกสำหรับฮีโร่ทุกตัว"
            />
          )}
        </section>
      )}
    </div>
  );
}
