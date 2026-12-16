import { useEffect, useMemo, useState } from "react";
import { BarChart3, CalendarDays } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import { getHeroesForStats } from "@/services/heroes";
import { trackActivity } from "@/services/activity";
import { useAsync } from "@/hooks/useAsync";
import { usePersistedState } from "@/hooks/usePersistedState";
import { RoleFilterRow, LaneFilterRow } from "@/features/heroes/HeroFilters";
import { useRecentBalance } from "@/features/balance/useRecentBalance";
import { heroLanes, heroRoles } from "@/lib/heroPositions";
import { heroMatchesQuery } from "@/lib/heroSearch";
import { StatBarRow, type StatTone } from "@/features/stats/StatBarRow";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { cn } from "@/lib/utils";
import { getRankLabel, useRank } from "@/lib/rank";
import { useCoachQuickChats } from "@/features/coach/CoachChatContext";
import type { HeroLane, HeroRole } from "@/types/hero";
import { locale, t } from "@/i18n";

type Metric = "winRate" | "pickRate" | "banRate";

const METRIC_LABEL: Record<Metric, string> = {
  winRate: "Win Rate",
  pickRate: "Pick Rate",
  banRate: "Ban Rate",
};

// สีเดียวกับสแนปช็อตบนหน้า Home
const METRIC_TONE: Record<Metric, StatTone> = {
  winRate: "success",
  pickRate: "default",
  banRate: "danger",
};

