import { Suspense, lazy, useMemo, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Ban,
  Check,
  Flame,
  Handshake,
  ListOrdered,
  NotebookPen,
  Scale,
  Sparkles,
  Swords,
  Trophy,
} from "lucide-react";
import { getHeroes } from "@/services/heroes";
import { getCuratedTiers } from "@/services/tierlist";
import { useAsync } from "@/hooks/useAsync";
import { HeroHelmetIcon } from "@/components/HeroHelmetIcon";
import { HeroIcon } from "@/components/HeroIcon";
import { RANK_LABEL, useRank } from "@/lib/rank";
import { StatBarRow, type StatTone } from "@/features/stats/StatBarRow";
import { HeroBalanceBadge } from "@/features/balance/HeroBalanceBadge";
import { useAuth } from "@/features/auth/AuthContext";
import { DraftPreviewSlot } from "@/features/draft/DraftPreviewSlot";
import { AccountCountLine } from "@/features/home/AccountCountLine";
import { SupportSection } from "@/features/home/SupportSection";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { SITE } from "@/lib/siteConfig";
import type { HeroSummary, Tier } from "@/types/hero";

// ---------------------------------------------------------------------------
// Every destination below exists in App.tsx. Do not add a link here before the
// route exists (Draft Series, Community and a standalone Coach AI page are not
// routed yet, so they are intentionally not advertised).
// Icons match Sidebar / MobileDrawer so each tool looks the same everywhere.
//
// Visual layer: all effects are CSS-only (see "Home redesign" in index.css) and
// colours come from the existing palette; no new dependency.
// ---------------------------------------------------------------------------

type IconType = ComponentType<{ className?: string; strokeWidth?: string | number }>;

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg";

// สีเรืองแสง "R G B" ตรงกับ tailwind.config.ts (accent / rift / win / loss / tier)
const GLOW = { gold: "232 163 61" } as const;

const glow = (rgb: string) => ({ "--glow": rgb }) as CSSProperties;

// ลำดับเดียวกับ Sidebar / MobileDrawer (Draft Assistant เป็นการ์ดใหญ่ด้านบนแยกต่างหาก)
const TOOL_GROUPS: {
  label: string;
  items: { to: string; title: string; desc: string; icon: IconType; featured?: boolean }[];
}[] = [
  {
    label: "เครื่องมือแข่งขัน",
    items: [
      { to: "/draft", title: "Draft Assistant", desc: "เลือกฮีโร่ทีละช่อง ดูว่าทีมขาดอะไร แล้วรับคำแนะนำตัวถัดไปพร้อมเหตุผล", icon: NotebookPen, featured: true },
      { to: "/tier-list", title: "Tier List", desc: "ดูว่าฮีโร่ตัวไหนแรงในเมต้านี้ พร้อมเหตุผลต่อฮีโร่", icon: ListOrdered },
      { to: "/counter-pick", title: "Counter Pick", desc: "เลือกฮีโร่ศัตรู แล้วดูว่าใครสวนได้และสวนอย่างไร", icon: Swords },
      { to: "/combo", title: "Combo", desc: "ค้นหาและดูคอมโบฮีโร่ที่ทำงานร่วมกัน", icon: Handshake },
      { to: "/matchup", title: "Matchup", desc: "เปรียบเทียบฮีโร่สองตัว พร้อมดูความได้เปรียบในแต่ละช่วงเกม", icon: Scale },
    ],
  },
];

const DRAFT_POINTS = [
  "ประเมินดาเมจกายภาพ/เวทของทีมที่เลือกไว้",
  "ดูแนวหน้า Crowd Control ความคล่องตัว ความคงทน และกำลังช่วงต้น-ปลายเกม",
  "แนะนำฮีโร่ตัวถัดไปพร้อมระดับดาว ความเสี่ยง และเหตุผล",
  "กดถาม Coach AI ให้อธิบายเหตุผลของแต่ละตัวเลือก (ต้องเข้าสู่ระบบ)",
];

const PLACEHOLDER_PATCHES = new Set(["", "current", "N/A"]);

