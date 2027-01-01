import { Fragment, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Bookmark, ChevronDown, ChevronUp, FilePlus2, HelpCircle, Link2, Swords, Users } from "lucide-react";
import { getHeroes } from "@/services/heroes";
import { getProfile } from "@/services/profile";
import { getDraftRelations } from "@/services/draft";
import { getAllAbilities } from "@/services/abilities";
import { saveDraft, type MyDraft } from "@/services/draftSeries";
import { useAsync } from "@/hooks/useAsync";
import { useAuth } from "@/features/auth/AuthContext";
import { withNext } from "@/features/auth/nav";
import { useToast } from "@/components/ui/toast";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { useCoachQuickChats, type QuickChat } from "@/features/coach/CoachChatContext";
import { TeamSlots } from "@/features/draft/TeamSlots";
import { TeamAnalysisPanel } from "@/features/draft/TeamAnalysisPanel";
import { estimateDraftWinProbability } from "@/features/draft/estimateDraftWinProbability";
import { RecommendedPickCard } from "@/features/draft/RecommendedPickCard";
import { HeroPickButton } from "@/features/draft/HeroPickButton";
import { CustomTierPicker, useDraftTierSource } from "@/features/draft/DraftTierSource";
import { DraftDataSourcePicker, MineNotice, useDraftDataSources } from "@/features/draft/DraftDataSource";
import { hasComboForTeam, hasCounterForEnemies, resolveRelations, SOURCE_OPTIONS, type DraftSource } from "@/features/draft/draftSources";
import type { CustomTierMap } from "@/features/draft/customTier";
import { DraftShareBar } from "@/features/draft/DraftShareBar";
import { DraftLinkShare } from "@/features/draft/DraftLinkShare";
import { DraftOnboarding, useDraftOnboarding } from "@/features/draft/DraftOnboarding";
import {
  analyzeTeam,
  describeDraft,
  getDraftMode,
  recommendPicks,
  SKEW_MIN_HEROES,
  type DraftMode,
  type Recommendation,
} from "@/features/draft/analyzeTeam";
import { splitRecs } from "@/features/draft/splitRecs";
import { findTeamGaps } from "@/features/draft/teamGaps";
import { buildDraftContext, buildPickContext } from "@/features/draft/coachContext";
import { buildKits } from "@/features/draft/skillTags";
import { useDraftSession } from "@/features/draft/useDraftSession";
import {
  MAX_BANS,
  getAvailableHeroes,
  getCurrentGameTaken,
  getGlobalRestrictedHeroes,
  isGlobalRuleActive,
  type TeamKey,
} from "@/features/draft/series";
import { collectLanes, filterByMissingLanes, getMissingLanes } from "@/features/draft/laneCoverage";
import { SeriesBar } from "@/features/draft/SeriesBar";
import { GlobalRestrictionPanel, type RestrictedByGame } from "@/features/draft/GlobalRestrictionPanel";
import { BanRow } from "@/features/draft/BanRow";
import { CompetitivePanel, TeamTurnBar, TurnCountdown, useTurnCountdown } from "@/features/draft/CompetitivePanel";
import { getCurrentTurn, isTurnAllowed, turnSeconds, turnTarget } from "@/features/draft/competitive";
import { RankPanel } from "@/features/draft/RankPanel";
import { FirstPickPanel } from "@/features/draft/FirstPickPanel";
import { ModeSwitch } from "@/features/draft/ModeSwitch";
import { RANK_BANS, RANK_BANS_PER_TEAM, getRankTurn, rankAiTurn } from "@/features/draft/rank";
import { AiOpponentPanel } from "@/features/draft/AiOpponentPanel";
import { useBanSuggestions } from "@/features/draft/useBanSuggestions";
import { usePersistedState } from "@/hooks/usePersistedState";
import { useFavorites } from "@/hooks/useFavorites";
import { SaveDraftDialog, type SaveDraftValues } from "@/features/draft/SaveDraftDialog";
import { MyDrafts } from "@/features/draft/MyDrafts";
import { CommunityDrafts } from "@/features/draft/CommunityDrafts";
import { shortIdToUuid } from "@/features/share/shareId";
import { Modal } from "@/features/community/Modal";
import { confirmDialog } from "@/features/community/confirm";
import { HeroFilterBar, useHeroFilters } from "@/features/heroes/HeroFilterBar";
import { Chip, useFilterLabels } from "@/features/heroes/HeroFilters";
import { SearchField } from "@/components/ui/search-field";
import { heroLanes } from "@/lib/heroPositions";
import { heroMatchesQuery, heroQueryScore, sortHeroesByQueryMatch } from "@/lib/heroSearch";
import type { HeroLane, HeroSummary } from "@/types/hero";
import { t as tr } from "@/i18n";

type Tab = "editor" | "my" | "community";
// ช่อง Pick (เดิม) หรือโหมดเลือกฮีโร่เพื่อแบน (เฉพาะโหมดซีรีส์)
type Active = { team: TeamKey; kind: "pick"; index: number } | { team: TeamKey; kind: "ban" };

const MODE_TEXT: Record<DraftMode, string> = {
  firstPick: "ยังไม่เห็นทีมศัตรู: เน้นตัวที่เก่งในแพตช์นี้และโดนเคาน์เตอร์ยาก",
  counter: "เน้นตัวชนะทางศัตรู คอมโบกับทีม และจุดที่ทีมขาด",
  composition: "เน้นจุดที่ทีมขาดและคอมโบกับทีม",
};

// จำนวนสูงสุดของรายการคอมโบ/ชนะทางที่แสดงแยก (รายการภาพรวมยังแสดง 5 อันดับแรก)
const RELATION_LIMIT = 6;

// จำนวนฮีโร่ที่แนะนำสูงสุดที่จะมีปุ่ม "ถามเรื่อง ..." ใน FAB Coach AI (เรียงตามภาพรวม แล้วชนะทาง แล้วคอมโบ)
const PICK_CHAT_LIMIT = 5;

const draftPrompt = () =>
  tr("ประเมินดราฟต์นี้เป็นข้อๆ ไม่เกิน 6 ข้อ สั้นกระชับ: 1) จุดแข็งของทีมเรา 2) จุดที่ทีมยังขาด ") +
  tr("3) คอมโบของสกิลในทีมเรา (อ้างชื่อสกิลจริงจาก heroes[].skills และใช้ teamCombos ถ้ามี) ") +
  tr("4) สกิลศัตรูที่อันตรายที่สุดและวิธีหลบ/ตัดจังหวะด้วยสกิลของเรา (ใช้ matchups ถ้ามี) 5) แผนเล่นช่วงต้น-กลาง-ท้ายเกม ") +
  tr("ถ้ามี series.bans หรือ series.globalBpUsed ให้ถือว่าฮีโร่เหล่านั้นถูกแบน/ใช้ไปแล้ว ห้ามแนะนำให้เลือก ") +
  tr("ใช้เฉพาะข้อมูลที่ให้ ห้ามแต่งสกิลหรือตัวเลขที่ไม่มีในข้อมูล ถ้าข้อมูลไม่พอให้บอกตรงๆ");

// prompt ถาม Coach AI เรื่องฮีโร่ที่ระบบแนะนำตัวหนึ่ง (เดิมอยู่ในปุ่มบนการ์ดแนะนำ)
const pickPrompt = (name: string) =>
  tr("ตอบเป็นข้อๆ ไม่เกิน 6 ข้อ สั้นกระชับ เรื่องการเลือก {name} ในดราฟต์นี้: ", { name }) +
  tr("1) ควรใช้สกิลไหนก่อน/หลัง และใช้ตอนไหน (อ้างชื่อสกิลจริงจาก heroes[].skills) ") +
  tr("2) ถ้ามี combos: อธิบายว่าสกิลของสองตัวเสริมกันยังไง (ใช้ข้อความ reason ถ้ามี และสกิลจริงประกอบ) ") +
  tr("3) ถ้ามี counters: direction=wins ให้บอกว่าศัตรูมีสกิลไหนที่ต้องหลบหรือตัดจังหวะ และเราใช้สกิลไหนสู้; ") +
  tr("direction=loses ให้บอกวิธีลดความเสียบเปรียบ ") +
  tr("4) จุดที่ต้องระวัง ") +
  tr("ใช้เฉพาะข้อมูลที่ให้ ห้ามแต่งสกิลหรือตัวเลขที่ไม่มีในข้อมูล ถ้าข้อมูลสกิลไม่พอให้บอกตรงๆ");

const TEAM_LABEL: Record<TeamKey, string> = { mine: "ทีมของคุณ", enemy: "ทีมศัตรู" };
const sourceLabel = (s: DraftSource) => tr(SOURCE_OPTIONS.find((o) => o.value === s)?.label ?? s);

