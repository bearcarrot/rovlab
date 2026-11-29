import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { ThumbsUp, ThumbsDown, Users, MessageCircle } from "lucide-react";
import { getHeroBySlug } from "@/services/heroes";
import { useAsync } from "@/hooks/useAsync";
import { useDocumentMeta } from "@/hooks/useDocumentMeta";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { Badge } from "@/components/ui/badge";
import { HeroIcon } from "@/components/HeroIcon";
import { EffectTagList } from "@/components/EffectTagList";
import { FavoriteButton } from "@/features/favorites/FavoriteButton";
import { HeroComments } from "@/features/comments/HeroComments";
import { HeroBalance } from "@/features/balance/HeroBalance";
import type { BalanceChange } from "@/services/balance";
import { HeroBalanceBadge } from "@/features/balance/HeroBalanceBadge";
import { useCoachQuickChats, type QuickChat } from "@/features/coach/CoachChatContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CounterList } from "@/features/heroes/CounterList";
import { StarLegend } from "@/features/heroes/MatchupStars";
import { HeroPager } from "@/features/heroes/HeroPager";
import { useHeroNeighbors } from "@/features/heroes/useHeroNeighbors";
import { useFilterLabels } from "@/features/heroes/HeroFilters";
import { heroLanes, heroRoles } from "@/lib/heroPositions";
import { useRank, getRankLabel } from "@/lib/rank";
import { HeroBuilds } from "@/features/heroes/HeroBuilds";
import { HeroVideos } from "@/features/heroes/HeroVideos";
import { HeroCombos } from "@/features/combo/HeroCombos";
import { useHeroBuilds, type HeroBuildsState } from "@/features/heroes/useHeroBuilds";
import { buildForCoach, noBuildForCoach } from "@/features/heroes/buildCoachContext";
import { buildCoachAbilities, buildCoachCounterContext } from "@/features/heroes/coachSkills";
import { t } from "@/i18n";

const DIFFICULTY_LABEL: Record<string, string> = { easy: "ง่าย", medium: "ปานกลาง", hard: "ยาก" };

type HeroFull = NonNullable<Awaited<ReturnType<typeof getHeroBySlug>>>;

const GROUNDED = " ใช้เฉพาะข้อมูลที่ให้ ห้ามแต่งสกิลหรือตัวเลขที่ไม่มีในข้อมูล ถ้าข้อมูลไม่พอให้บอกตรงๆ";

// คำถามแนะนำของ Universal Coach บนหน้าฮีโร่; freeform ใช้ข้อมูลชุดเดียวกันได้ทั้งหมด
type HeroComboContext = { name: string; note: string; heroes: string[] };
type ComboLoadSnapshot = { heroId: string; combos: HeroComboContext[] | null; status: "success" | "error" };
type ComboWaiter = { heroId: string; resolve: (combos: HeroComboContext[]) => void; reject: (error: Error) => void };