export function Stats() {
  // Stats ไม่แสดง tier จึงใช้ชุดโหลดที่ไม่ดึง tier_lists
  const heroesQ = useAsync(() => getHeroesForStats(), []);
  // โหลด recent balance ครั้งเดียวที่นี่ แล้วส่งให้ทุกแถว (แทน hook ต่อแถว)
  const recentBalance = useRecentBalance();
  // แรงก์เลือกจากปุ่มบน Header (store กลาง lib/rank.ts) — หน้านี้อ่านค่าอย่างเดียว ไม่มีชิปเลือกแรงก์แยก
  const rank = useRank();
  const [query, setQuery] = useState("");
  // จำค่าตัวกรองไว้แม้สลับแรงก์ (หน้าถูก remount เมื่อ rank เปลี่ยน)
  const [metric, setMetric] = usePersistedState<Metric>("rovlab:filter:stats:metric", "winRate");
  const [role, setRole] = usePersistedState<HeroRole | null>("rovlab:filter:stats:role", null);
  const [lane, setLane] = usePersistedState<HeroLane | null>("rovlab:filter:stats:lane", null);

  // บันทึกแค่ครั้งเดียวต่อแรงก์ต่อ session (ไม่นับตอนสลับ metric/ตัวกรอง)
  useEffect(() => {
    void trackActivity("stats_viewed", { rank }, { once: true });
  }, [rank]);

  // Global rank is calculated before search/role/lane filters so movement stays consistent.
  const movementRanks = useMemo(() => {
    if (heroesQ.status !== "success") return new Map<string, number>();
    return new Map(
      heroesQ.data
        .filter((hero) => hero.stat.hasStats)
        .sort((a, b) => b.stat[metric] - a.stat[metric])
        .map((hero, index) => [hero.id, index + 1])
    );
  }, [heroesQ, metric]);

  const hasProMovementBaseline = useMemo(() => {
    if (rank !== "pro" || heroesQ.status !== "success") return false;
    return heroesQ.data.some((hero) => hero.stat.hasStats && (
      hero.stat.previousWinRateRank != null ||
      hero.stat.previousPickRateRank != null ||
      hero.stat.previousBanRateRank != null
    ));
  }, [heroesQ, rank]);

  const sorted = useMemo(() => {
    if (heroesQ.status !== "success") return [];
    // ฮีโร่ที่ไปได้หลายตำแหน่ง/เลนต้องขึ้นในทุกตัวกรองที่ตรง (ใช้ roles/lanes ทั้งอาร์เรย์)
    const filtered = heroesQ.data.filter(
      (h) =>
        h.stat.hasStats &&
        heroMatchesQuery(h, query) &&
        (role === null || heroRoles(h).includes(role)) &&
        (lane === null || heroLanes(h).includes(lane))
    );
    return [...filtered].sort((a, b) => b.stat[metric] - a.stat[metric]);
  }, [heroesQ, query, role, lane, metric]);

  const activeStat = heroesQ.status === "success" ? heroesQ.data.find((h) => h.stat.hasStats)?.stat : undefined;
  const patchLabel = activeStat?.patch ?? "—";
  const gameUpdatedAtDate = activeStat?.gameUpdatedAt
    ? rank === "pro"
      ? new Date(activeStat.gameUpdatedAt)
      : new Date(`${activeStat.gameUpdatedAt}T00:00:00`)
    : null;
  const gameUpdatedAtLabel = gameUpdatedAtDate && !Number.isNaN(gameUpdatedAtDate.getTime())
    ? gameUpdatedAtDate.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })
    : null;

  // Coach receives the same filtered and ranked rows as the visible page; no additional data request.
  useCoachQuickChats(
    heroesQ.status === "success"
      ? [{
          id: "stats-overview", label: t("วิเคราะห์สถิติ"),
          prompt: t("วิเคราะห์สถิติฮีโร่ตามตัวชี้วัดและตัวกรองที่กำลังแสดง เปรียบเทียบอันดับและอธิบายความหมายของตัวเลข ห้ามคาดเดาหรือสร้างตัวเลขที่ไม่มีในข้อมูล"),
          context: {
            view: "hero-statistics", metric, metricLabel: METRIC_LABEL[metric], rank: getRankLabel(rank), patch: patchLabel,
            updatedAt: activeStat?.gameUpdatedAt ?? null, filters: { search: query.trim() || null, role, lane },
            totalMatches: sorted.length, snapshotLimit: 40,
            heroes: sorted.slice(0, 40).map((h) => ({ name: h.nameTh, roles: heroRoles(h), lanes: heroLanes(h),
              winRate: h.stat.winRate, pickRate: h.stat.pickRate, banRate: h.stat.banRate, tier: h.stat.tier, matches: h.stat.matches,
              rank: movementRanks.get(h.id) ?? null,
              previousRank: metric === "winRate" ? h.stat.previousWinRateRank : metric === "pickRate" ? h.stat.previousPickRateRank : h.stat.previousBanRateRank,
            })),
          },
        }]
      : [],
    "stats:" + rank + ":" + metric + ":" + (role ?? "all") + ":" + (lane ?? "all") + ":" + query.trim(),
  );

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 pb-4">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="font-display text-xl font-semibold sm:text-2xl">{t("สถิติ")}</h1>
        <span className="text-xs text-text-faint">Patch {patchLabel} · {getRankLabel(rank)}</span>
        </div>
        {gameUpdatedAtLabel && (
        <p className="flex items-center gap-1.5 text-[11px] text-text-faint">
          <CalendarDays className="h-3.5 w-3.5" />
          {t("อัปเดตล่าสุด: {gameUpdatedAtLabel}", { gameUpdatedAtLabel })}
          </p>
        )}
      </header>

      <section aria-label={t("ตัวกรองสถิติ")} className="space-y-3 rounded-2xl border border-border bg-bg-surface p-3 sm:p-4">
      <SearchField
        value={query}
        onChange={setQuery}
        placeholder={t("ค้นหาชื่อฮีโร่")}
        ariaLabel={t("ค้นหาชื่อฮีโร่")}
        className="w-full md:max-w-md"
      />

      <div className="space-y-2">
        <p className="text-xs font-medium text-text-faint">{t("ตัวชี้วัด")}</p>
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {(Object.keys(METRIC_LABEL) as Metric[]).map((m) => (
            <button
              key={m}
              onClick={() => setMetric(m)}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium",
                metric === m ? "border-accent bg-accent text-accent-fg" : "border-border bg-bg-surface text-text-muted"
              )}
            >
              {METRIC_LABEL[m]}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <RoleFilterRow value={role} onChange={setRole} />
        <LaneFilterRow value={lane} onChange={setLane} />
      </div>
      </section>

      {heroesQ.status === "loading" && (
        <div className="grid gap-2 md:grid-cols-2">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-14" />)}
        </div>
      )}
      {heroesQ.status === "error" && <ErrorState message={heroesQ.message} onRetry={heroesQ.refetch} />}
      {heroesQ.status === "success" && sorted.length === 0 && (
        <EmptyState
          icon={BarChart3}
          title={heroesQ.data.some((h) => h.stat.hasStats) ? t("ไม่พบข้อมูลในหมวดนี้") : t("ยังไม่มีข้อมูลสถิติ")}
          description={heroesQ.data.some((h) => h.stat.hasStats) ? t("ลองเปลี่ยนคำค้นหา หรือตัวกรอง Role/Lane") : t("ยังไม่มีสถิติสำหรับช่วงแรงก์ที่เลือก")}
        />
      )}
      {heroesQ.status === "success" && sorted.length > 0 && (
        <div className="space-y-3">
        <div className="mb-1 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{t("อันดับฮีโร่")}</h2>
          <span className="text-xs text-text-faint">{t("{length} ฮีโร่", { length: sorted.length })}</span>
        </div>
        <div className="grid gap-2 md:grid-cols-2">
          {sorted.map((h) => (
            <StatBarRow
              key={h.id}
              hero={h}
              metric={h.stat[metric]}
              tone={METRIC_TONE[metric]}
              previousRank={
                metric === "winRate"
                  ? h.stat.previousWinRateRank
                  : metric === "pickRate"
                    ? h.stat.previousPickRateRank
                    : h.stat.previousBanRateRank
              }
              movementRank={movementRanks.get(h.id)}
              showNew={rank === "pro" && hasProMovementBaseline}
              balanceKind={recentBalance?.get(h.id) ?? null}
            />
          ))}
        </div>
        </div>
      )}

      <p className="pt-1 text-center text-[11px] text-text-faint">
        {t("* แสดงเฉพาะฮีโร่ที่มีข้อมูลสถิติในช่วงแรงก์ที่เลือก")}</p>
    </div>
  );
}