// สแนปช็อตหน้าสถิติ: โชว์แค่ 6 อันดับแรกของแต่ละตัวชี้วัด
const SNAPSHOT_SIZE = 6;
// แถว Tier: โชว์เฉพาะ S+ สูงสุด 9 ตัว + ปุ่ม "+N" ไปหน้า Tier List รวมเป็น 10 ช่อง (มือถือ 5 คอลัมน์ = 2 แถว, แท็บเล็ต/PC 10 คอลัมน์ = 1 แถว)
const TOP_TIER_MAX = 9;
const TOP_TIERS: Tier[] = ["S+"];

// Bundle: การ์ดแมตช์ (features/matches/stats.ts + การ์ด ~22 KB ซอร์ส) แสดงเฉพาะคนล็อกอินและอยู่ล่างสุดของหน้า
// จึงแยกเป็น chunk โหลดเมื่อมี user เท่านั้น — Guest ไม่ต้องโหลดโค้ดนี้ (PSI: unused JavaScript)
const MyMatchesCard = lazy(() => import("@/features/matches/MyMatchesCard").then((m) => ({ default: m.MyMatchesCard })));

export function Home() {
  const { user } = useAuth();
  const heroes = useAsync(() => getHeroes(), []);
  const rank = useRank();
  // Tier ที่ทีมงานจัด (ลิสต์รวมทุกเลน) — ถ้ายังไม่มี/อ่านไม่ได้ ใช้ tier จากสถิติเหมือนหน้า Tier List
  const curated = useAsync(() => getCuratedTiers(rank, null), [rank]);

  // useAsync returns a new object every render, so memoize on the data itself.
  const data = heroes.status === "success" ? heroes.data : null;
  const curatedTiers = curated.status === "success" ? curated.data : null;
  const curatedLoading = curated.status === "loading";

  const meta = useMemo(() => {
    if (!data) return {
      topWinRate: [], topPickRate: [], mostBanned: [], patch: null,
      hasWinRateBaseline: false, hasPickRateBaseline: false, hasBanRateBaseline: false,
    };
    const withStats = data.filter((h) => h.stat.hasStats);
    const top = (key: "winRate" | "pickRate" | "banRate") =>
      [...withStats].sort((a, b) => b.stat[key] - a.stat[key]).slice(0, SNAPSHOT_SIZE);
    const ref = withStats[0]?.stat;
    return {
      topWinRate: top("winRate"),
      topPickRate: top("pickRate"),
      mostBanned: top("banRate"),
      patch: ref && !PLACEHOLDER_PATCHES.has(ref.patch) ? ref.patch : null,
      hasWinRateBaseline: withStats.some((h) => h.stat.previousWinRateRank != null),
      hasPickRateBaseline: withStats.some((h) => h.stat.previousPickRateRank != null),
      hasBanRateBaseline: withStats.some((h) => h.stat.previousBanRateRank != null),
    };
  }, [data]);

  // ฮีโร่ Tier S+ เรียง A–Z (ไม่เรียงตามความแรง เหมือนหน้า Tier List)
  const topTiers = useMemo(() => {
    if (!data || curatedLoading) return null;
    return TOP_TIERS.map((tier) => ({
      tier,
      heroes: data
        .filter((h) => (curatedTiers ? curatedTiers.get(h.id) : h.stat.hasStats ? h.stat.tier : undefined) === tier)
        .sort((a, b) => a.name.localeCompare(b.name, "en")),
    }));
  }, [data, curatedTiers, curatedLoading]);

  const topTierCount = topTiers ? topTiers.reduce((n, g) => n + g.heroes.length, 0) : null;
  const metaLabel = [meta.patch ? `Patch ${meta.patch}` : null, RANK_LABEL[rank]].filter(Boolean).join(" · ");

  return (
    <div className="space-y-12 pb-4">
      {/* Hero + บรรทัดจำนวนบัญชี (บรรทัดนี้ซ่อนตัวเองถ้าไม่มีค่าที่ใช้ได้) */}
      <div className="space-y-4">
        <Hero
          metaLabel={metaLabel}
          heroCount={data ? data.length : null}
          topTierCount={topTierCount}
          patch={meta.patch}
          rankLabel={RANK_LABEL[rank]}
          leaders={[
            { label: "Win Rate", short: "WR", hero: meta.topWinRate[0] ?? null, value: meta.topWinRate[0]?.stat.winRate ?? null, tone: "text-win" },
            { label: "Pick Rate", short: "PR", hero: meta.topPickRate[0] ?? null, value: meta.topPickRate[0]?.stat.pickRate ?? null, tone: "text-accent" },
            { label: "Ban Rate", short: "BR", hero: meta.mostBanned[0] ?? null, value: meta.mostBanned[0]?.stat.banRate ?? null, tone: "text-loss-fg" },
          ]}
        />
        <AccountCountLine />
      </div>

      {/* 2. ทางลัดเครื่องมือ แบ่งหมวดเดียวกับ Sidebar */}
      <section aria-labelledby="tools-heading" className="space-y-6">
        <SectionHeading id="tools-heading" index="01" title="เครื่องมือ" sub="เครื่องมือสำหรับวางแผนและตัดสินใจในการแข่งขัน" />
        {TOOL_GROUPS.map((group) => (
          <div key={group.label} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-2">
              {group.items.map(({ to, title, desc, icon: Icon, featured }) => (
                <Link
                  key={to}
                  to={to}
                  style={featured ? glow(GLOW.gold) : undefined}
                  className={cn(
                    featured
                      ? "home-glow group relative flex min-h-11 items-center gap-4 overflow-hidden rounded-card border border-accent/50 bg-gradient-to-br from-accent/15 via-bg-surface to-bg-surface p-5 sm:col-span-2 lg:col-span-2"
                      : "group flex min-h-11 flex-col gap-3 rounded-card border border-border bg-bg-surface p-4 transition-colors hover:border-accent/50",
                    FOCUS
                  )}
                >
                  {featured ? (
                    <>
                      <span className="home-glow-tile relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl">
                        <Icon className="h-7 w-7" strokeWidth={2} />
                      </span>
                      <div className="relative min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-display text-lg font-semibold leading-tight">{title}</p>
                          <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent-fg">แนะนำ</span>
                        </div>
                        <p className="mt-1 text-sm text-text-muted">{desc}</p>
                      </div>
                      <ArrowRight className="relative hidden h-5 w-5 shrink-0 text-accent transition-transform group-hover:translate-x-1 sm:block" />
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-bg-raised text-text-muted transition-colors group-hover:text-accent">
                          <Icon className="h-5 w-5" strokeWidth={2} />
                        </span>
                        <ArrowRight className="h-4 w-4 -translate-x-1 text-text-faint opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" />
                      </div>
                      <div>
                        <p className="font-display text-sm font-semibold leading-tight">{title}</p>
                        <p className="mt-1 text-xs leading-relaxed text-text-muted">{desc}</p>
                      </div>
                    </>
                  )}
                </Link>
              ))}
            </div>
          </div>
        ))}
      </section>

      {/* 3. What Draft Assistant evaluates. Right column: static preview, swapped for the most-liked community draft once it scrolls near the viewport */}
      <section
        aria-labelledby="draft-heading"
        className="relative grid gap-6 overflow-hidden rounded-3xl border border-border bg-bg-surface p-5 sm:p-7 md:grid-cols-2 md:items-center"
      >
        <div className="relative space-y-4">
          <SectionHeading
            id="draft-heading"
            index="02"
            title="Draft Assistant ช่วยตัดสินใจอะไรได้บ้าง"
          />
          <ul className="space-y-3 text-sm text-text-muted">
            {DRAFT_POINTS.map((p) => (
              <li key={p} className="flex gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent ring-1 ring-accent/40">
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
                <span>{p}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-text-faint">
            * คะแนนคำนวณแบบ Heuristic จาก Role ของฮีโร่ ยังไม่ใช่ข้อมูลระดับสกิล
          </p>
          <Link
            to="/draft"
            className={cn(
              "home-cta inline-flex min-h-11 items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-accent-fg",
              FOCUS
            )}
          >
            ลองใช้ Draft Assistant <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="relative">
          <DraftPreviewSlot heroes={data ?? []} />
        </div>
      </section>

      {/* 4. Current meta: snapshot of Tier List (S+) and the Stats page (top 6 each) */}
      <section aria-labelledby="meta-heading" className="space-y-6">
        <SectionHeading
          id="meta-heading"
          index="03"
          title="เมต้าตอนนี้"
          sub="สแนปช็อตจากหน้า Tier List และสถิติฮีโร่"
          aside={metaLabel ? <MetaPill>{metaLabel}</MetaPill> : null}
        />

        <TopTierRows
          loading={heroes.status === "loading" || curatedLoading}
          error={heroes.status === "error"}
          groups={topTiers}
          curated={curatedTiers !== null}
        />

        <div className="grid gap-4 md:grid-cols-3">
          <StatSnapshot
            title="Win Rate สูงสุด"
            icon={Trophy}
            state={heroes}
            heroes={meta.topWinRate}
            allHeroes={data ?? []}
            metric="winRate"
            tone="success"
            hasRankBaseline={meta.hasWinRateBaseline}
          />
          <StatSnapshot
            title="Pick Rate สูงสุด"
            icon={Flame}
            state={heroes}
            heroes={meta.topPickRate}
            allHeroes={data ?? []}
            metric="pickRate"
            hasRankBaseline={meta.hasPickRateBaseline}
          />
          <StatSnapshot
            title="Ban Rate สูงสุด"
            icon={Ban}
            hint="ควรแบน"
            state={heroes}
            heroes={meta.mostBanned}
            allHeroes={data ?? []}
            metric="banRate"
            tone="danger"
            hasRankBaseline={meta.hasBanRateBaseline}
          />
        </div>
        {heroes.status === "success" && meta.topWinRate.length > 0 && (
          <p className="text-[11px] text-text-faint">
            * Win Rate/Pick Rate/Ban Rate เป็นสถิติภาพรวมของฮีโร่ ไม่ใช่ผลแมตช์ตัวต่อตัว
          </p>
        )}
      </section>



      {/* 6. ปิดท้ายด้วย CTA */}
      <section
        aria-label="เริ่มใช้งาน"
        className="relative overflow-hidden rounded-3xl border border-accent/30 bg-gradient-to-br from-accent/20 via-bg-surface to-bg-surface p-6 text-center sm:p-10"
      >
        <div className="relative space-y-4">
          <h2 className="font-display text-xl font-semibold sm:text-2xl">
            ดราฟต์ให้ขาด <span className="home-gold-text">ชนะตั้งแต่ก่อนเริ่มเกม</span>
          </h2>
          <p className="mx-auto max-w-md text-sm text-text-muted">
            จัดทีมใน Draft Assistant เพื่อดูจุดแข็งและสิ่งที่ทีมยังขาด
          </p>
          <div className="flex flex-col items-center justify-center gap-2 sm:flex-row">
            <Link
              to="/draft"
              className={cn("home-cta inline-flex min-h-11 items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold text-accent-fg", FOCUS)}
            >
              เริ่มวิเคราะห์ Draft <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/heroes"
              className={cn(
                "inline-flex min-h-11 items-center rounded-xl border border-border bg-bg/60 px-5 py-2.5 text-sm font-medium text-text hover:border-accent/50",
                FOCUS
              )}
            >
              ดูฮีโร่ทั้งหมด
            </Link>
          </div>
        </div>
      </section>

      {/* 7. แมตช์ของฉัน (เฉพาะผู้ที่ล็อกอิน; อยู่ล่างสุด)
          fallback สูงเท่า skeleton ของการ์ดเอง (h-28) กัน layout shift ระหว่างโหลด chunk */}
      {user && (
        <Suspense fallback={<div aria-busy="true" className="h-28 rounded-card border border-border bg-bg-surface" />}>
          <MyMatchesCard />
        </Suspense>
      )}

      {/* 8. สนับสนุนค่าเซิร์ฟเวอร์ (Ko-fi) และพื้นที่ผู้สนับสนุน: ส่วนรองล่างสุด ก่อน Footer */}
      <SupportSection />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Hero
// ---------------------------------------------------------------------------

function Hero({
  metaLabel,
  heroCount,
  topTierCount,
  patch,
  rankLabel,
  leaders,
}: {
  metaLabel: string;
  heroCount: number | null;
  topTierCount: number | null;
  patch: string | null;
  rankLabel: string;
  leaders: {
    label: string;
    short: string;
    hero: HeroSummary | null;
    value: number | null;
    tone: "text-win" | "text-accent" | "text-loss-fg";
  }[];
}) {
  // แยกวรรคแรกของสโลแกนเป็นสีขาว ที่เหลือเป็นไล่สีทอง
  const [first, ...rest] = SITE.taglineTh.split(" ");
  const restText = rest.join(" ");

  return (
    <section
      className="relative overflow-hidden rounded-3xl border border-white/10 bg-bg-surface px-5 py-8 sm:px-8 sm:py-12 lg:px-12 lg:py-14"
      style={{
        backgroundImage:
          "radial-gradient(60% 70% at 100% 0%, rgba(232,163,61,0.22), transparent 70%), radial-gradient(55% 60% at 0% 100%, rgba(76,141,255,0.08), transparent 70%)",
      }}
    >
      {/* ฉากหลัง: ตาราง + แสงทอง/ฟ้า */}

      {/* จอกว้าง: ข้อความซ้าย สถิติซ้อนเป็นคอลัมน์ขวา (แทนที่ว่างเดิมของโมเสก) / มือถือ: เรียงต่อกัน */}
      <div className="grid items-center gap-8 md:grid-cols-[1.4fr_0.6fr] md:gap-10">
        <div className="space-y-5">
          <p className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-medium uppercase tracking-wide text-accent">
            <span className="relative flex h-2 w-2">
              <span className="home-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-70" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
            </span>
            {SITE.taglineEn}
          </p>

          <h1
            className="font-display text-4xl font-bold leading-[1.15] tracking-tight sm:text-5xl lg:text-6xl"
            style={{ animationDelay: "80ms" }}
          >
            {first}
            {restText && (
              <>
                <br />
                <span className="home-gold-text">{restText}</span>
              </>
            )}
          </h1>

          <p
            className="max-w-xl text-base leading-relaxed text-text-muted"
            style={{ animationDelay: "160ms" }}
          >
            วิเคราะห์องค์ประกอบทีม หาเคาน์เตอร์ และเลือกฮีโร่ให้เข้ากับแผนการเล่น
          </p>

          <div
            className="flex flex-col gap-3 sm:flex-row"
            style={{ animationDelay: "240ms" }}
          >
            <Link
              to="/draft"
              className={cn(
                "home-cta inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold text-accent-fg",
                FOCUS
              )}
            >
              เริ่มวิเคราะห์ Draft <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/tier-list"
              className={cn(
                "inline-flex min-h-12 items-center justify-center rounded-xl border border-white/15 bg-white/5 px-6 py-3 text-sm font-medium text-text transition-colors hover:border-accent/50 hover:bg-white/10",
                FOCUS
              )}
            >
              ดู Tier List
            </Link>
          </div>
        </div>

        {/* Meta snapshot: ใช้ข้อมูลชุดเดียวกับสถิติด้านล่าง ไม่เพิ่ม request */}
        <div
          className="relative rounded-2xl border border-white/10 bg-black/20 p-4 sm:p-5"
          role="group"
          aria-label={metaLabel || "ภาพรวมเมต้า"}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-accent">Meta snapshot</p>
              <p className="mt-1 font-display text-sm font-semibold text-text">ฮีโร่เด่นของเมต้า</p>
            </div>
            <span className="shrink-0 rounded-full border border-win/25 bg-win/10 px-2.5 py-1 text-[10px] font-medium text-win">
              อิงสถิติจริง
            </span>
          </div>

          <div className="mt-4 space-y-2">
            {leaders.map(({ label, short, hero, value, tone }) => (
              <div key={label} className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.035] px-3 py-2.5">
                <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/5 font-display text-[10px] font-bold tracking-wide text-text-faint">
                  {short}
                </span>
                {hero ? (
                  <>
                    <HeroIcon
                      icon={hero.icon}
                      name={hero.nameTh}
                      className="h-9 w-9 rounded-lg"
                      decorative
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-medium uppercase tracking-wide text-text-faint">{label}</p>
                      <Link to={`/heroes/${hero.slug}`} className="block truncate text-sm font-medium text-text hover:text-accent">
                        {hero.nameTh}
                      </Link>
                    </div>
                    <p className={cn("shrink-0 font-display text-sm font-semibold tabular-nums", tone)}>
                      {value != null ? `${value.toFixed(1)}%` : "–"}
                    </p>
                  </>
                ) : (
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-medium uppercase tracking-wide text-text-faint">{label}</p>
                    <p className="text-sm text-text-muted">กำลังโหลดข้อมูล</p>
                  </div>
                )}
              </div>
            ))}
          </div>

          <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-white/10 pt-3">
            <HeroStat label="ฮีโร่ในระบบ" value={heroCount} to="/heroes" />
            <HeroStat label="Tier S+" value={topTierCount} to="/tier-list" />
            <HeroStat label={patch ? "Patch" : "ระดับแรงค์"} value={patch ?? rankLabel} text to={patch ? "/patch-notes" : undefined} />
          </dl>
        </div>
      </div>
    </section>
  );
}

function HeroStat({ label, value, text = false, to }: { label: string; value: number | string | null; text?: boolean; to?: string }) {
  const content = (
    <>
      <dt className="mt-1.5 text-[11px] text-text-faint">{label}</dt>
      <dd className={cn("font-display font-semibold leading-none text-text", text ? "truncate text-sm" : "text-xl")}>
        {value ?? "–"}
      </dd>
    </>
  );

  const className = cn(
    "flex flex-col-reverse rounded-xl border border-white/10 bg-white/5 px-3 py-2.5",
    to && "transition-colors hover:border-accent/50 hover:bg-white/10"
  );

  return to ? (
    <Link to={to} className={cn(className, FOCUS)} aria-label={`${label}: ${value ?? "ไม่ระบุ"}`}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

function SectionHeading({
  id,
  index,
  title,
  sub,
  aside,
}: {
  id: string;
  index: string;
  title: string;
  sub?: string;
  aside?: ReactNode;
}) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-display text-xs font-semibold tabular-nums tracking-widest text-accent">{index}</span>
          <span aria-hidden className="h-px w-8 bg-gradient-to-r from-accent to-transparent" />
        </div>
        <h2 id={id} className="mt-1 font-display text-xl font-semibold leading-tight sm:text-2xl">
          {title}
        </h2>
        {sub && <p className="mt-1 text-sm text-text-muted">{sub}</p>}
      </div>
      {aside}
    </div>
  );
}

function MetaPill({ children }: { children: ReactNode }) {
  return (
    <span className="shrink-0 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-medium text-accent">
      {children}
    </span>
  );
}

// แถว Tier S+ : ไอคอนฮีโร่ฟอร์มเดียวกับหน้า Tier List แต่ย่อส่วน (เรียง A–Z ไม่ใช่อันดับความแรง)
// มือถือ 5 คอลัมน์, แท็บเล็ต/PC 10 คอลัมน์
const TOP_TIER_GRID = "grid grid-cols-5 gap-2 md:grid-cols-10";

function TopTierRows({
  loading,
  error,
  groups,
  curated,
}: {
  loading: boolean;
  error: boolean;
  groups: { tier: Tier; heroes: HeroSummary[] }[] | null;
  curated: boolean;
}) {
  if (error) return null; // ส่วนสถิติด้านล่างแสดงข้อความ error อยู่แล้ว
  const visible = groups ? groups.filter((g) => g.heroes.length > 0) : [];
  if (!loading && groups && visible.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <h3 className="font-display text-sm font-medium text-text-muted">ฮีโร่ Tier สูงสุด</h3>
        <span className="text-[11px] text-text-faint">
          {curated ? "จัดโดยทีมงาน" : "คำนวณจาก Win Rate"} · เรียง A–Z
        </span>
      </div>

      {loading || !groups ? (
        <div className="space-y-3">
          {TOP_TIERS.map((t) => (
            <div key={t} className={cn(TOP_TIER_GRID, "rounded-2xl border border-border bg-bg-surface p-3")}>
              {Array.from({ length: TOP_TIER_MAX + 1 }).map((_, i) => (
                <Skeleton key={i} className="aspect-square" />
              ))}
            </div>
          ))}
        </div>
      ) : (
        visible.map(({ tier, heroes }) => {
          const shown = heroes.slice(0, TOP_TIER_MAX);
          const extra = heroes.length - shown.length;
          return (
            <div
              key={tier}
              className="relative overflow-hidden rounded-2xl border border-border bg-bg-surface p-3 sm:p-4"
            >
              <div className="relative">
                <div className="mb-3 flex items-center gap-2">
                  <Badge tier={tier} className="px-3 py-1 text-sm">
                    {tier}
                  </Badge>
                  <span className="text-xs text-text-muted">{heroes.length} ฮีโร่</span>
                </div>
                <div className={TOP_TIER_GRID}>
                  {shown.map((h) => (
                    <Link
                      key={h.id}
                      to={`/heroes/${h.slug}`}
                      aria-label={h.nameTh}
                      title={h.nameTh}
                      className={cn(
                        "relative flex aspect-square w-full items-center justify-center rounded-lg bg-bg-raised font-display text-text-faint ring-1 ring-white/10 transition duration-200 hover:z-10 hover:scale-110 hover:ring-2 hover:ring-accent/60",
                        FOCUS
                      )}
                    >
                      {/* ลิงก์มี aria-label อยู่แล้ว จึงให้รูปเป็น decorative */}
                      <HeroIcon
                        icon={h.icon}
                        name={h.nameTh}
                        fallback={h.name.slice(0, 2).toUpperCase()}
                        decorative
                        className="h-full w-full rounded-lg text-base"
                      />
                      <HeroBalanceBadge heroId={h.id} size="md" inside />
                    </Link>
                  ))}
                  {extra > 0 && (
                    <Link
                      to="/tier-list"
                      className={cn(
                        "flex aspect-square w-full flex-col items-center justify-center rounded-lg border border-border bg-bg/60 text-center transition hover:border-accent/50 hover:bg-bg-raised",
                        FOCUS
                      )}
                    >
                      <span className="font-display text-xs font-semibold text-text">+{extra}</span>
                    </Link>
                  )}
                </div>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

type FetchState = { status: "loading" | "error" | "success"; refetch: () => void };

function StatSnapshot({
  title,
  icon: Icon,
  hint,
  state,
  heroes,
  allHeroes,
  metric,
  tone = "default",
  hasRankBaseline,
}: {
  title: string;
  icon: IconType;
  hint?: string;
  state: FetchState;
  heroes: HeroSummary[];
  allHeroes: HeroSummary[];
  metric: "winRate" | "pickRate" | "banRate";
  tone?: StatTone;
  hasRankBaseline: boolean;
}) {
  // Calculate movement against the complete ranked set; only the visible rows are Top 6.
  // The source list is name-ordered, so stable sorting keeps the database tie-break.
  const currentRankByHeroId = useMemo(
    () =>
      new Map(
        allHeroes
          .filter((hero) => hero.stat.hasStats)
          .sort((a, b) => b.stat[metric] - a.stat[metric])
          .map((hero, index) => [hero.id, index + 1])
      ),
    [allHeroes, metric]
  );

  return (
    <div
      className="relative overflow-hidden rounded-2xl border border-border bg-bg-surface p-4"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-bg-raised text-text-muted">
            <Icon className="h-4 w-4" strokeWidth={2.2} />
          </span>
          <h3 className="font-display text-sm font-semibold">{title}</h3>
        </div>
        {hint && (
          <span className="rounded-full bg-loss/15 px-2 py-0.5 text-[11px] font-medium text-loss-fg ring-1 ring-loss/30">
            {hint}
          </span>
        )}
      </div>
      {state.status === "loading" && (
        <div className="grid gap-2">
          {Array.from({ length: SNAPSHOT_SIZE }).map((_, i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      )}
      {state.status === "error" && <ErrorState message="โหลดข้อมูลฮีโร่ไม่สำเร็จ" onRetry={state.refetch} />}
      {state.status === "success" && heroes.length === 0 && (
        <EmptyState icon={Swords} title="ยังไม่มีข้อมูลสถิติ" description="ข้อมูลจะแสดงเมื่อมีสถิติฮีโร่ในระบบ" />
      )}
      {state.status === "success" && heroes.length > 0 && (
        <div className="grid gap-2">
          {heroes.map((h, i) => {
            const previousRank =
              metric === "winRate"
                ? h.stat.previousWinRateRank
                : metric === "pickRate"
                  ? h.stat.previousPickRateRank
                  : h.stat.previousBanRateRank;
            return (
              <StatBarRow
                key={h.id}
                hero={h}
                metric={h.stat[metric]}
                tone={tone}
                rank={i + 1}
                movementRank={currentRankByHeroId.get(h.id)}
                previousRank={previousRank}
                showNew={hasRankBaseline && previousRank == null}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