function buildHeroQuickChats(h: HeroFull, roleLabel: string, laneLabel: string, builds: HeroBuildsState, balanceChanges: BalanceChange[], combos: HeroComboContext[] | null): QuickChat[] {
  const context = {
    hero: h.nameTh,
    comboDataStatus: combos === null ? "not-ready" : "loaded",
    role: roleLabel,
    lane: laneLabel,
    difficulty: t(DIFFICULTY_LABEL[h.difficulty]),
    stats: h.stat.hasStats
      ? { winRate: h.stat.winRate, pickRate: h.stat.pickRate, banRate: h.stat.banRate, tier: h.stat.tier }
      : null,
    strengths: h.strengths,
    weaknesses: h.weaknesses,
    // ใช้ข้อมูล matchup ชุดเดียวกับที่แสดงใน CounterList ไม่ query ซ้ำ
    counteredBy: buildCoachCounterContext(h.counteredBy),
    countersAgainst: buildCoachCounterContext(h.countersAgainst),
    balanceChanges: balanceChanges.map((change) => ({
      kind: change.kind,
      changedAt: change.changedAt,
      patch: change.patch,
      reason: change.reason,
      skills: change.skills,
    })),
    ...buildCoachAbilities(h.abilities),
  };
  const chats: QuickChat[] = [
    {
      id: "how-to-play",
      label: t("เล่นตัวนี้ยังไง"),
      prompt: t("สรุปวิธีเล่น {nameTh} ให้ผู้เล่นมือใหม่ถึงกลาง ไม่เกิน 4 ประโยค", { nameTh: h.nameTh }),
      context,
    },
    {
      id: "skills",
      label: t("ใช้สกิลยังไง"),
      prompt: t("อธิบายการใช้สกิลของ {nameTh} ทีละสกิลว่าควรใช้เมื่อไหร่ ไม่เกิน 5 ข้อ สั้นกระชับ อ้างชื่อสกิลจริงจาก abilities", { nameTh: h.nameTh }) + t(GROUNDED),
      context,
    },
    {
      id: "pros-cons",
      label: t("จุดแข็ง จุดอ่อน"),
      prompt: t("สรุปจุดแข็งและจุดอ่อนของ {nameTh} พร้อมวิธีเล่นเพื่อปิดจุดอ่อน ไม่เกิน 4 ประโยค", { nameTh: h.nameTh }) + t(GROUNDED),
      context,
    },
    {
      id: "who-fits",
      label: t("เหมาะกับใคร"),
      prompt: t("{nameTh} เหมาะกับผู้เล่นสไตล์ไหน และควรเล่นบทบาทหรือเลนอะไร ไม่เกิน 3 ประโยค", { nameTh: h.nameTh }),
      context,
    },
    {
      id: "game-phase",
      label: t("แผนต้น-กลาง-ท้ายเกม"),
      prompt: t("วางแผนการเล่น {nameTh} ช่วงต้นเกม กลางเกม และท้ายเกม อย่างละ 1-2 ประโยค", { nameTh: h.nameTh }) + t(GROUNDED),
      context,
    },
  ];

  // Combo loads lazily as before; reuse the same rows rendered in HeroCombos (no second query).
  if (combos !== null) {
    chats.push({
      id: "hero-combos", label: t("Combo กับฮีโร่อื่น"),
      prompt: t("อธิบาย Combo ของ {nameTh} กับฮีโร่ตัวอื่นจากข้อมูลที่แสดง ระบุชื่อคู่ฮีโร่ เหตุผลและจังหวะประสานกัน ห้ามแต่งชื่อสกิลหรือกลไกที่ไม่มีในข้อมูล", { nameTh: h.nameTh }),
      context: { hero: h.nameTh, comboCount: combos.length, combos },
    });
  }

  // คำถามเรื่องบิลด์: เพิ่มเมื่อโหลดบิลด์เสร็จแล้วเท่านั้น (ยังโหลดอยู่/โหลดไม่สำเร็จ = ไม่แสดง จึงไม่มีทางตอบจากบิลด์ที่ไม่รู้)
  // ใช้บิลด์เดียวกับที่เลือกอยู่ในการ์ดบิลด์แนะนำ; context เล็กกว่าด้านบน (ชื่อสกิลอย่างเดียว) เพื่อเหลืองบให้ข้อมูลบิลด์
  if (builds.data) {
    const base = {
      heroId: h.id,
      hero: h.nameTh,
      roles: roleLabel,
      lane: laneLabel,
      ...buildCoachAbilities(h.abilities, 0),
    };
    const buildContext = builds.selected
      ? buildForCoach(builds.selected, builds.data.items, builds.data.latestPatch, base)
      : noBuildForCoach(base);
    const SPLIT =
      t(" แยกคำตอบเป็น 2 ส่วน: \"ข้อมูลในระบบ\" (สรุปตาม build ที่ให้ตรงๆ) และ \"คำแนะนำจาก AI\" (การวิเคราะห์เชิงกลยุทธ์ของคุณ) ") +
      t("ชื่อไอเทมต้องมาจาก build.items เท่านั้น");
    chats.push(
      {
        id: "build-why",
        label: t("ทำไมบิลด์นี้เหมาะ"),
        prompt: t("อธิบายว่าบิลด์ที่ให้ในข้อมูลเหมาะกับ {nameTh} เพราะอะไร ไม่เกิน 4 ข้อ", { nameTh: h.nameTh }) + SPLIT + t(GROUNDED),
        context: buildContext,
      },
      {
        id: "build-situational",
        label: t("ปรับไอเทมตามศัตรู"),
        prompt:
          t("แนะนำการปรับไอเทมของ {nameTh} ตามสถานการณ์: ศัตรูดาเมจเวทเยอะ, ศัตรูมีฮีล/โล่, ศัตรูแท้งค์เยอะ, ศัตรูสายล้ม ไม่เกิน 5 ข้อ", { nameTh: h.nameTh }) +
          SPLIT +
          t(" ถ้าจะแนะนำสิ่งที่ไม่อยู่ในบิลด์ ให้บอกเป็นประเภท (เช่น ต้านเวท) ห้ามระบุชื่อไอเทมที่ไม่มีในข้อมูล") +
          t(GROUNDED),
        context: buildContext,
      },
    );
  }
  return chats;
}

