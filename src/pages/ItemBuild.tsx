import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Hammer, Plus } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import { getHeroes } from "@/services/heroes";
import { getBuildForHero, getBuildsForHero, getItems } from "@/services/items";
import { buildSourceLabel, IN_GAME_TOP_SERVER_NOTE } from "@/features/build/provenance";
import { listCommunityBuilds, listMyBuilds, type UserBuild } from "@/services/userBuilds";
import { useAuth } from "@/features/auth/AuthContext";
import { useAsync } from "@/hooks/useAsync";
import { useDocumentMeta } from "@/hooks/useDocumentMeta";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { AuthRequiredCard } from "@/components/layout/AuthRequiredCard";
import { HeroIcon } from "@/components/HeroIcon";
import { HeroFilterBar, useHeroFilters } from "@/features/heroes/HeroFilterBar";
import { Chip } from "@/features/heroes/HeroFilters";
import { HeroBalanceBadge } from "@/features/balance/HeroBalanceBadge";
import { ReadOnlyBuild } from "@/features/build/buildView";
import { BuildCard } from "@/features/build/BuildCard";
import { ItemUsage } from "@/features/build/ItemUsage";
import { toViewBuild } from "@/features/build/toViewBuild";
import { heroMatchesQuery, sortHeroesByQueryMatch } from "@/lib/heroSearch";
import { cn } from "@/lib/utils";
import { buildForCoach } from "@/features/heroes/buildCoachContext";
import { useCoachQuickChats } from "@/features/coach/CoachChatContext";
import type { HeroSummary } from "@/types/hero";
import { locale } from "@/i18n";
import { t as tr } from "@/i18n";

type Tab = "recommended" | "community" | "mine";
const TABS: [Tab, string][] = [
  ["recommended", "Build แนะนำ"],
  ["mine", "Build ของฉัน"],
  ["community", "Community"],
];