function PickSection({
  icon,
  title,
  hint,
  recs,
  heroes,
  customTiers,
  onPick,
}: {
  icon: React.ReactNode;
  title: string;
  hint: string;
  recs: Recommendation[];
  heroes: HeroSummary[];
  customTiers: CustomTierMap | null;
  onPick: (hero: HeroSummary) => void;
}) {
  return (
    <section>
      <div className="mb-1 flex items-center gap-2">
        {icon}
        <h2 className="font-display text-base font-semibold">{title}</h2>
      </div>
      <p className="mb-2 text-xs text-text-muted">{hint}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {recs.map((r) => (
          <RecommendedPickCard key={r.hero.id} rec={r} heroes={heroes} customTiers={customTiers} onPick={() => onPick(r.hero)} />
        ))}
      </div>
    </section>
  );
}

export function DraftAssistant() {
  const heroesQ = useAsync(() => getHeroes(), []);
  // ข้อมูล counter/synergy: โหลดไม่ได้ก็ไม่เป็นไร ระบบแนะนำยังทำงานด้วยสถิติ + คอมโพสิชัน
  const relQ = useAsync(() => getDraftRelations(), []);
  // สกิลของฮีโร่ทั้งหมด: ให้ Coach AI อธิบายการใช้สกิล/คอมโบ/วิธีแก้ทางจากข้อมูลจริง (โหลดไม่ได้ = AI เห็นแค่ชื่อฮีโร่)
  // และใช้แท็กชนิดสกิล (ฟีล/โล่/บัฟ) ประเมินว่าทีมขาดอะไร
  const skillsQ = useAsync(() => getAllAbilities(), []);

  // สถานะดราฟต์ทั้งซีรีส์ (เกม/แบน/พิค) เก็บใน sessionStorage: ไม่หายเมื่อรีเฟรชหรือพาไปล็อกอิน
  const ds = useDraftSession();
  const { user } = useAuth();
  const { favoriteSlugs } = useFavorites();
  // เทียร์ที่แสดงในกริดเลือก/การ์ดแนะนำ: สถิติ (ค่าเริ่มต้น) หรือ Tier List ของทีมที่ผู้ใช้เลือก (เปลี่ยนเฉพาะป้าย ไม่กระทบคะแนนแนะนำ)
  const tierSource = useDraftTierSource();
  // ข้อมูล Counter / Combo: แนะนำ (ของระบบ) หรือ ของฉัน (ของบัญชีนี้เท่านั้น) — เลือกแยกกัน ไม่แตะดราฟต์หรือ Tier List
  const sources = useDraftDataSources();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // /draft/<id> = ลิงก์แชร์ของ Community Draft: เปิดแท็บ Community พร้อมหน้าต่างดู Draft นั้นทันที
  const { shareId } = useParams();
  const sharedUuid = useMemo(() => (shareId ? shortIdToUuid(shareId) : null), [shareId]);
  const rawTab = params.get("tab");
  const tab: Tab = shareId ? "community" : rawTab === "my" ? "my" : rawTab === "community" ? "community" : "editor";
  // เปลี่ยนแท็บด้วยมือ = ออกจากลิงก์แชร์ กลับ /draft
  const setTab = (t: Tab) => navigate(t === "editor" ? "/draft" : `/draft?tab=${t}`);

  const [active, setActive] = useState<Active | null>({ team: "mine", kind: "pick", index: 0 });
  const [completedEditMode, setCompletedEditMode] = useState(false);
  // โหมดจับเวลาการแข่งขัน (ลำดับ Ban/Pick + นับถอยหลัง): เปิด/ปิดได้ ปิด = ใช้งานแบบอิสระเหมือนเดิม; ตาปัจจุบันคำนวณจากแบน/พิคที่มีอยู่ ไม่เก็บซ้ำ
  const [comp, setComp] = usePersistedState<{ on: boolean; first: TeamKey }>("rovlab:draft:competitive", { on: false, first: "mine" });
  const [epoch, setEpoch] = useState(0); // เพิ่มเมื่อเริ่ม/โหลด Draft ใหม่ เพื่อรีเซ็ตนับถอยหลัง
  // โหมดแรงค์ (Single Game แบบ Ranked): แบนทีมละ 5 (รวม 10) แล้วเลือก 1-2-2-2-2-1 — แยกจากโหมดการแข่งขัน ไม่แตะ series/competitive.ts
  // เก็บแค่ธง UI (sessionStorage เหมือน session) ไม่เปลี่ยนรูปแบบข้อมูลที่บันทึก: ใช้ได้เฉพาะเมื่อ series เป็น single เท่านั้น
  // จึงไม่มีทางตีความ Draft การแข่งขัน (BO3/5/7) ที่โหลดมาเป็นแรงค์โดยไม่ตั้งใจ
  const [rankOn, setRankOn] = usePersistedState<boolean>("rovlab:draft:rank:v2", true);
  // Optional display-only filter for ranked recommendations; the draft and recommendation scoring stay unchanged.
  const [preferredLaneFilterOn, setPreferredLaneFilterOn] = useState(false);
  const [rankBanSkipped, setRankBanSkipped] = usePersistedState<Record<number, boolean>>("rovlab:draft:rank:ban-skipped", {});
  const skipRankBan = !!rankBanSkipped[ds.gameNumber];
  const rank = rankOn && ds.series.format === "single";
  // Load the signed-in player's existing preferred lanes only in ranked mode; no new profile field or write is needed.
  const profileQ = useAsync(
    () => (rank && user ? getProfile(user.id) : Promise.resolve(null)),
    [user?.id, rank]
  );
  const preferredLanes = profileQ.status === "success" ? profileQ.data?.preferredLanes ?? [] : [];
  // แรงค์ไม่ใช้โหมดจับเวลาการแข่งขัน
  useEffect(() => {
    if (rank && comp.on) setComp({ ...comp, on: false });
  }, [rank, comp, setComp]);
  const [query, setQuery] = useState("");
  // ให้ช่องค้นหาตอบสนองทันที ส่วนกริดฮีโร่ (~100+ ใบ) กรองตามค่าที่ตามหลังเล็กน้อย
  const deferredQuery = useDeferredValue(query);
  // พับ/ขยายกริดฮีโร่ (ช่องค้นหาและตัวกรองยังแสดงอยู่) — แค่สถานะ UI ชั่วคราว ไม่เก็บถาวร
  const [gridOpen, setGridOpen] = useState(true);
  // คำตอบ Coach AI ล่าสุดของปุ่มประเมินดราฟต์ (ใช้ใส่ในรูปแชร์เมื่อผู้ใช้เลือก)
  const [coachText, setCoachText] = useState("");
  const [saveOpen, setSaveOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loginNotice, setLoginNotice] = useState(false);
  const filters = useHeroFilters();
  const { laneLabel, roleLabel } = useFilterLabels();
  // คู่มือใช้งานครั้งแรก: เปิดอัตโนมัติเมื่อ editor พร้อม (โหลดฮีโร่เสร็จ) และยังไม่เคยดู / เปิดซ้ำได้จากปุ่ม "วิธีใช้งาน"
  const onboarding = useDraftOnboarding(tab === "editor" && heroesQ.status === "success");

  // ลิงก์ /draft/<id> ที่ id เสีย → กลับหน้าปกติพร้อมแจ้งผู้ใช้
  useEffect(() => {
    if (shareId && !sharedUuid) {
      toast.error(tr("ลิงก์ Draft ไม่ถูกต้อง"));
      navigate("/draft", { replace: true });
    }
  }, [shareId, sharedUuid, navigate, toast]);

  // useAsync คืน object ใหม่ทุกเรนเดอร์ และ .data มีเฉพาะสถานะ success: ดึงค่าออกมาในที่ที่ narrow แล้ว แล้วใช้ค่านั้นเป็น dependency
  const heroesData = heroesQ.status === "success" ? heroesQ.data : undefined;
  const heroes = useMemo(() => heroesData ?? [], [heroesData]);
  const bySlug = useMemo(() => new Map(heroes.map((h) => [h.slug, h])), [heroes]);
  const officialRelations = relQ.status === "success" ? relQ.data : undefined;
  // ครึ่ง counter / ครึ่ง synergy เลือกแหล่งแยกกัน; ของฉันที่ว่างก็ใช้ว่างตามนั้น ไม่ย้อนไปใช้ข้อมูลระบบ
  const relations = useMemo(
    () =>
      resolveRelations({
        official: officialRelations,
        counterSource: sources.counterSource,
        comboSource: sources.comboSource,
        myCounters: sources.counters.data,
        myCombos: sources.combos.data,
      }),
    [officialRelations, sources.counterSource, sources.comboSource, sources.counters.data, sources.combos.data]
  );
  const skillsData = skillsQ.status === "success" ? skillsQ.data : undefined;
  const skills = useMemo(() => skillsData ?? {}, [skillsData]);
  // ความสามารถของฮีโร่จากแท็กสกิลในเกม (ยังไม่นำเข้าแท็ก = ว่าง ระบบทำงานเหมือนเดิม)
  const kits = useMemo(() => buildKits(skills), [skills]);

  // ทีมของเกมที่เปิดอยู่ (ช่องว่าง = null) — ส่วนวิเคราะห์ด้านล่างใช้ค่าชุดนี้เหมือนเดิมทุกอย่าง
  const myTeam = useMemo(
    () => ds.game.mine.picks.map((s) => (s ? bySlug.get(s) ?? null : null)),
    [ds.game.mine.picks, bySlug]
  );
  const enemyTeam = useMemo(
    () => ds.game.enemy.picks.map((s) => (s ? bySlug.get(s) ?? null : null)),
    [ds.game.enemy.picks, bySlug]
  );
  const seriesMode = ds.series.format !== "single";

  // ช่องที่มี slug แต่หาฮีโร่ไม่เจอ (ถูกเปลี่ยนชื่อ/ลบออกจากระบบ): ช่องจะดูเหมือนว่างแต่ slug ยังค้างและถูกบันทึกกลับไป
  // (ไม่ได้บล็อกฮีโร่ตัวไหน เพราะตัวนั้นไม่อยู่ในพูลอยู่แล้ว)
  const unknownPickCount = useMemo(() => {
    if (heroes.length === 0) return 0;
    return [...ds.game.mine.picks, ...ds.game.enemy.picks].filter((s) => !!s && !bySlug.has(s)).length;
  }, [heroes.length, ds.game.mine.picks, ds.game.enemy.picks, bySlug]);

  const analysis = useMemo(() => analyzeTeam(myTeam, kits), [myTeam, kits]);
  // ผลวิเคราะห์ทีมศัตรู ใช้เทียบในมิเตอร์ — แสดงเมื่อศัตรูมีอย่างน้อย SKEW_MIN_HEROES ตัว (น้อยกว่านั้นเทียบแล้วจะให้ภาพผิด)
  const enemyAnalysis = useMemo(() => analyzeTeam(enemyTeam, kits), [enemyTeam, kits]);
  // จุดที่ทีมยังขาด (แสดงเหนือแถบ meter) — เกณฑ์เดียวกับที่ระบบแนะนำใช้เติมจุดอ่อน
  const gaps = useMemo(() => findTeamGaps(analysis, myTeam, kits), [analysis, myTeam, kits]);
  const mode = getDraftMode(myTeam, enemyTeam);

  const mineList = useMemo(() => myTeam.filter((h): h is HeroSummary => h !== null), [myTeam]);
  const enemyList = useMemo(() => enemyTeam.filter((h): h is HeroSummary => h !== null), [enemyTeam]);

  // Global Ban Pick: ฮีโร่ที่ "ทีมนั้น" เคย Pick ในเกมก่อนหน้า แยกเป็นแถวต่อเกม (แยกทีม, แบนไม่นับ)
  const restricted = useMemo(() => {
    const rows = (team: TeamKey): RestrictedByGame[] =>
      ds.series.games
        .filter((g) => g.gameNumber < ds.gameNumber)
        .map((g) => ({
          gameNumber: g.gameNumber,
          heroes: g[team].picks.map((s) => (s ? bySlug.get(s) : undefined)).filter((h): h is HeroSummary => !!h),
        }));
    return { mine: rows("mine"), enemy: rows("enemy") };
  }, [ds.series, ds.gameNumber, bySlug]);

  // พูลที่ระบบแนะนำใช้: ตัดตัวที่ถูกใช้/แบนในเกมนี้ และตัวที่ทีมเราถูกห้ามซ้ำ แล้วค่อยคำนวณคำแนะนำ
  const minePool = useMemo(
    () => getAvailableHeroes({ heroes, series: ds.series, gameNumber: ds.gameNumber, team: "mine" }),
    [heroes, ds.series, ds.gameNumber]
  );

  // คำนวณทุกตัวครั้งเดียว แล้วแยกเป็น: ภาพรวม 5 อันดับ / คอมโบ / ชนะทาง
  // (คอมโบ/ชนะทางต้องไม่ถูกตัดด้วยอันดับ 5 เพราะคะแนนเติมจุดที่ขาดของตัวอื่นอาจสูงกว่า)
  const rawRecs = useMemo(
    () =>
      minePool.length
        ? recommendPicks(myTeam, minePool, { enemyTeam, relations, kits, favoriteSlugs, limit: minePool.length })
        : [],
    [myTeam, enemyTeam, minePool, relations, kits, favoriteSlugs]
  );
  // ระบบแนะนำรู้เลน: เลนที่ทีมเรามีฮีโร่ครอบแล้วจะไม่แนะนำตัวเลนเดียวกันอีก (เช่น มี Dolia ที่ Roaming แล้ว ไม่แนะนำ Thane ที่ Roaming)
  // ให้แนะนำเฉพาะตัวที่เล่นเลนที่ยังขาดได้ — ใช้กับทุกรายการแนะนำ (ภาพรวม / ชนะทาง / คอมโบ)
  const missingLanes = useMemo(
    () =>
      mineList.length === 0
        ? []
        : getMissingLanes(
            mineList.map((h) => heroLanes(h) as string[]),
            collectLanes(heroes.map((h) => heroLanes(h) as string[]))
          ),
    [mineList, heroes]
  );
  const allRecs = useMemo(
    () => filterByMissingLanes(rawRecs, (r) => heroLanes(r.hero) as string[], missingLanes),
    [rawRecs, missingLanes]
  );
  // `recs` (5 อันดับรวม ไม่ตัดซ้ำ) ยังใช้กับรูปแชร์และปุ่ม Coach AI
  const recs = useMemo(() => allRecs.slice(0, 5), [allRecs]);
  // ที่แสดงบนหน้า: ฮีโร่หนึ่งตัวอยู่หมวดเดียว ชนะทาง > คอมโบ > ภาพรวม
  const {
    counter: counterRecs,
    synergy: synergyRecs,
    overall: overallRecs,
  } = useMemo(() => splitRecs(allRecs, RELATION_LIMIT, 5), [allRecs]);
  // กรองตามตัวกรอง Role/เลนของกริดฮีโร่ (filters.match ตัวเดียวกัน) เฉพาะรายการที่ "แสดงบนหน้า": กรองก่อนแยกหมวดให้ยังได้ตัวที่ตรงเต็มโควตา
  // ไม่ตั้งตัวกรอง = ใช้ผลเดิมตรงๆ; ตัวแปรด้านบน (allRecs/recs/counterRecs/synergyRecs) ไม่ถูกแตะ จึงไม่กระทบ Coach AI / รูปแชร์ / AI
  const filterOn = filters.role !== null || filters.lane !== null || filters.phase !== null;
  const preferredLaneFilterActive = rank && preferredLaneFilterOn && preferredLanes.length > 0;
  const recommendationFilterOn = filterOn || preferredLaneFilterActive;
  const shown = useMemo(
    () =>
      recommendationFilterOn
        ? splitRecs(
            allRecs.filter(
              (r) =>
                (!filterOn || filters.match(r.hero)) &&
                (!preferredLaneFilterActive || heroLanes(r.hero).some((lane) => preferredLanes.includes(lane)))
            ),
            RELATION_LIMIT,
            5
          )
        : { counter: counterRecs, synergy: synergyRecs, overall: overallRecs },
    [recommendationFilterOn, filterOn, filters.match, preferredLaneFilterActive, preferredLanes, allRecs, counterRecs, synergyRecs, overallRecs]
  );

  // ข้อมูลสกิล หรือคู่เคาน์เตอร์/คอมโบ ว่างทั้งที่โหลดเสร็จแล้ว (โหลดไม่ได้ หรือยังไม่ได้นำเข้า) → บอกผู้ใช้ว่าคำแนะนำอาจไม่ครบ
  // (service ทั้งสองไม่ throw เมื่อโหลดพลาด จึงตรวจจากข้อมูลที่ว่างแทนสถานะ error)
  // เช็คความว่างของข้อมูลระบบเฉพาะเมื่อใช้ข้อมูลระบบทั้งสองครึ่ง (ครึ่งที่เป็นของฉันมีข้อความแจ้งของตัวเองในส่วนนั้น)
  const bothOfficial = sources.counterSource === "recommended" && sources.comboSource === "recommended";
  const dataThin =
    skillsQ.status === "success" &&
    relQ.status === "success" &&
    (Object.keys(skills).length === 0 ||
      (bothOfficial && officialRelations !== undefined && officialRelations.counters.length === 0 && officialRelations.synergies.length === 0));

  const draftCtx = useMemo(
    () => ({
      mine: myTeam.map((h) => h?.nameTh ?? null),
      enemy: enemyTeam.map((h) => h?.nameTh ?? null),
    }),
    [myTeam, enemyTeam]
  );
  // เปลี่ยนทีมที่เลือก = ดราฟต์เปลี่ยน: ล้างบทสนทนาใน FAB (resetKey) และล้างคำตอบที่เคยใส่ในรูปแชร์
  const draftKey = JSON.stringify(draftCtx);
  useEffect(() => {
    setCoachText("");
  }, [draftKey]);
  // คอมโบในทีมเรา + เคาน์เตอร์ข้ามทีมพร้อมข้อความกลไก: Coach AI อ้างอิงเฉพาะข้อมูลที่ส่งไป จึงต้องส่งไปด้วย
  const relationCtx = useMemo(() => describeDraft(myTeam, enemyTeam, relations), [myTeam, enemyTeam, relations]);

  // โหมดซีรีส์/แรงค์: บอก Coach AI ว่าใครถูกแบน และใครถูกใช้ไปแล้วตามกฎ Global BP (โหมดเกมเดียวปกติไม่ส่ง context เปลี่ยนไปจากเดิม)
  const seriesCtx = useMemo(() => {
    if (!seriesMode && !rank) return {};
    const names = (slugs: string[]) => slugs.map((s) => bySlug.get(s)?.nameTh).filter((n): n is string => !!n);
    const globalBp = isGlobalRuleActive(ds.series, ds.gameNumber);
    return {
      series: {
        game: ds.gameNumber,
        bans: { mine: names(ds.game.mine.bans), enemy: names(ds.game.enemy.bans) },
        ...(globalBp
          ? {
              globalBpUsed: {
                mine: restricted.mine.flatMap((r) => r.heroes.map((h) => h.nameTh)),
                enemy: restricted.enemy.flatMap((r) => r.heroes.map((h) => h.nameTh)),
              },
            }
          : {}),
      },
    };
  }, [seriesMode, rank, bySlug, ds.series, ds.gameNumber, ds.game.mine.bans, ds.game.enemy.bans, restricted]);

  // context ของปุ่มประเมินดราฟต์: ข้อมูลภาพรวม + สกิลของทุกตัวที่เลือกไว้ (ย่อให้พอดีเพดาน 8000 ตัวอักษรของ edge function)
  const draftCoachCtx = useMemo(
    () =>
      buildDraftContext(
        { ...draftCtx, analysis, ...relationCtx, ...seriesCtx },
        { mine: mineList, enemies: enemyList, skills }
      ),
    [draftCtx, analysis, relationCtx, seriesCtx, mineList, enemyList, skills]
  );

  // พูลของตัวเลือกฮีโร่: pick = ไม่ซ้ำในเกมนี้ + ไม่ผิดกฎ Global BP ของทีมที่กำลังเลือก
  // ban = ไม่ซ้ำในเกมนี้ + ตัดตัวที่ "ทีมตรงข้าม" ใช้ไปแล้วในเกมก่อนหน้า (Global BP: ทีมนั้นเลือกซ้ำไม่ได้อยู่แล้ว จึงไม่ต้องแบนซ้ำ)
  const takenNow = useMemo(() => getCurrentGameTaken(ds.game), [ds.game]);
  const activePool = useMemo(() => {
    if (!active) return heroes;
    if (active.kind === "ban") {
      const opponent: TeamKey = active.team === "mine" ? "enemy" : "mine";
      const opponentUsed = getGlobalRestrictedHeroes({ series: ds.series, gameNumber: ds.gameNumber, team: opponent });
      return heroes.filter((h) => !takenNow.has(h.slug) && !opponentUsed.has(h.slug));
    }
    return getAvailableHeroes({ heroes, series: ds.series, gameNumber: ds.gameNumber, team: active.team });
  }, [active, heroes, takenNow, ds.series, ds.gameNumber]);
  const filteredPool = useMemo(() => {
    const list = activePool.filter((h) => filters.match(h) && heroMatchesQuery(h, deferredQuery));
    const ranked = sortHeroesByQueryMatch(list, deferredQuery);
    // During ranked bans, ban rate only breaks ties between equally relevant search matches.
    if (rank && active?.kind === "ban") {
      return ranked
        .map((hero, index) => ({ hero, index }))
        .sort((a, b) =>
          heroQueryScore(a.hero, deferredQuery) - heroQueryScore(b.hero, deferredQuery) ||
          b.hero.stat.banRate - a.hero.stat.banRate ||
          b.hero.stat.pickRate - a.hero.stat.pickRate ||
          a.index - b.index
        )
        .map(({ hero }) => hero);
    }
    return ranked;
  }, [activePool, filters.match, deferredQuery, active, rank]);

  // สิทธิ์แบนที่เสียไปเพราะหมดเวลา แยกตามเกม (ล้างเมื่อเริ่ม/โหลด Draft ใหม่ หรือรีเซ็ตเกม/ซีรีส์)
  const [skips, setSkips] = usePersistedState<Record<number, { mine: number; enemy: number }>>("rovlab:draft:ban-skips", {});
  const forfeited = skips[ds.gameNumber];
  const turn = useMemo(() => getCurrentTurn(ds.game, comp.first, forfeited), [ds.game, comp.first, forfeited]);
  // แรงค์: ตาปัจจุบันคำนวณจากแบน/พิคที่มีอยู่ (ไม่เก็บซ้ำ) จึงถูกต้องหลัง Undo/Redo/Reset เสมอ; AI เห็นเฉพาะตา Pick (ช่วงแบน = null)
  const rankTurn = useMemo(() => (rank ? getRankTurn(ds.game, comp.first, skipRankBan) : null), [rank, ds.game, comp.first, skipRankBan]);
  const aiTurn = useMemo(() => (rank ? rankAiTurn(rankTurn) : turn), [rank, rankTurn, turn]);
  // ตาแบนที่ผู้ใช้แบนได้จริง: ใช้แสดงฮีโร่แนะนำแบนใต้ปุ่ม [+ แบน] ของทีมเรา (คำนวณเมื่อกดปุ่มเท่านั้น)
  const suggestBanTurn = rank
    ? rankTurn?.kind === "ban" && ds.game.mine.bans.length < RANK_BANS_PER_TEAM ? { phase: 1 as const } : null
    : turn?.kind === "ban" && turn.team === "mine" ? { phase: turn.phase as 1 | 3 } : null;
  const banSuggest = useBanSuggestions({ ds, heroes, bySlug, relations, kits, epoch, target: suggestBanTurn });
  // โหมดแข่งขัน: ให้ช่องที่กำลังเลือก/แบนตามตาปัจจุบันเสมอ (ไม่เลือก/แบนแทนผู้ใช้ — แค่ชี้ให้ถูกทีม)
  useEffect(() => {
    if (!comp.on) return;
    setActive(turn ? turnTarget(ds.game, turn) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comp.on, turn?.index, turn?.team, ds.gameNumber, ds.game]);
  // แรงค์: ชี้ช่องตามตาปัจจุบัน — ช่วงแบนทีมละ 5: คงแถวแบนที่ผู้ใช้เลือกไว้ถ้ายังไม่เต็ม ไม่งั้นไปทีมที่ยังแบนไม่ครบ;
  // ช่วง Pick = ช่องว่างแรกของทีมที่ถึงตา
  useEffect(() => {
    if (!rank) return;
    if (!rankTurn) setActive(null);
    else if (rankTurn.kind === "ban")
      setActive((cur) =>
        cur?.kind === "ban" && ds.game[cur.team].bans.length < RANK_BANS_PER_TEAM
          ? cur
          : { team: ds.game.mine.bans.length < RANK_BANS_PER_TEAM ? "mine" : "enemy", kind: "ban" }
      );
    else setActive({ team: rankTurn.team, kind: "pick", index: Math.max(0, ds.game[rankTurn.team].picks.findIndex((p) => p === null)) });
  }, [rank, rankTurn, ds.game]);
  // นับถอยหลังของตาปัจจุบัน (เฉพาะแสดงผล) — วางไว้กลางระหว่างสองทีม; scope เปลี่ยนเมื่อเปิดเกม/Draft ใหม่เพื่อเริ่มนับใหม่
  // ตาแบนหมดเวลา = ทีมนั้นเสียสิทธิ์แบนครั้งนั้น แล้วข้ามไปอีกฝั่งอัตโนมัติ (ตาเลือกฮีโร่ไม่ทำอะไรเอง)
  const left = useTurnCountdown(comp.on, turn ? `${ds.gameNumber}.${epoch}:${turn.index}:${turn.team}` : null, turn?.kind ?? null, () => {
    if (!turn || turn.kind !== "ban") return;
    const cur = skips[ds.gameNumber] ?? { mine: 0, enemy: 0 };
    setSkips({ ...skips, [ds.gameNumber]: { ...cur, [turn.team]: cur[turn.team] + 1 } });
    toast.error(tr("หมดเวลา: {v} เสียสิทธิ์แบนครั้งนี้", { v: tr(TEAM_LABEL[turn.team]) }));
  });
  const outOfTurn = (team: TeamKey, kind: "ban" | "pick") => {
    if (kind === "pick" && completedEditMode) return false;
    if (rank) {
      // แรงค์: แบนทีมละ 5 (ฝั่งไหนก่อนก็ได้); Pick ได้เฉพาะทีมที่ถึงตา
      const ok =
        rankTurn !== null &&
        (kind === "ban"
          ? rankTurn.kind === "ban" && ds.game[team].bans.length < RANK_BANS_PER_TEAM
          : rankTurn.kind === "pick" && rankTurn.team === team);
      if (ok) return false;
      // ข้อความบอกเหตุผลตามช่วง: ยังแบนไม่ครบ / แบนครบแล้ว / ทีมนี้แบนครบแล้ว / ยังไม่ถึงตาทีมนี้ / ดราฟต์จบ
      toast.error(
        rankTurn === null
          ? tr("ดราฟต์เสร็จสมบูรณ์แล้ว")
          : kind === "pick" && rankTurn.kind === "ban"
            ? tr("แบนให้ครบ {RANK_BANS} ตัวก่อน", { RANK_BANS })
            : kind === "ban"
              ? rankTurn.kind === "pick"
                ? tr("แบนครบ {RANK_BANS} ตัวแล้ว", { RANK_BANS })
                : tr("{v} แบนครบ {RANK_BANS_PER_TEAM} ตัวแล้ว", { v: tr(TEAM_LABEL[team]), RANK_BANS_PER_TEAM })
              : tr("ยังไม่ถึงตาของทีมนี้")
      );
      return true;
    }
    if (!comp.on || isTurnAllowed(turn, team, kind)) return false;
    toast.error(turn ? tr("ยังไม่ถึงตาของทีมนี้") : tr("ดราฟต์เสร็จสมบูรณ์แล้ว"));
    return true;
  };

  const firstPick = (): Active => ({ team: "mine", kind: "pick", index: 0 });

  function assign(hero: HeroSummary) {
    if (!active) return;
    if (outOfTurn(active.team, active.kind)) return;
    if (active.kind === "ban") {
      ds.addBan(active.team, hero.slug);
      setQuery("");
      if (!rank && ds.game[active.team].bans.length + 1 >= MAX_BANS) setActive(null);
      return;
    }
    ds.setPick(active.team, active.index, hero.slug);
    setQuery("");
    // auto-advance to next empty slot in the same team
    const team = active.team === "mine" ? myTeam : enemyTeam;
    const nextEmpty = team.findIndex((h, i) => h === null && i !== active.index);
    setActive(nextEmpty >= 0 ? { team: active.team, kind: "pick", index: nextEmpty } : null);
  }

  // callback ตัวเดียวที่คงที่ให้ปุ่มฮีโร่ (memo) ใช้ — เรียก assign เวอร์ชันล่าสุดผ่าน ref จึงไม่ทำให้กริดเรนเดอร์ใหม่ทุกครั้ง
  const assignRef = useRef(assign);
  assignRef.current = assign;
  const onPickHero = useCallback((hero: HeroSummary) => assignRef.current(hero), []);

  // แตะไอคอนฮีโร่แนะนำใต้ปุ่ม [+ แบน]: แบนให้ทีมเรา แล้วปิดโหมดเลือกแบนเมื่อแบนครบเหมือนการเลือกจากกริด
  function applyBanSuggestion(slug: string) {
    if (banSuggest.apply(slug)) {
      setQuery("");
      if (!rank && ds.game.mine.bans.length + 1 >= MAX_BANS) setActive(null);
    }
  }

  function clearSlot(team: TeamKey, index: number) {
    ds.setPick(team, index, null);
    setActive({ team, kind: "pick", index });
    setGridOpen(true);
  }

  // สลับ/ย้ายช่องในทีมเดียวกัน (ลากหรือปุ่มลูกศร) แล้วให้ช่องที่กำลังเลือกตามตัวฮีโร่ไป ไม่ชี้ผิดตัว
  function moveSlot(team: TeamKey, from: number, to: number) {
    if (from === to) return;
    ds.movePick(team, from, to);
    setActive((cur) => {
      if (!cur || cur.kind !== "pick" || cur.team !== team) return cur;
      if (cur.index === from) return { ...cur, index: to };
      if (cur.index === to) return { ...cur, index: from };
      return cur;
    });
    toast.success(tr("สลับตำแหน่งแล้ว"));
  }

  // ล้างช่องที่หาฮีโร่ไม่เจอ (เฉพาะเกมที่เปิดอยู่)
  function clearUnknownPicks() {
    for (const team of ["mine", "enemy"] as const) {
      ds.game[team].picks.forEach((s, i) => {
        if (s && !bySlug.has(s)) ds.setPick(team, i, null);
      });
    }
  }

  // กด "เลือกฮีโร่นี้" ในการ์ดแนะนำ → ใส่ช่องว่างช่องแรกของทีมเรา
  function pickForMyTeam(hero: HeroSummary) {
    const idx = myTeam.findIndex((h) => h === null);
    if (idx < 0 || outOfTurn("mine", "pick")) return;
    ds.setPick("mine", idx, hero.slug);
    setQuery("");
    // ถ้าช่องที่กำลังเลือกอยู่คือช่องที่เพิ่งถูกเติม ให้เลื่อนไปช่องว่างถัดไปเหมือนตอนเลือกจากกล่องตัวเลือก
    // (ไม่งั้นการกดฮีโร่ถัดไปจะไปทับตัวที่เพิ่งเลือก) — ถ้ากำลังเลือกช่องอื่น/โหมดแบน/ปิดกล่องอยู่ ไม่แตะต้อง
    setActive((cur) => {
      if (!cur || cur.kind !== "pick" || cur.team !== "mine" || cur.index !== idx) return cur;
      const nextEmpty = myTeam.findIndex((h, i) => h === null && i !== idx);
      return nextEmpty >= 0 ? { team: "mine", kind: "pick", index: nextEmpty } : null;
    });
  }

  const teamFull = analysis.filledSlots === 5;
  const allPicksFull = myTeam.every(Boolean) && enemyTeam.every(Boolean);
  const wasAllPicksFull = useRef(allPicksFull);

  // Collapse the hero grid when both teams have completed all five picks.
  // If Undo or clearing a slot reopens a pick, restore the grid and point to the first empty slot.
  useEffect(() => {
    if (allPicksFull && !completedEditMode) {
      setGridOpen(false);
    } else if (wasAllPicksFull.current) {
      setGridOpen(true);
      if (!comp.on && !rank) {
        const mineEmpty = myTeam.findIndex((hero) => hero === null);
        const enemyEmpty = enemyTeam.findIndex((hero) => hero === null);
        if (mineEmpty >= 0) setActive({ team: "mine", kind: "pick", index: mineEmpty });
        else if (enemyEmpty >= 0) setActive({ team: "enemy", kind: "pick", index: enemyEmpty });
      }
    }
    wasAllPicksFull.current = allPicksFull;
  }, [allPicksFull, completedEditMode, comp.on, rank, myTeam, enemyTeam]);

  const winProbability = useMemo(
    () => estimateDraftWinProbability(myTeam, enemyTeam, relations),
    [myTeam, enemyTeam, relations]
  );

  // FAB Coach AI: "ประเมินดราฟต์" (คำตอบถูกส่งไปใส่ในรูปแชร์ด้วย) + "ถามเรื่อง ..." ของฮีโร่ที่ระบบแนะนำ (เดิมเป็นปุ่มบนการ์ดแต่ละใบ)
  // memo ไว้เพื่อไม่ต้องสร้าง context/stringify ใหม่ทุกครั้งที่พิมพ์ค้นหา
  const coachChats = useMemo<QuickChat[]>(() => {
    if (analysis.filledSlots === 0) return [];
    const chats: QuickChat[] = [
      { id: "draft-eval", label: tr("ประเมินดราฟต์"), prompt: draftPrompt(), context: draftCoachCtx, onAnswer: setCoachText },
    ];
    if (!teamFull) {
      const seen = new Set<string>();
      for (const r of [...recs, ...counterRecs, ...synergyRecs]) {
        if (seen.size >= PICK_CHAT_LIMIT) break;
        if (seen.has(r.hero.id)) continue;
        seen.add(r.hero.id);
        chats.push({
          id: `pick-${r.hero.slug}`,
          label: tr("ถามเรื่อง {nameTh}", { nameTh: r.hero.nameTh }),
          prompt: pickPrompt(r.hero.nameTh),
          // context ของฮีโร่ที่แนะนำ: สกิลจริงของตัวนั้น + คู่คอมโบ + ศัตรูที่เกี่ยวข้อง
          context: buildPickContext(r, { mine: mineList, enemies: enemyList, skills }),
        });
      }
    }
    return chats;
  }, [analysis.filledSlots, teamFull, recs, counterRecs, synergyRecs, draftCoachCtx, mineList, enemyList, skills]);
  useCoachQuickChats(coachChats, draftKey);

  // ---- บันทึก / โหลด ----
  // Draft ที่ยังไม่บันทึกจะไม่ถูกแทนที่เงียบๆ
  const canReplace = async () =>
    !(ds.dirty && !ds.isBlank) ||
    (await confirmDialog({
      title: tr("แทนที่ Draft ปัจจุบัน?"),
      message: tr("Draft ปัจจุบันยังไม่ได้บันทึก ถ้าแทนที่ สิ่งที่ทำอยู่จะหายไป"),
      confirmLabel: tr("แทนที่"),
      danger: true,
    }));

  async function onNew() {
    if (!(await canReplace())) return;
    ds.startNew();
    setCompletedEditMode(false);
    setEpoch((e) => e + 1);
    setSkips({});
    setActive(firstPick());
    setCoachText("");
  }

  // สลับแรงค์ ↔ การแข่งขัน: เริ่ม Draft ใหม่ที่สะอาดทุกครั้ง (ไม่ปล่อยแบน/พิค/ประวัติ Undo/ตัวจับเวลา/AI ข้ามโหมด)
  async function switchMode(toRank: boolean) {
    if (toRank === rank) return;
    if (!(await canReplace())) return;
    ds.startNew();
    setEpoch((e) => e + 1); // รีเซ็ตความจำของ AI ด้วย
    setSkips({});
    setComp({ ...comp, on: false });
    setRankOn(toRank);
    setActive(firstPick());
    setCoachText("");
  }

  async function openMyDraft(d: MyDraft) {
    if (!(await canReplace())) return;
    ds.load({ series: d.series, draftId: d.id, title: d.name, description: d.description, visibility: d.visibility });
    setCompletedEditMode(false);
    setRankOn(false); // Draft ที่บันทึกไว้เปิดเป็นโหมดการแข่งขันเสมอ ไม่ตีความเป็นแรงค์
    setEpoch((e) => e + 1);
    setSkips({});
    setActive(firstPick());
    setCoachText("");
    setTab("editor");
    toast.success(tr("โหลด Draft แล้ว"));
  }

  function openCopy(c: { series: MyDraft["series"]; name: string; description: string; draftId: string | null }) {
    ds.load({ series: c.series, draftId: c.draftId, title: c.name, description: c.description, visibility: "private" });
    setCompletedEditMode(false);
    setRankOn(false);
    setEpoch((e) => e + 1);
    setSkips({});
    setActive(firstPick());
    setCoachText("");
    setTab("editor");
  }

  function onSaveClick() {
    if (!user) {
      setLoginNotice(true); // ไม่ล้าง Draft ปัจจุบัน: เก็บใน sessionStorage อยู่แล้ว
      return;
    }
    setSaveOpen(true);
  }

  async function doSave(v: SaveDraftValues, asCopy: boolean) {
    if (!user) return;
    setSaving(true);
    try {
      const wasPublic = !asCopy && ds.draftId !== null && ds.visibility === "public";
      const id = await saveDraft({
        userId: user.id,
        id: asCopy ? null : ds.draftId,
        name: v.name,
        description: v.description,
        visibility: v.visibility,
        series: ds.series,
      });
      ds.markSaved({ draftId: id, title: v.name.trim(), description: v.description.trim(), visibility: v.visibility });
      setSaveOpen(false);
      if (v.visibility !== "public") toast.success(tr("บันทึก Draft แล้ว"));
      else if (wasPublic) toast.success(tr("บันทึกแล้ว · กด “อัปเดต” ใน Draft ของฉัน เพื่อเผยแพร่เวอร์ชันนี้ใน Community"));
      else toast.success(tr("บันทึกและเผยแพร่ไปยัง Community แล้ว"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr("บันทึกไม่สำเร็จ"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3 border-b border-border/70 pb-4">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-semibold sm:text-2xl">Draft Assistant</h1>
          <p className="mt-1 text-sm text-text-muted">{tr("เลือกฮีโร่ทีละช่อง แล้วดูว่าควรเลือกตัวไหนต่อ")}</p>
        </div>
        {tab === "editor" && heroesQ.status === "success" && (
          <button
            type="button"
            onClick={onboarding.show}
            className="flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm text-text-muted hover:text-text"
          >
            <HelpCircle className="h-4 w-4" />
            {tr("วิธีใช้งาน")}</button>
        )}
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label={tr("โหมด Draft")}>
        <Chip active={tab === "editor"} onClick={() => setTab("editor")} label={tr("ดราฟต์")} />
        <Chip active={tab === "my"} onClick={() => setTab("my")} label={tr("Draft ของฉัน")} />
        <Chip active={tab === "community"} onClick={() => setTab("community")} label="Community" />
      </div>

      {tab === "my" && <MyDrafts currentId={ds.draftId} onOpen={(d) => void openMyDraft(d)} onDeleted={(id) => id === ds.draftId && ds.detach()} />}
      {tab === "community" && (
        <CommunityDrafts
          heroes={heroes}
          canReplace={canReplace}
          onOpenCopy={openCopy}
          openId={sharedUuid}
          onOpenIdClosed={() => navigate("/draft?tab=community", { replace: true })}
        />
      )}

      {/* รอข้อมูลฮีโร่ก่อนแสดง editor: ไม่งั้นช่องที่กู้จาก session จะดูว่างแล้วค่อยเด้งขึ้นมา และ error จะมองไม่เห็นถ้ากล่องเลือกฮีโร่ปิดอยู่ */}
      {tab === "editor" && heroesQ.status === "loading" && <Skeleton className="h-64" />}
      {tab === "editor" && heroesQ.status === "error" && <ErrorState message={heroesQ.message} onRetry={heroesQ.refetch} />}

      {tab === "editor" && heroesQ.status === "success" && (
        <>
          <div className="flex flex-wrap items-center gap-2 rounded-card border border-border bg-bg-surface p-3 sm:p-4">
            <p className="min-w-0 flex-1 truncate text-sm">
              <span className="font-medium">{ds.title || tr("Draft ใหม่")}</span>
              {ds.dirty && <span className="ml-2 text-xs text-warn">{tr("ยังไม่ได้บันทึก")}</span>}
            </p>
            <button
              type="button"
              data-tour="save"
              onClick={onSaveClick}
              className="flex min-h-10 items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-fg"
            >
              <Bookmark className="h-4 w-4" />
              {tr("บันทึก")}</button>
            <button
              type="button"
              onClick={() => void onNew()}
              className="flex min-h-10 items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm text-text-muted hover:text-text"
            >
              <FilePlus2 className="h-4 w-4" />
              {tr("Draft ใหม่")}</button>
          </div>

          {/* Rarely changed: closed by default, the current choices are shown in the summary line. */}
          <details className="group rounded-card border border-border bg-bg-surface">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 sm:px-4 [&::-webkit-details-marker]:hidden">
              <span className="font-display text-sm font-semibold">{tr("ตั้งค่าการแนะนำ")}</span>
              <span className="min-w-0 flex-1 truncate text-right text-xs text-text-faint">
                {tr("เทียร์")}{" "}{tierSource.selected?.name ?? tr("สถิติ")} · Counter {sourceLabel(sources.counterSource)} · Combo {sourceLabel(sources.comboSource)}
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-text-faint transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="grid gap-3 border-t border-border p-3 sm:p-4 lg:grid-cols-2 lg:gap-5">
              <CustomTierPicker source={tierSource} />
              <DraftDataSourcePicker src={sources} />
            </div>
          </details>

          <section className="space-y-3 rounded-card border border-border bg-bg-surface p-3 sm:p-4" aria-label={tr("ตั้งค่ารูปแบบดราฟต์")}>
            <h2 className="font-display text-sm font-semibold">{tr("รูปแบบดราฟต์")}</h2>
            <div data-tour="draft-mode"><ModeSwitch rank={rank} onChange={(toRank) => void switchMode(toRank)} /></div>

          <SeriesBar
            rank={rank}
            ds={{
              ...ds,
              resetGame: () => {
                ds.resetGame();
                setCompletedEditMode(false);
                setSkips({ ...skips, [ds.gameNumber]: { mine: 0, enemy: 0 } });
                setRankBanSkipped({ ...rankBanSkipped, [ds.gameNumber]: false });
              },
              resetSeries: () => {
                ds.resetSeries();
                setCompletedEditMode(false);
                setSkips({});
              },
            }}
            heroName={(slug) => bySlug.get(slug)?.nameTh ?? slug} />

          {(rank || comp.on) && <FirstPickPanel firstPick={comp.first} onChange={(first) => setComp({ ...comp, first })} teamLabel={TEAM_LABEL} />}

          <div className="grid items-start gap-3 xl:grid-cols-2">
          {rank ? (
            <>
            <div data-tour="rank-ban-settings">
            <RankPanel
              turn={rankTurn}
              teamLabel={TEAM_LABEL}
              onNew={() => void onNew()}
              madeBans={ds.game.mine.bans.length + ds.game.enemy.bans.length}
              banEnabled={!skipRankBan}
              onBanEnabledChange={(enabled) => setRankBanSkipped({ ...rankBanSkipped, [ds.gameNumber]: !enabled })}
            />
            </div>
            </>
          ) : (
            <CompetitivePanel
              on={comp.on}
              onToggle={(on) => setComp({ ...comp, on })}
              turn={turn}
              teamLabel={TEAM_LABEL}
              onNew={() => void onNew()}
            />
          )}

          <AiOpponentPanel
            compOn={comp.on || rank}
            first={comp.first}
            turn={aiTurn}
            ds={ds}
            heroes={heroes}
            bySlug={bySlug}
            relations={relations}
            kits={kits}
            forfeited={forfeited}
            epoch={epoch}
          />
          </div>
          </section>

          {isGlobalRuleActive(ds.series, ds.gameNumber) && (
            <GlobalRestrictionPanel mine={restricted.mine} enemy={restricted.enemy} />
          )}

          {unknownPickCount > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm">
              <p className="min-w-0 flex-1 text-text-muted">
                {tr("มี {unknownPickCount} ช่องที่หาข้อมูลฮีโร่ไม่เจอแล้ว (อาจถูกเปลี่ยนชื่อหรือลบ)", { unknownPickCount })}</p>
              <button
                type="button"
                onClick={clearUnknownPicks}
                className="rounded-lg border border-border px-3 py-1.5 text-text-muted hover:text-text"
              >
                {tr("ล้างช่องเหล่านี้")}</button>
            </div>
          )}

          {/* ยังไม่ได้เลือกฮีโร่สักตัว: บอกขั้นแรกให้ชัด */}
          {analysis.filledSlots === 0 && enemyList.length === 0 && (
            <p className="rounded-lg border border-dashed border-border px-3 py-2 text-sm text-text-muted">
              {tr("แตะช่อง + ด้านล่างเพื่อเลือกฮีโร่ ระบบจะเริ่มวิเคราะห์ทันที")}</p>
          )}

          {/* md+ วางทีมเรา/ทีมศัตรูคู่กัน บนมือถือยังเรียงลงมาเหมือนเดิม */}
          <section className="space-y-4 rounded-card border border-border bg-bg-surface p-3 sm:p-4" aria-label={tr("กระดานดราฟต์")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold">{tr("กระดานเลือกฮีโร่")}</h2>
            <p className="text-xs text-text-faint">{tr("แตะช่องเพื่อเลือก · ลากเพื่อสลับ")}</p>
          </div>
          {completedEditMode && <p className="rounded-lg border border-accent/30 bg-accent/5 px-3 py-2 text-xs text-text-muted">{tr("โหมดแก้ไขดราฟต์ที่เสร็จแล้ว: เลือกฮีโร่ในช่องเพื่อเปลี่ยนได้")}</p>}
          <div className={`grid gap-5 ${left !== null ? "md:grid-cols-[1fr_auto_1fr]" : "md:grid-cols-2"}`}>
            {(["mine", "enemy"] as const).map((team) => (
              <Fragment key={team}>
                {team === "enemy" && left !== null && (
                  <div className="flex items-center justify-center md:self-center">
                    <TurnCountdown left={left} />
                  </div>
                )}
              <div>
                {left !== null && turn && (
                  <TeamTurnBar
                    active={turn.team === team}
                    left={left}
                    total={turnSeconds(turn.kind)}
                    side={team === "mine" ? "left" : "right"}
                  />
                )}
                <TeamSlots
                  label={tr(TEAM_LABEL[team])}
                  teamId={team}
                  team={team === "mine" ? myTeam : enemyTeam}
                  activeIndex={active?.kind === "pick" && active.team === team ? active.index : null}
                  onSelectSlot={(i) => {
                    if (allPicksFull) {
                      setCompletedEditMode(true);
                      setGridOpen(true);
                    }
                    setActive({ team, kind: "pick", index: i });
                  }}
                  onClearSlot={(i) => clearSlot(team, i)}
                  onMove={(from, to) => moveSlot(team, from, to)}
                />
                {/* แสดงในแรงค์ (ทีมละ 5), โหมดซีรีส์/จับเวลา, หรือเมื่อ Draft นี้มีแบนอยู่แล้ว (เช่น Draft ที่บันทึกแล้วเปิดใหม่ — ไม่ซ่อนแบนที่ยังตัดฮีโร่ออกจากพูล) */}
                {((rank && (!skipRankBan || ds.game[team].bans.length > 0)) || seriesMode || comp.on || ds.game[team].bans.length > 0) && (
                  <BanRow
                    label={tr("แบน")}
                    bans={ds.game[team].bans.map((slug) => ({ slug, hero: bySlug.get(slug) }))}
                    active={active?.kind === "ban" && active.team === team}
                    max={rank ? RANK_BANS_PER_TEAM : MAX_BANS}
                    onStart={() => {
                      setActive({ team, kind: "ban" });
                      if (team === "mine") banSuggest.suggest();
                    }}
                    onRemove={(slug) => ds.removeBan(team, slug)}
                    suggestions={team === "mine" ? banSuggest.suggestions : undefined}
                    onSuggestionPick={applyBanSuggestion}
                  />
                )}
              </div>
              </Fragment>
            ))}
          </div>

          {/* แชร์ผลดราฟต์เป็นรูป PNG (สร้างในเบราว์เซอร์ ไม่อัปโหลดขึ้นเซิร์ฟเวอร์) — รูป = เกมที่เปิดอยู่ / ลิงก์ = ทั้งซีรีส์ */}
          <div data-tour="share">
            <DraftShareBar
              myTeam={myTeam}
              enemyTeam={enemyTeam}
              myBans={ds.game.mine.bans.map((slug) => bySlug.get(slug)).filter((h): h is HeroSummary => !!h)}
              enemyBans={ds.game.enemy.bans.map((slug) => bySlug.get(slug)).filter((h): h is HeroSummary => !!h)}
              recs={teamFull ? [] : recs}
              analysis={analysis}
              enemyAnalysis={enemyAnalysis}
              winProbability={winProbability}
              gaps={gaps}
              combos={relationCtx.teamCombos}
              matchups={relationCtx.matchups}
              mode={mode}
              contextLabel={rank ? tr("แรงค์") : seriesMode ? ds.series.format.toUpperCase() : comp.on ? tr("โหมดแข่งขัน") : tr("เกมเดียว")}
              coachText={analysis.filledSlots > 0 ? coachText : ""}
              linkShare={<DraftLinkShare ds={ds} onNeedLogin={() => setLoginNotice(true)} />}
            />
          </div>

          {active && (
            <div data-tour="picker" className="space-y-3 rounded-xl border border-accent/30 bg-bg p-3 sm:p-4">
              <SearchField
                value={query}
                onChange={setQuery}
                ariaLabel={tr("ค้นหาฮีโร่")}
                placeholder={
                  active.kind === "ban"
                    ? tr("เลือกฮีโร่ที่จะแบน ({v})", { v: tr(TEAM_LABEL[active.team]) })
                    : tr("เลือกฮีโร่สำหรับ {v} ช่อง {v2}", { v: tr(TEAM_LABEL[active.team]), v2: active.index + 1 })
                }
                className="bg-bg"
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || !query.trim()) return;
                  const matches = activePool.filter((hero) => filters.match(hero) && heroMatchesQuery(hero, query));
                  const firstMatch = sortHeroesByQueryMatch(matches, query)[0];
                  if (!firstMatch) return;
                  event.preventDefault();
                  assignRef.current(firstMatch);
                }}
              />
              <HeroFilterBar role={filters.role} lane={filters.lane} phase={filters.phase} onRole={filters.setRole} onLane={filters.setLane} onPhase={filters.setPhase} />
              <button
                type="button"
                onClick={() => setGridOpen((o) => !o)}
                aria-expanded={gridOpen}
                className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm text-text-muted hover:text-text"
              >
                <span>
                  {gridOpen ? tr("ซ่อนกริดฮีโร่") : tr("แสดงกริดฮีโร่")} {" "}{tr("(พบ {length} ตัว)", { length: filteredPool.length })}</span>
                {gridOpen ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
              </button>
              {gridOpen && filteredPool.length === 0 && <p className="text-sm text-text-faint">{tr("ไม่พบฮีโร่ที่ตรงกับตัวกรอง")}</p>}
              {gridOpen && filteredPool.length > 0 && (
                <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-7 sm:gap-2 md:grid-cols-9 lg:grid-cols-8 xl:grid-cols-10">
                  {filteredPool.map((h) => (
                    <HeroPickButton key={h.id} hero={h} onSelect={onPickHero} customTiers={tierSource.customTiers} />
                  ))}
                </div>
              )}
            </div>
          )}
          </section>

          <section className="space-y-2 rounded-card border border-border bg-bg-surface p-3 sm:p-4">
            <h2 className="font-display text-base font-semibold">{tr("ภาพรวมทีมของคุณ")}</h2>
            <div data-tour="meters" className="rounded-card border border-border bg-bg-surface p-4">
              <TeamAnalysisPanel
                analysis={analysis}
                gaps={gaps}
                enemy={enemyAnalysis.filledSlots >= SKEW_MIN_HEROES ? enemyAnalysis : undefined}
                winProbability={winProbability}
              />
            </div>

            {/* คอมโบที่เกิดขึ้นแล้วในทีมเรา: บอกกลไกตรงนี้เลย ไม่ต้องรอถาม AI */}
            {relationCtx.teamCombos.length > 0 && (
              <div className="mt-2 space-y-1.5 rounded-card border border-border bg-bg-surface p-3 text-sm">
                <p className="flex items-center gap-1.5 font-medium">
                  <Link2 className="h-3.5 w-3.5 text-accent" /> {" "}{tr("คอมโบในทีมของคุณ")}</p>
                {relationCtx.teamCombos.map((c) => (
                  <p key={c.heroes.join("+")} className="text-text-muted">
                    <span className="text-text">{c.heroes[0]} + {c.heroes[1]}</span>
                    {c.reason ? `: ${c.reason}` : tr(": ยังไม่มีคำอธิบายกลไกในระบบ")}
                  </p>
                ))}
              </div>
            )}
          </section>

          {/* ตัวกรองจากกริดฮีโร่ถูกจำไว้ข้ามรีเฟรช และแถบตัวกรองซ่อนเมื่อไม่มีช่องที่กำลังเลือก: บอกให้ชัดว่ารายการแนะนำถูกกรองอยู่ พร้อมปุ่มล้าง */}
          {!teamFull && filterOn && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
              <p className="min-w-0 flex-1">
                {tr("กรองอยู่:")}{" "}
                {[filters.role ? roleLabel(filters.role) : null, filters.lane ? laneLabel(filters.lane) : null, filters.phase ? ({ early: tr("ต้นเกม"), mid: tr("กลางเกม"), late: tr("ท้ายเกม") }[filters.phase]) : null].filter(Boolean).join(" · ")}
              </p>
              <button
                type="button"
                onClick={() => {
                  filters.setRole(null);
                  filters.setLane(null);
                  filters.setPhase(null);
                }}
                className="min-h-9 rounded-lg border border-border px-3 py-1.5 hover:text-text"
              >
                {tr("ล้างตัวกรอง")}</button>
            </div>
          )}

          {/* ตัวที่ชนะทางศัตรู / คอมโบกับทีม: แสดงแยก ไม่ถูกตัดด้วย 5 อันดับภาพรวม */}
          {!teamFull && shown.counter.length > 0 && (
            <PickSection
              icon={<Swords className="h-4 w-4 text-accent" />}
              title={tr("ชนะทางศัตรู")}
              hint={
                sources.counterSource === "mine"
                  ? tr("ชนะทางตัวที่ศัตรูเลือก · จาก Counter ของคุณ")
                  : tr("ชนะทางตัวที่ศัตรูเลือก · จากข้อมูลระบบ")
              }
              recs={shown.counter}
              heroes={heroes}
              customTiers={tierSource.customTiers}
              onPick={pickForMyTeam}
            />
          )}
          {!teamFull && sources.counterSource === "mine" && counterRecs.length === 0 && (
            <MineNotice
              mine={sources.counters}
              empty={
                sources.counters.data.length === 0
                  ? tr("คุณยังไม่มีข้อมูล Counter ของตัวเอง")
                  : enemyList.length > 0 && !hasCounterForEnemies(sources.counters.data, enemyList.map((h) => h.id))
                    ? tr("ยังไม่มี Counter ของคุณที่ตรงกับฮีโร่ศัตรูที่เลือก")
                    : null
              }
              manageTo="/counter-pick?tab=mine"
              manageLabel={tr("เพิ่ม Counter")}
            />
          )}
          {!teamFull && shown.synergy.length > 0 && (
            <PickSection
              icon={<Link2 className="h-4 w-4 text-accent" />}
              title={tr("คอมโบกับทีมของคุณ")}
              hint={
                sources.comboSource === "mine"
                  ? tr("เข้ากับทีมคุณ · จาก Combo ของคุณ")
                  : tr("เข้ากับทีมคุณ · จากข้อมูลระบบ")
              }
              recs={shown.synergy}
              heroes={heroes}
              customTiers={tierSource.customTiers}
              onPick={pickForMyTeam}
            />
          )}
          {!teamFull && sources.comboSource === "mine" && synergyRecs.length === 0 && (
            <MineNotice
              mine={sources.combos}
              empty={
                sources.combos.data.length === 0
                  ? tr("คุณยังไม่มี Combo ที่บันทึกไว้")
                  : mineList.length > 0 && !hasComboForTeam(sources.combos.data, mineList.map((h) => h.id))
                    ? tr("ยังไม่มี Combo ของคุณที่เกี่ยวกับฮีโร่ในทีมตอนนี้")
                    : null
              }
              manageTo="/combo?tab=mine"
              manageLabel={tr("สร้าง Combo")}
            />
          )}

          <section data-tour="recs" className="space-y-3 rounded-card border border-border bg-bg-surface p-3 sm:p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Users className="h-4 w-4 text-accent" />
              <h2 className="font-display text-base font-semibold">{tr("แนะนำตัวถัดไป")}</h2>
              {rank && profileQ.status === "success" && preferredLanes.length > 0 && (
                <Chip
                  active={preferredLaneFilterOn}
                  onClick={() => setPreferredLaneFilterOn((current) => !current)}
                  label={tr("ตำแหน่งที่ถนัด")}
                />
              )}
            </div>
            {rank && profileQ.status === "success" && preferredLanes.length === 0 && (
              <p className="text-xs text-text-faint">
                {tr("ตั้งค่าตำแหน่งที่ถนัดใน")}{" "}
                <Link to="/profile" className="text-accent hover:underline">{tr("โปรไฟล์")}</Link>
                { " "}{tr("เพื่อกรองคำแนะนำ")}
              </p>
            )}
            {rank && profileQ.status === "loading" && (
              <p className="text-xs text-text-faint">{tr("กำลังโหลดตำแหน่งที่ถนัด...")}</p>
            )}
            {rank && profileQ.status === "error" && (
              <button type="button" onClick={profileQ.refetch} className="text-left text-xs text-warn hover:underline">
                {tr("โหลดตำแหน่งที่ถนัดไม่สำเร็จ · แตะเพื่อลองอีกครั้ง")}
              </button>
            )}
            <p className="mb-2 text-xs text-text-muted">{tr(MODE_TEXT[mode])} {" "}{tr("· ประเมินจากสถิติในระบบ")}</p>
            {dataThin && (
              <p className="mb-2 text-xs text-warn">
                {tr("ข้อมูลสกิล Counter หรือ Combo บางส่วนโหลดไม่ได้ คำแนะนำอาจไม่ครบ")}</p>
            )}
            {mineList.length > 0 && !teamFull && missingLanes.length > 0 && (
              <p className="mb-2 text-xs text-text-muted">
                {tr("ยังขาดเลน {join} (แนะนำเฉพาะเลนนี้)", { join: missingLanes.map((l) => laneLabel(l as HeroLane)).join(" · ") })}</p>
            )}
            {teamFull ? (
              <p className="text-sm text-text-faint">{tr("ทีมของคุณครบ 5 ฮีโร่แล้ว")}</p>
            ) : shown.overall.length === 0 ? (
              <p className="text-sm text-text-faint">
                {recs.length === 0
                  ? tr("ยังไม่มีฮีโร่ให้แนะนำ")
                  : recommendationFilterOn && shown.counter.length + shown.synergy.length === 0
                    ? tr("ไม่มีฮีโร่แนะนำที่ตรงกับตัวกรอง")
                    : tr("ฮีโร่ที่แนะนำทั้งหมดอยู่ในหมวดด้านบนแล้ว")}
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {shown.overall.map((r) => (
                  <RecommendedPickCard
                    key={r.hero.id}
                    rec={r}
                    heroes={heroes}
                    customTiers={tierSource.customTiers}
                    onPick={() => pickForMyTeam(r.hero)}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {saveOpen && (
        <SaveDraftDialog
          initial={{ name: ds.title, description: ds.description, visibility: ds.visibility }}
          editing={ds.draftId !== null}
          busy={saving}
          onCancel={() => setSaveOpen(false)}
          onSave={(v, asCopy) => void doSave(v, asCopy)}
        />
      )}
      {loginNotice && (
        <Modal title={tr("เข้าสู่ระบบก่อนบันทึกหรือแชร์ลิงก์")} onClose={() => setLoginNotice(false)}>
          <div className="space-y-3 text-sm">
            <p className="text-text-muted">{tr("Draft ที่ทำอยู่จะยังอยู่ ไม่หายเมื่อไปเข้าสู่ระบบ")}</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setLoginNotice(false)} className="rounded-lg border border-border px-3 py-2 text-text-muted hover:text-text">
                {tr("ยกเลิก")}</button>
              <Link to={withNext("/login", "/draft")} className="rounded-lg bg-accent px-4 py-2 font-semibold text-accent-fg">
                {tr("เข้าสู่ระบบ")}</Link>
            </div>
          </div>
        </Modal>
      )}
      {onboarding.open && <DraftOnboarding onClose={onboarding.close} />}
    </div>
  );
}