function StatBlock({ label, value, valueClassName = "" }: { label: string; value: string; valueClassName?: string }) {
  return (
    <div className="rounded-xl border border-border bg-bg-surface px-3 py-3 text-center sm:px-4 sm:py-4">
      <p className={`font-display text-lg font-semibold sm:text-xl ${valueClassName}`}>{value}</p>
      <p className="text-[11px] text-text-faint sm:text-xs">{label}</p>
    </div>
  );
}

export function HeroDetail() {
  const { slug = "" } = useParams();
  const hero = useAsync(() => getHeroBySlug(slug), [slug]);
  const { roleLabel: roleName, laneLabel: laneName } = useFilterLabels();
  const rank = useRank();
  const loaded = hero.status === "success" ? hero.data : null;
  const [balanceSnapshot, setBalanceSnapshot] = useState<{ heroId: string; changes: BalanceChange[] } | null>(null);
  const balanceHeroId = loaded?.id;
  const onBalanceLoaded = useCallback((changes: BalanceChange[]) => {
    if (balanceHeroId) setBalanceSnapshot({ heroId: balanceHeroId, changes });
  }, [balanceHeroId]);
  const coachBalance = loaded && balanceSnapshot?.heroId === loaded.id ? balanceSnapshot.changes : [];
  const [comboSnapshot, setComboSnapshot] = useState<ComboLoadSnapshot | null>(null);
  const [comboEager, setComboEager] = useState(false);
  const comboWaiter = useRef<ComboWaiter | null>(null);
  const comboRetry = useRef<(() => void) | null>(null);
  const onCombosLoaded = useCallback((heroId: string, combos: HeroComboContext[] | null, status: "success" | "error", retry: () => void) => {
    comboRetry.current = retry;
    setComboSnapshot({ heroId, combos, status });
    const waiter = comboWaiter.current;
    if (waiter?.heroId === heroId) {
      comboWaiter.current = null;
      if (status === "success" && combos !== null) waiter.resolve(combos);
      else waiter.reject(new Error(t("โหลดข้อมูล Combo ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง")));
    }
  }, []);
  const coachCombos = loaded && comboSnapshot?.heroId === loaded.id && comboSnapshot.status === "success" ? comboSnapshot.combos : null;
  useEffect(() => {
    setComboEager(false);
    comboRetry.current = null;
    if (comboWaiter.current && comboWaiter.current.heroId !== loaded?.id) {
      comboWaiter.current.reject(new Error(t("ฮีโร่เปลี่ยนระหว่างโหลดข้อมูล กรุณาลองใหม่อีกครั้ง")));
      comboWaiter.current = null;
    }
  }, [loaded?.id]);

  // SEO: title/description/canonical/breadcrumb รายฮีโร่ (ต้องเรียกก่อน early return ทั้งหมด)
  // ชื่อที่ใช้ใน title: ถ้าชื่อไทยกับชื่ออังกฤษเหมือนกัน (เช่น Airi) ใส่แค่ครั้งเดียว
  const seoName = loaded ? (loaded.nameTh && loaded.nameTh !== loaded.name ? `${loaded.nameTh} (${loaded.name})` : loaded.name) : "";
  useDocumentMeta(
    loaded
      ? {
          title: t("{seoName} — รายละเอียดฮีโร่ RoV สถิติ สกิล คู่แพ้ทาง | RoV LAB", { seoName }),
          description: t("รายละเอียดฮีโร่ {seoName} ใน RoV: สถิติ Win/Pick/Ban Rate, สกิล, จุดแข็ง-จุดอ่อน และฮีโร่ที่ชนะทาง/แพ้ทาง", { seoName }),
          path: `/heroes/${loaded.slug}`,
          breadcrumbs: [
            { name: t("หน้าแรก"), path: "/" },
            { name: t("ฮีโร่ทั้งหมด"), path: "/heroes" },
            { name: loaded.nameTh || loaded.name, path: `/heroes/${loaded.slug}` },
          ],
        }
      : null,
  );

  // บิลด์แนะนำ: โหลดครั้งเดียว ใช้ทั้งการ์ดและ Coach AI (ต้องเรียกก่อน early return)
  const builds = useHeroBuilds(loaded ? { id: loaded.id, slug: loaded.slug } : null);

  // เมื่อถามเรื่อง Combo ให้โหลด LazySection ทันทีเหมือนผู้ใช้เลื่อนไปถึงส่วนนั้น แล้วรอข้อมูลชุดเดียวกับที่การ์ดใช้
  const ensureHeroContext = useCallback(async (question: string): Promise<QuickChat[] | null> => {
    if (!loaded || !/(combo|คอมโบ)/i.test(question)) return null;
    let combos = comboSnapshot?.heroId === loaded.id && comboSnapshot.status === "success" ? comboSnapshot.combos : null;
    if (combos === null) {
      setComboEager(true);
      const pending = new Promise<HeroComboContext[]>((resolve, reject) => {
        comboWaiter.current = { heroId: loaded.id, resolve, reject };
      });
      // ถ้าเคยโหลดผิดพลาด ให้ลองคำขอเดิมอีกครั้งเมื่อ Coach ต้องใช้ข้อมูล ไม่บังคับให้ผู้ใช้ไปกด Retry ที่การ์ดเอง
      if (comboSnapshot?.heroId === loaded.id && comboSnapshot.status === "error") {
        if (!comboRetry.current) {
          comboWaiter.current = null;
          throw new Error(t("โหลดข้อมูล Combo ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง"));
        }
        comboRetry.current();
      }
      combos = await pending;
    }
    return buildHeroQuickChats(
      loaded,
      heroRoles(loaded).map((r) => roleName(r)).join(" / "),
      heroLanes(loaded).map((l) => laneName(l)).join(" / "),
      builds,
      coachBalance,
      combos,
    );
  }, [loaded, comboSnapshot, builds, coachBalance, roleName, laneName]);

  // FAB Coach AI: ลงทะเบียน Quick Chat ของฮีโร่ตัวนี้ (ยังโหลดไม่เสร็จ = ไม่แสดงปุ่ม) ต้องเรียกก่อน early return
  useCoachQuickChats(
    loaded
      ? buildHeroQuickChats(
          loaded,
          heroRoles(loaded).map((r) => roleName(r)).join(" / "),
          heroLanes(loaded).map((l) => laneName(l)).join(" / "),
          builds,
          coachBalance,
          coachCombos,
        )
      : [],
    loaded?.slug ?? "",
    ensureHeroContext,
  );

  // ปุ่ม < > ไปฮีโร่ตัวก่อนหน้า/ถัดไป ตามตัวกรองตำแหน่ง/เลนที่เลือกไว้ในหน้ารายชื่อฮีโร่ (ต้องเรียกก่อน early return)
  // คำนวณจาก slug ใน URL จึงแสดงได้ทันทีแม้ฮีโร่ตัวใหม่ยังโหลดอยู่ (กดต่อเนื่องได้)
  const neighbors = useHeroNeighbors(slug);
  const pager = neighbors ? (
    <HeroPager
      neighbors={neighbors}
      caption={[
        `${neighbors.index + 1}/${neighbors.total}`,
        neighbors.role ? roleName(neighbors.role) : null,
        neighbors.lane ? laneName(neighbors.lane) : null,
      ]
        .filter(Boolean)
        .join(" · ")}
    />
  ) : null;

  if (hero.status === "loading") {
    return (
      <div className="space-y-4">
        {pager}
        <Skeleton className="h-24" />
        <Skeleton className="h-40" />
      </div>
    );
  }
  if (hero.status === "error") return <ErrorState message={hero.message} onRetry={hero.refetch} />;
  if (hero.status === "success" && !hero.data) {
    return <EmptyState icon={Users} title={t("ไม่พบฮีโร่นี้")} description={t("ตรวจสอบลิงก์อีกครั้ง หรือกลับไปหน้ารายชื่อฮีโร่")} />;
  }
  if (hero.status !== "success" || !hero.data) return null;

  const h = hero.data;
  // ฮีโร่ที่ไปได้หลายตำแหน่ง/เลน แสดงทั้งหมด (คั่นด้วย /) ชื่อมาจาก DB (hero_roles / hero_lanes)
  const roleLabel = heroRoles(h).map((r) => roleName(r)).join(" / ");
  const laneLabel = heroLanes(h).map((l) => laneName(l)).join(" / ");

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 pb-4">
      {pager}
      <section aria-label={t("ข้อมูลฮีโร่")} className="flex items-center gap-4 rounded-xl border border-border bg-bg-surface p-3 sm:gap-5 sm:p-5">
        <div className="relative h-[4.5rem] w-[4.5rem] shrink-0 overflow-hidden rounded-xl border border-border bg-bg-raised font-display text-xl text-text-faint sm:h-24 sm:w-24 lg:h-28 lg:w-28">
          {/* รูปหลักของหน้า (ให้ตัวอักษรย่อแทนเมื่อไม่มีรูป/โหลดไม่ได้): eager เหมือนเดิม เพราะเป็นรูปแรกของหน้า */}
          <HeroIcon
            icon={h.icon}
            name={h.nameTh}
            fallback={h.name.slice(0, 2).toUpperCase()}
            eager
            className="h-full w-full rounded-xl text-2xl"
          />
          {/* ขวาล่างของรูปฮีโร่ เหมือนทุกหน้า */}
          <HeroBalanceBadge heroId={h.id} size="md" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h1 translate="no" className="max-w-full truncate font-display text-xl font-semibold sm:text-2xl lg:text-3xl">{h.nameTh}</h1>
            {h.stat.hasStats ? <Badge tier={h.stat.tier}>{h.stat.tier}</Badge> : <Badge>N/A</Badge>}
            <FavoriteButton heroSlug={h.slug} className="ml-auto bg-bg-raised" />
          </div>
          <p className="mt-1 text-xs leading-relaxed text-text-muted sm:text-sm">{t("{roleLabel} · {laneLabel} · ความยาก", { roleLabel, laneLabel })}{" "}{t(DIFFICULTY_LABEL[h.difficulty])}</p>
        </div>
      </section>

      <section aria-label={t("สถิติฮีโร่")} className="space-y-2">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <StatBlock
          label="Win Rate"
          value={h.stat.hasStats ? `${h.stat.winRate.toFixed(1)}%` : "N/A"}
          valueClassName={h.stat.hasStats ? "text-win" : ""}
        />
        <StatBlock
          label="Pick Rate"
          value={h.stat.hasStats ? `${h.stat.pickRate.toFixed(1)}%` : "N/A"}
          valueClassName={h.stat.hasStats ? "text-accent" : ""}
        />
        <StatBlock
          label="Ban Rate"
          value={h.stat.hasStats ? `${h.stat.banRate.toFixed(1)}%` : "N/A"}
          valueClassName={h.stat.hasStats ? "text-loss" : ""}
        />
      </div>
      {h.stat.hasStats ? (
        <p className="text-center text-[11px] text-text-faint">
          {rank === "pro"
            ? t("อ้างอิงจาก {getRankLabel} · ข้อมูลจาก Liquipedia", { getRankLabel: getRankLabel(rank) })
            : t("อ้างอิงจากแรงก์ {getRankLabel} · Patch {patch}", { getRankLabel: getRankLabel(rank), patch: h.stat.patch })}
        </p>
      ) : (
        <p className="text-center text-[11px] text-text-faint">{t("* ยังไม่มีข้อมูลสถิติ ({getRankLabel}) สำหรับฮีโร่นี้", { getRankLabel: getRankLabel(rank) })}</p>
      )}
      </section>

      {h.description.trim() && (
        <Card>
          <CardHeader><CardTitle>{t("เกี่ยวกับฮีโร่")}</CardTitle></CardHeader>
          <CardContent><p lang="th" className="text-sm text-text-muted">{h.description}</p></CardContent>
        </Card>
      )}

      <HeroBalance heroId={h.id} onLoaded={onBalanceLoaded} />

      {h.abilities.length > 0 && (
        <Card>
          <CardHeader><CardTitle>{t("สกิล")}</CardTitle></CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2">
            {h.abilities.map((a) => (
              <div key={a.slot + a.name} className="rounded-lg border border-border bg-bg-raised p-3">
                <div className="flex items-center gap-2">
                  {a.icon ? (
                    <img
                      src={a.icon}
                      alt={a.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 shrink-0 rounded-[50%] border border-accent object-cover sm:h-10 sm:w-10"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  ) : null}
                  <Badge className="uppercase">{a.slot}</Badge>
                  <p className="font-display text-sm font-medium">{a.name}</p>
                </div>
                <EffectTagList tags={a.effectTags ?? []} className="mt-2" />
                <p lang="th" className="mt-1.5 text-sm text-text-muted">{a.description}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <HeroBuilds hero={h} state={builds} />

      <HeroVideos slug={h.slug} name={h.nameTh} />

      {(h.strengths.length > 0 || h.weaknesses.length > 0) && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Card>
            <CardHeader className="items-center">
              <div className="flex items-center gap-2"><ThumbsUp className="h-4 w-4 text-win" /><CardTitle>{t("จุดแข็ง")}</CardTitle></div>
            </CardHeader>
            <CardContent>
              <ul className="space-y-1.5 text-sm text-text-muted">
                {h.strengths.map((s) => <li key={s}>• {s}</li>)}
              </ul>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="items-center">
              <div className="flex items-center gap-2"><ThumbsDown className="h-4 w-4 text-loss" /><CardTitle>{t("จุดอ่อน")}</CardTitle></div>
            </CardHeader>
            <CardContent>
              <ul className="space-y-1.5 text-sm text-text-muted">
                {h.weaknesses.map((s) => <li key={s}>• {s}</li>)}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}

      <StarLegend />
      {/* lg+ วางการ์ดแพ้ทาง/ชนะทางคู่กัน ลดความยาวหน้าบนจอกว้าง */}
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <Card>
          <CardHeader><CardTitle>{t("{nameTh} แพ้ทางใครบ้าง", { nameTh: h.nameTh })}</CardTitle></CardHeader>
          <CardContent><CounterList stars entries={h.counteredBy} emptyText={t("ยังไม่มีข้อมูลว่าฮีโร่นี้แพ้ทางใคร")} /></CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{t("{nameTh} ชนะทางใครได้", { nameTh: h.nameTh })}</CardTitle></CardHeader>
          <CardContent><CounterList stars entries={h.countersAgainst} emptyText={t("ยังไม่มีข้อมูลว่าฮีโร่นี้ชนะทางใคร")} /></CardContent>
        </Card>
      </div>

      <HeroCombos heroId={h.id} heroName={h.nameTh} eager={comboEager} onData={onCombosLoaded} />

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2"><MessageCircle className="h-4 w-4 text-text-faint" /><CardTitle>{t("ความคิดเห็นชุมชน")}</CardTitle></div>
        </CardHeader>
        <CardContent>
          <HeroComments heroSlug={h.slug} />
        </CardContent>
      </Card>
    </div>
  );
}
