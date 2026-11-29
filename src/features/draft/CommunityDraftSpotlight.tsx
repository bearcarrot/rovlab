import { useEffect, useMemo, useState } from "react";
import { readSupporterFlag } from "@/lib/supporter";
import { Link } from "react-router-dom";
import { ThumbsUp } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getDraftRelations, type DraftRelations } from "@/services/draft";
import { parseEffectTags } from "@/lib/effectTags";
import type { AbilitiesByHero } from "@/services/abilities";
import { parseSeries, TEAM_SIZE, type HeroKey, type SeriesFormat } from "@/features/draft/series";
import { analyzeTeam, SKEW_MIN_HEROES } from "@/features/draft/analyzeTeam";
import { estimateDraftWinProbability } from "@/features/draft/estimateDraftWinProbability";
import { findTeamGaps } from "@/features/draft/teamGaps";
import { buildKits, type KitsByHero } from "@/features/draft/skillTags";
import { DraftPreviewPanel } from "@/features/draft/DraftPreviewPanel";
import { TeamAnalysisPanel } from "@/features/draft/TeamAnalysisPanel";
import { HeroIcon } from "@/components/HeroIcon";
import { CreatorIdentity } from "@/components/CreatorIdentity";
import { cn } from "@/lib/utils";
import type { HeroSummary } from "@/types/hero";
import { locale } from "@/i18n";
import { t as tr } from "@/i18n";

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg";

const FORMAT_LABEL: Record<SeriesFormat, string> = { single: "เกมเดียว", bo3: "BO3", bo5: "BO5", bo7: "BO7" };

interface TopDraft {
  id: string;
  title: string;
  likes: number;
  format: SeriesFormat;
  author: string;
  ownerId: string;
  handle: string | null;
  avatarUrl: string | null;
  verifiedCategory: string | null;
  verifiedRank: string | null;
  rankCode: string | null;
  isSupporter: boolean;
  mine: HeroKey[];
  enemy: HeroKey[];
}

// ดราฟต์ชุมชนที่มียอดถูกใจสูงสุด: ใช้ RPC เดียวกับหน้า Draft (list_community_drafts)
// list_community_drafts คืนคอลัมน์ series เฉพาะเมื่อระบุ p_only_id เท่านั้น (แบบลิสต์คืน null)
// จึงต้องเรียก 2 ครั้ง: (1) หารายการที่ไลก์สูงสุด (2) ดึง series ของรายการนั้น
// RLS/RPC ซ่อนรายการที่ hidden อยู่แล้ว; ถ้าไม่มีรายการที่มีไลก์ ≥ 1 ให้คืน null (แสดงภาพประกอบเดิมแทน)
async function fetchTopLikedDraft(): Promise<TopDraft | null> {
  const list = await supabase.rpc("list_community_drafts", {
    p_sort: "liked",
    p_q: null,
    p_limit: 1,
    p_offset: 0,
  });
  if (list.error || !list.data?.length) return null;
  const top = list.data[0];
  const likes = Number(top.like_count ?? 0);
  if (likes < 1 || typeof top.id !== "string") return null;

  const one = await supabase.rpc("list_community_drafts", { p_only_id: top.id, p_limit: 1 });
  if (one.error || !one.data?.length) return null;
  const r = one.data[0];
  const series = parseSeries(r.series);
  const game = series?.games[0];
  if (!series || !game) return null;
  const keep = (picks: (HeroKey | null)[]) => picks.filter((h): h is HeroKey => h !== null);
  const mine = keep(game.mine.picks);
  if (mine.length === 0) return null;
  return {
    id: top.id,
    title: typeof r.title === "string" ? r.title : "",
    likes,
    format: series.format,
    author: typeof r.author_name === "string" ? r.author_name : "",
    ownerId: r.owner_id,
    handle: r.handle ?? null,
    avatarUrl: r.avatar_url ?? null,
    verifiedCategory: r.verified_category ?? null,
    verifiedRank: r.verified_rank ?? null,
    rankCode: r.rank_code ?? null,
    isSupporter: readSupporterFlag(r.is_supporter),
    mine,
    enemy: keep(game.enemy.picks),
  };
}