// การ์ดเลือกฮีโร่แบบเดียวกับหน้า Matchup (ตัวกรอง Role/Lane + ป้าย balance) + ช่องค้นหาชื่อแบบหน้าฮีโร่ทั้งหมด
function HeroPicker({ heroes, value, onChange }: { heroes: HeroSummary[]; value: HeroSummary | null; onChange: (h: HeroSummary) => void }) {
  const filters = useHeroFilters("build");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  // พับกริดเมื่อเลือกแล้ว (เหมือน showGrid ใน Matchup) ฮีโร่ที่เลือกยังอยู่ระหว่างกดเปลี่ยน
  const showGrid = !value || editing;
  const list = heroes.filter((h) => filters.match(h) && heroMatchesQuery(h, query));
  return (
    <div className="min-w-0 space-y-3">
      <p className="text-xs font-medium text-text-muted">
        {tr("เลือกฮีโร่")}{value && showGrid && <span className="ml-2 text-accent">{tr("เลือกอยู่: {nameTh}", { nameTh: value.nameTh })}</span>}
      </p>
      {value && !showGrid && (
        <div aria-label={tr("ฮีโร่ที่เลือก")} className="flex items-center gap-3 rounded-xl border border-accent/40 bg-gradient-to-r from-accent/10 to-bg-surface p-3 shadow-sm md:max-w-lg">
          <HeroIcon
            icon={value.icon}
            name={value.nameTh}
            fallback={value.name.slice(0, 2).toUpperCase()}
            className="h-11 w-11 shrink-0 rounded-lg border border-border"
          />
          <span className="min-w-0 flex-1 truncate text-sm">{value.nameTh}</span>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="shrink-0 rounded-lg border border-border bg-bg-surface px-3 py-2 text-sm font-medium text-text-muted transition-colors hover:border-accent/50 hover:text-text"
          >
            {tr("เปลี่ยนฮีโร่")}</button>
        </div>
      )}
      {showGrid && (
        <>
          <section aria-label={tr("ค้นหาและกรองฮีโร่")} className="space-y-3 rounded-xl border border-border bg-bg-surface p-3 sm:p-4">
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder={tr("ค้นหาชื่อฮีโร่")}
              ariaLabel={tr("ค้นหาชื่อฮีโร่")}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || !query.trim() || list.length === 0) return;
                event.preventDefault();
                setEditing(false);
                onChange(sortHeroesByQueryMatch(list, query)[0]);
              }}
            />
            <HeroFilterBar role={filters.role} lane={filters.lane} phase={filters.phase} onRole={filters.setRole} onLane={filters.setLane} onPhase={filters.setPhase} preferredLanes={filters.preferredLanes} preferredLaneOnly={filters.preferredLaneOnly} onPreferredLaneOnly={filters.setPreferredLaneOnly} />
          </section>
          {list.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border px-3 py-5 text-center text-sm text-text-faint">{tr("ไม่พบฮีโร่ที่ตรงกับคำค้นหาหรือตัวกรอง")}</p>
          ) : (
            <section aria-label={tr("รายชื่อฮีโร่")} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-text-muted">{tr("เลือกฮีโร่ที่ต้องการดูบิลด์")}</p>
                <span className="text-[11px] tabular-nums text-text-faint">{tr("{length} / {length2} ตัว", { length: list.length, length2: heroes.length })}</span>
              </div>
              <div className="grid grid-cols-5 gap-2 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-7 xl:grid-cols-9">
              {list.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  aria-pressed={value?.slug === h.slug}
                  onClick={() => {
                    setEditing(false);
                    onChange(h);
                  }}
                  className={cn(
                    "flex flex-col items-center gap-1 overflow-hidden rounded-lg border p-0 pb-1 text-center",
                    value?.slug === h.slug ? "border-accent bg-accent/10" : "border-border bg-bg-surface hover:border-accent/40"
                  )}
                >
                  <div className="relative flex aspect-square w-full items-center justify-center bg-bg-raised text-xs font-display text-text-faint">
                    <HeroIcon icon={h.icon} name={h.nameTh} fallback={h.name.slice(0, 2).toUpperCase()} className="h-full w-full rounded-none text-sm sm:text-base" />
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
    </div>
  );
}

function Recommended({ hero }: { hero: HeroSummary }) {
  const q = useAsync(async () => {
    const [builds, items] = await Promise.all([getBuildsForHero(hero).catch(() => []), getItems()]);
    // ไม่มีบิลด์ใน DB = แนวทางทั่วไป (heuristic) ที่ติดป้ายชัดเจน
    const list = builds.length > 0 ? builds : [await getBuildForHero(hero)];
    return { list, items };
  }, [hero.id]);
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [hero.id]);

  // Hooks must run on every render: q changes from loading to success after the first render.
  const list = q.status === "success" ? q.data.list : [];
  const items = q.status === "success" ? q.data.items : [];
  const build = list.length > 0 ? list[Math.min(index, list.length - 1)] : null;
  useCoachQuickChats(
    build
      ? [{
          id: "build-why",
          label: tr("วิเคราะห์บิลด์นี้"),
          prompt: tr("วิเคราะห์บิลด์ของ {nameTh} ว่าไอเทม รูน และพลังแฝงที่เลือกทำงานร่วมกันอย่างไร จุดแข็ง จุดเสี่ยง และควรปรับตามสถานการณ์แบบไหน ใช้เฉพาะข้อมูลจริงในบิลด์ ห้ามแต่งชื่อไอเทมหรือสถิติ", { nameTh: hero.nameTh }),
          context: buildForCoach(build, items, null, {
            page: "item-build",
            hero: { name: hero.nameTh, role: hero.role },
          }),
        }]
      : [],
    build ? `item-build:${hero.slug}:${build.id ?? build.patch}:${index}` : `item-build:${hero.slug}:loading`
  );

  if (q.status === "loading") return <Skeleton className="h-48" />;
  if (q.status === "error") return <ErrorState message={q.message} onRetry={q.refetch} />;
  if (!build) return <EmptyState title={tr("ยังไม่มีบิลด์สำหรับฮีโร่นี้")} description={tr("ลองเลือกฮีโร่อื่นหรือกลับมาตรวจสอบภายหลัง")} />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Hammer className="h-4 w-4 text-accent" />
        <h2 className="font-display text-base font-semibold">{tr("บิลด์แนะนำ: {nameTh}", { nameTh: hero.nameTh })}</h2>
        <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-text-muted">Patch {build.patch}</span>
      </div>
      {list.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={tr("เลือกบิลด์")}>
          {list.map((b, i) => (
            <Chip key={b.id ?? i} active={i === index} onClick={() => setIndex(i)} label={tr("บิลด์ {v}", { v: i + 1 })} />
          ))}
        </div>
      )}
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-text-muted">
        <span className="rounded-full border border-accent/40 px-2 py-0.5 text-accent">{buildSourceLabel(build)}</span>
        {build.createdAt && <span>{tr("บันทึกเมื่อ {toLocaleDateString}", { toLocaleDateString: new Date(build.createdAt).toLocaleDateString(locale, { day: "numeric", month: "short", year: "2-digit" }) })}</span>}
      </p>
      <p className="rounded-lg border border-accent/30 bg-accent/5 px-3 py-2 text-xs text-accent">* {tr(IN_GAME_TOP_SERVER_NOTE)}</p>
      <ReadOnlyBuild build={toViewBuild(build, items)} />
      <ItemUsage hero={hero} items={items} />
    </div>
  );
}