// แท็กสกิลของเฉพาะฮีโร่ที่อยู่ในทีม (ประมาณ 20 แถว ไม่ใช้ getAllAbilities ที่โหลดทั้งตาราง ~600 แถวพร้อมคำอธิบาย)
// สร้าง kits ด้วย buildKits ตัวเดียวกับหน้า Draft (buildKits ใช้เฉพาะ slot + effectTags จึงไม่ต้องดึง name/description)
// ล้มเหลว → null (กลับไปคำนวณจาก Role) ไม่ทำให้การ์ดหาย
async function fetchKits(heroIds: string[]): Promise<KitsByHero | null> {
  if (heroIds.length === 0) return null;
  const { data, error } = await supabase.from("hero_abilities").select("hero_id, slot, effect_tags").in("hero_id", heroIds);
  if (error || !data) return null;
  const skills: AbilitiesByHero = {};
  for (const r of data as any[]) {
    (skills[r.hero_id as string] ??= []).push({
      slot: String(r.slot ?? ""),
      name: "",
      description: "",
      effectTags: parseEffectTags(r.effect_tags).map((t) => t.name),
    });
  }
  return buildKits(skills);
}

// ไอคอนขยายตามความกว้างการ์ด (grid 5 คอลัมน์, aspect-square) แทนขนาด 32px คงที่ มือถือไม่เหลือที่ว่างขวา
// max-w-72 จำกัดไม่ให้ไอคอนใหญ่เกินไปบนจอกว้าง
// ใช้ HeroIcon ตัวเดียวกับทุกหน้า (URL เดียวกัน แคชร่วมกัน, lazy, มีตัวอักษรย่อเมื่อรูปโหลดไม่ได้)
function TeamRow({ label, slugs, bySlug }: { label: string; slugs: HeroKey[]; bySlug: Map<string, HeroSummary> }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-14 shrink-0 text-[11px] text-text-faint">{label}</span>
      <div className="grid max-w-72 flex-1 grid-cols-5 gap-1.5">
        {Array.from({ length: TEAM_SIZE }).map((_, i) => {
          const h = slugs[i] ? bySlug.get(slugs[i]) : undefined;
          return (
            <div key={i} title={h?.nameTh}>
              <HeroIcon
                icon={h?.icon}
                name={h?.nameTh ?? ""}
                fallback={h ? h.name.slice(0, 2).toUpperCase() : ""}
                decorative={!h}
                className="aspect-square h-auto w-full rounded-md"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function CommunityDraftSpotlight({ heroes }: { heroes: HeroSummary[] }) {
  const [top, setTop] = useState<TopDraft | null>(null);
  const [kits, setKits] = useState<KitsByHero | null>(null);
  const [relations, setRelations] = useState<DraftRelations>();
  const bySlug = useMemo(() => new Map(heroes.map((h) => [h.slug, h])), [heroes]);

  // โหลด relations ผ่าน service/cache ชุดเดียวกับ Draft Assistant (hero_counters + hero_synergies)
  useEffect(() => {
    let cancelled = false;
    getDraftRelations().then((data) => {
      if (!cancelled) setRelations(data);
    }).catch(() => {
      if (!cancelled) setRelations({ counters: [], synergies: [] });
    });
    return () => { cancelled = true; };
  }, []);

  // โหลดดราฟต์ก่อน แล้วจึงดึงแท็กสกิลของทีมนั้น แล้ว set พร้อมกัน การ์ดจะขึ้นครั้งเดียว ไม่กระพริบจากค่า Role เป็นค่าจากสกิล
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const d = await fetchTopLikedDraft();
      if (!d) {
        if (!cancelled) setTop(null);
        return;
      }
      const ids = [...d.mine, ...d.enemy].map((s) => bySlug.get(s)?.id).filter((id): id is string => id !== undefined);
      const k = await fetchKits(ids).catch(() => null);
      if (!cancelled) {
        setKits(k);
        setTop(d);
      }
    })().catch(() => {
      if (!cancelled) setTop(null);
    });
    return () => {
      cancelled = true;
    };
  }, [bySlug]);

  // ภาพรวมทีมของทีมฝั่งผู้สร้าง (เกมที่ 1) ใช้ analyzeTeam/findTeamGaps + kits เหมือนหน้า Draft และแสดงผ่าน TeamGaps + TeamMeters ตัวเดียวกัน
  // (แต้มช่วงเกมมาจาก h.phase ที่ฝังอยู่ในรายชื่อฮีโร่แล้ว ไม่มี request เพิ่ม)
  // ถ้าหาฮีโร่บางตัวไม่เจอในรายชื่อ จะไม่แสดงสถิติ (แทนที่จะคำนวณผิด)
  const teamStats = useMemo(() => {
    if (!top) return null;
    const picked = top.mine.map((s) => bySlug.get(s));
    const mineHeroes = picked.filter((h): h is HeroSummary => h !== undefined);
    if (mineHeroes.length === 0 || mineHeroes.length < picked.length) return null;
    const enemyPicked = top.enemy.map((s) => bySlug.get(s));
    const enemyHeroes = enemyPicked.filter((h): h is HeroSummary => h !== undefined);
    if (enemyHeroes.length < enemyPicked.length) return null;
    const analysis = analyzeTeam(mineHeroes, kits ?? undefined);
    const enemyAnalysis = analyzeTeam(enemyHeroes, kits ?? undefined);
    // ระบุว่า "ขาด" เฉพาะทีมครบ 5 ตัว ทีมที่ยังไม่ครบจะขาดอยู่แล้วโดยธรรมชาติ
    const full = mineHeroes.length >= TEAM_SIZE;
    const gaps = full ? findTeamGaps(analysis, mineHeroes, kits ?? undefined) : [];
    // ใช้ข้อมูล Counter/Synergy จาก service และ cache เดียวกับ Draft Assistant
    const winProbability = estimateDraftWinProbability(
      Array.from({ length: TEAM_SIZE }, (_, i) => mineHeroes[i] ?? null),
      Array.from({ length: TEAM_SIZE }, (_, i) => enemyHeroes[i] ?? null),
      relations
    );
    return { analysis, enemyAnalysis, gaps, full, winProbability };
  }, [top, kits, bySlug, relations]);

  // ยังโหลดอยู่ / ไม่มีดราฟต์ที่มียอดถูกใจ / error → ภาพประกอบเดิม (ไม่โชว์เลข 0 หรือกล่องว่าง)
  if (!top) return <DraftPreviewPanel />;

  return (
    <section className="flex flex-col gap-3 rounded-card border border-border bg-bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-accent">{tr("ดราฟต์ยอดนิยมจากชุมชน")}</p>
        <span className="flex items-center gap-1 text-xs text-text-muted">
          <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
          <span aria-label={tr("{likes} ถูกใจ", { likes: top.likes })}>{top.likes.toLocaleString(locale)}</span>
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <Link to={`/draft/${top.id}`} className={cn("truncate font-display text-sm font-medium hover:text-accent", FOCUS)}>{top.title || tr("ดราฟต์ไม่มีชื่อ")}</Link>
          <p className="truncate text-[11px] text-text-faint">{tr(FORMAT_LABEL[top.format])} {" "}{tr("· เกมที่ 1")}</p>
        </div>
        <CreatorIdentity userId={top.ownerId} handle={top.handle} name={top.author} avatarUrl={top.avatarUrl} verifiedCategory={top.verifiedCategory} isSupporter={top.isSupporter} verifiedRank={top.verifiedRank} rankCode={top.rankCode} compact />
      </div>
      <div className="space-y-2">
        <TeamRow label={tr("ทีมเรา")} slugs={top.mine} bySlug={bySlug} />
        {top.enemy.length > 0 && <TeamRow label={tr("ทีมศัตรู")} slugs={top.enemy} bySlug={bySlug} />}
      </div>
      {teamStats && (
        <div className="border-t border-border pt-3">
          <p className="mb-2 text-xs font-medium text-text-muted">{tr("ภาพรวมทีม")}</p>
          <TeamAnalysisPanel
            analysis={teamStats.analysis}
            gaps={teamStats.gaps}
            showGaps={teamStats.full}
            enemy={teamStats.enemyAnalysis.filledSlots >= SKEW_MIN_HEROES ? teamStats.enemyAnalysis : undefined}
            winProbability={teamStats.winProbability}
          />
        </div>
      )}
    </section>
  );
}