function CreateButton({ hero }: { hero: HeroSummary | null }) {
  const cls = "inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg px-4 text-center text-sm font-medium sm:w-auto";
  if (!hero) return <span className={`${cls} cursor-not-allowed border border-border text-text-faint`}>{tr("เลือกฮีโร่ก่อนสร้างบิลด์")}</span>;
  return (
    <Link to={`/build/edit/new?hero=${hero.slug}`} className={`${cls} bg-accent text-accent-fg hover:brightness-110`}>
      <Plus className="h-4 w-4" />{tr("สร้างบิลด์ {nameTh}", { nameTh: hero.nameTh })}
    </Link>
  );
}

function Community({ hero }: { hero: HeroSummary }) {
  const q = useAsync(() => listCommunityBuilds(hero.id), [hero.id]);
  useCoachQuickChats(
    [],
    `item-build-community:${hero.slug}`,
    q.status === "success"
      ? async (question) => [{
          id: "community-builds",
          label: `Community Build: ${hero.nameTh}`,
          prompt: question,
          context: {
            source: "community-builds",
            hero: hero.nameTh,
            builds: q.data.map((build) => ({
              hero: build.hero.nameTh, name: build.name, note: build.note,
              items: build.view.items, runes: build.view.runes, spell: build.view.spell,
              enchantments: build.view.enchantments,
            })),
          },
        }]
      : undefined,
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-base font-semibold">Community Build: {hero.nameTh}</h2>
        <CreateButton hero={hero} />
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

function Mine({ hero }: { hero: HeroSummary | null }) {
  const { user, loading } = useAuth();
  const q = useAsync(() => (user ? listMyBuilds(user.id) : Promise.resolve([] as UserBuild[])), [user?.id]);
  useCoachQuickChats(
    [],
    `item-build-mine:${user?.id ?? "signed-out"}`,
    q.status === "success" && user
      ? async (question) => [{
          id: "my-builds",
          label: tr("Build ของฉัน"),
          prompt: question,
          context: {
            source: "user-private-builds",
            builds: q.data.map((build) => ({
              id: build.id, hero: build.hero.nameTh, name: build.name, note: build.note,
              items: build.view.items, runes: build.view.runes, spell: build.view.spell,
              enchantments: build.view.enchantments,
            })),
          },
        }]
      : undefined,
  );
  if (loading) return <Skeleton className="h-32" />;
  if (!user) {
    return (
      <AuthRequiredCard
        icon={Hammer}
        title={tr("เข้าสู่ระบบเพื่อดู Build ของฉัน")}
        description={tr("เข้าสู่ระบบเพื่อสร้าง จัดเก็บ และจัดการบิลด์ของคุณ")}
        loginTo="/build?tab=mine"
      />
    );
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-base font-semibold">{tr("Build ของฉัน")}</h2>
        <CreateButton hero={hero} />
      </div>
      {q.status === "loading" && <Skeleton className="h-32" />}
      {q.status === "error" && <ErrorState message={q.message} onRetry={q.refetch} />}
      {q.status === "success" && q.data.length === 0 && (
        <EmptyState icon={Hammer} title={tr("ยังไม่มีบิลด์")} description={tr("เลือกฮีโร่ด้านบน แล้วกดสร้างบิลด์")} />
      )}
      {q.status === "success" && q.data.length > 0 && (
        <div className="space-y-3">{q.data.map((b) => <BuildCard key={b.id} b={b} showHero />)}</div>
      )}
    </div>
  );
}

export function ItemBuild() {
  const heroesQ = useAsync(() => getHeroes(), []);
  const [params, setParams] = useSearchParams();
  const heroes = heroesQ.status === "success" ? heroesQ.data : [];
  const slug = params.get("hero") ?? "";
  const selected = useMemo(() => heroes.find((h) => h.slug === slug) ?? null, [heroes, slug]);
  const tab: Tab = TABS.some(([t]) => t === params.get("tab")) ? (params.get("tab") as Tab) : "recommended";
  const resultRef = useRef<HTMLDivElement>(null);
  const scrollOnSelect = useRef(false);

  // ผลลัพธ์อยู่ใต้ตารางฮีโร่: เลื่อนไปหาเฉพาะตอนผู้ใช้กดเลือกฮีโร่ (ไม่เลื่อนตอนเปิดลิงก์ ?hero= ตรง ๆ)
  useEffect(() => {
    if (!selected || !scrollOnSelect.current) return;
    scrollOnSelect.current = false;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    resultRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [selected?.slug]);

  const update = (k: string, v: string) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        n.set(k, v);
        return n;
      },
      { replace: true }
    );

  useDocumentMeta({
    title: selected ? tr("บิลด์ {nameTh} — ไอเทม รูน สกิลชาเลนเจอร์ พลังแฝง RoV | RoV LAB", { nameTh: selected.nameTh }) : tr("Item Build RoV — บิลด์แนะนำและ Community Build | RoV LAB"),
    description: tr("บิลด์แนะนำรายฮีโร่ใน RoV พร้อมสร้างบิลด์ของตัวเองและแบ่งปัน Community Build"),
    path: "/build",
    breadcrumbs: [{ name: tr("หน้าแรก"), path: "/" }, { name: "Item Build", path: "/build" }],
  });

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 pb-4">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-semibold sm:text-3xl">Item Build</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-text-muted">{tr("เลือกฮีโร่เพื่อดูบิลด์แนะนำ หรือสร้างบิลด์ของคุณเอง")}</p>
      </header>

      {heroesQ.status === "loading" && <Skeleton className="h-48" />}
      {heroesQ.status === "error" && <ErrorState message={heroesQ.message} onRetry={heroesQ.refetch} />}
      {heroesQ.status === "success" && (
        <HeroPicker
          heroes={heroes}
          value={selected}
          onChange={(h) => {
            if (h.slug !== slug) scrollOnSelect.current = true;
            update("hero", h.slug);
          }}
        />
      )}

      {heroesQ.status === "success" && (
        <section ref={resultRef} aria-label={tr("รายละเอียดบิลด์")} className="scroll-mt-20 space-y-4 rounded-2xl border border-border bg-bg-surface p-3 sm:p-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label={tr("หมวดบิลด์")}>
            {TABS.map(([t, label]) => (
              <Chip key={t} active={tab === t} onClick={() => update("tab", t)} label={tr(label)} />
            ))}
          </div>
          {tab === "mine" && <Mine hero={selected} />}
          {tab !== "mine" && !selected && <EmptyState icon={Hammer} title={tr("ยังไม่ได้เลือกฮีโร่")} description={tr("เลือกฮีโร่ด้านบนเพื่อดูบิลด์")} />}
          {tab === "recommended" && selected && <Recommended hero={selected} />}
          {tab === "community" && selected && <Community hero={selected} />}
        </section>
      )}
    </div>
  );
}
