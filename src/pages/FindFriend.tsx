import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type TransitionEvent } from "react";
import { Heart, X, UsersRound, SlidersHorizontal, Ban, Copy, Loader2, RefreshCw, MoreHorizontal, Flag, HelpCircle } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { confirmDialog } from "@/features/community/confirm";
import { UserAvatar } from "@/components/UserAvatar";
import { ProfileCover } from "@/features/profile/ProfileCover";
import { ProfileImageLightbox } from "@/features/profile/ProfileImageLightbox";
import { DraftOnboarding, useDraftOnboarding, type Step } from "@/features/draft/DraftOnboarding";
import { RankBadge } from "@/components/RankBadge";
import { VerifiedRankBadge } from "@/components/VerifiedRankBadge";
import { HeroIcon } from "@/components/HeroIcon";
import { LaneBadges, LaneMultiSelect } from "@/features/profile/LaneChips";
import { ContactLinksView } from "@/features/profile/ContactLinksView";
import { getHeroChipsByIds } from "@/services/heroes";
import {
  blockFriend, getFriendCandidates, getFriendMatches, getFriendPreferences,
  reportFriend, saveFriendPreferences, submitFriendSwipe, unmatchFriend,
  type FriendCandidate, type FriendMatch, type FriendPreferences,
} from "@/services/friends";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Modal } from "@/features/community/Modal";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { t } from "@/i18n";

type Tab = "discover" | "matches" | "preferences";
type LoadState = "loading" | "ready" | "error";
type FriendHeroChip = { id: string; slug: string; name: string; icon: string };

const RANKS = [
  ["bronze", "Bronze"], ["sliver", "Sliver"], ["gold", "Gold"], ["platinum", "Platinum"],
  ["diamond", "Diamond"], ["commander", "Commander"], ["conqueror", "Conqueror"],
  ["overlord_conqueror", "Overlord Conqueror"], ["supreme", "Supreme Conqueror"],
  ["immortal", "Immortal Conqueror"], ["glorious_ruler", "Glorious Ruler"],
] as const;
const STYLES = [["casual", "สบาย ๆ"], ["competitive", "จริงจัง / ไต่แรงก์"], ["learning", "ฝึกฝน / เรียนรู้"]] as const;
const TIMES = [["morning", "เช้า"], ["afternoon", "บ่าย"], ["evening", "เย็น"], ["late_night", "ดึก"]] as const;
const FRIEND_ONBOARDING_KEY = "rovlab:find-friend:onboarding:v1";

const FRIEND_ONBOARDING_STEPS: Step[] = [
  { title: "หาเพื่อนเล่นคืออะไร?", body: () => <p>{t("ค้นหาผู้เล่นที่มีแรงก์ เลน และเวลาที่เล่นใกล้เคียงกัน แล้วกด Like เพื่อรอ Match")}</p> },
  { target: "find-friend-score", title: "คะแนนความเข้ากัน", body: () => <p>{t("แตะเปอร์เซ็นต์เพื่อดูรายละเอียดวิธีคำนวณ คะแนนเป็นตัวช่วยเปรียบเทียบความเข้ากัน ไม่ใช่คะแนนฝีมือ")}</p> },
  { target: "find-friend-card", title: "การ์ดผู้เล่น", body: () => <p>{t("ดูโปรไฟล์ แรงก์ เลนที่ถนัด และข้อมูลการเล่นของผู้เล่นแต่ละคน ปัดการ์ดเพื่อเลือกได้")}</p> },
  { target: "find-friend-actions", title: "Like หรือ Pass", body: () => <p>{t("ปัดขวาเพื่อ Like · ปัดซ้ายเพื่อ Pass หรือใช้ปุ่มด้านล่าง")}</p> },
  { target: "find-friend-preferences", title: "ตั้งค่าการค้นหา", body: () => <p>{t("เลือกแรงก์ เลน ช่วงเวลา และรูปแบบการเล่นที่ต้องการ เพื่อให้เจอผู้เล่นที่ตรงกันมากขึ้น")}</p> },
];

const EMPTY_PREFS: Omit<FriendPreferences, "user_id" | "updated_at"> = {
  is_discoverable: true, preferred_ranks: [], preferred_lanes: [],
  play_styles: [], play_times: [], voice_preference: "any",
};

function toggle(values: string[], value: string): string[] {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

function MatchCard({ match, onRefresh }: { match: FriendMatch; onRefresh: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function copyUid() {
    if (!match.game_name) return;
    try {
      await navigator.clipboard.writeText(match.game_name);
      toast.success(t("คัดลอกชื่อในเกมแล้ว"));
    } catch {
      toast.error(t("คัดลอกไม่สำเร็จ"));
    }
  }

  async function endMatch() {
    if (!(await confirmDialog({ title: t("ยกเลิก Match กับผู้เล่นคนนี้? ช่องทางติดต่อจะถูกปิดทันที"), confirmLabel: t("ยกเลิก Match"), danger: true }))) return;
    setBusy(true);
    try { await unmatchFriend(match.match_id); onRefresh(); toast.success(t("ยกเลิก Match แล้ว")); }
    catch (error) { toast.error(error instanceof Error ? error.message : t("ทำรายการไม่สำเร็จ")); }
    finally { setBusy(false); }
  }

  async function report() {
    if (!(await confirmDialog({ title: t("รายงานผู้เล่นนี้ให้ทีมงานตรวจสอบ?"), confirmLabel: t("รายงาน"), danger: true }))) return;
    setBusy(true);
    try { await reportFriend(match.user_id, "other"); onRefresh(); toast.success(t("ส่งรายงานให้ทีมงานแล้ว")); }
    catch (error) { toast.error(error instanceof Error ? error.message : t("ส่งรายงานไม่สำเร็จ")); }
    finally { setBusy(false); }
  }

  async function block() {
    if (!(await confirmDialog({ title: t("บล็อกผู้เล่นคนนี้? จะยกเลิก Match และซ่อนโปรไฟล์ทั้งสองฝ่าย"), confirmLabel: t("บล็อกผู้เล่น"), danger: true }))) return;
    setBusy(true);
    try { await blockFriend(match.user_id); onRefresh(); toast.success(t("บล็อกผู้เล่นแล้ว")); }
    catch (error) { toast.error(error instanceof Error ? error.message : t("ทำรายการไม่สำเร็จ")); }
    finally { setBusy(false); }
  }

  return (
    <article className="rounded-2xl border border-border bg-bg-surface p-4">
      <div className="flex items-start gap-3">
        <UserAvatar name={match.display_name} url={match.avatar_url} className="h-14 w-14 text-lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{match.display_name}</h3>
            <RankBadge rank={match.rank_code} showName />{match.verified_rank && <VerifiedRankBadge />}
          </div>
          {match.handle && <p className="text-xs text-text-faint">@{match.handle}</p>}
          {match.preferred_lanes.length > 0 && <div className="mt-2"><LaneBadges lanes={match.preferred_lanes} /></div>}
        </div>
      </div>
      {(match.play_styles.length > 0 || match.play_times.length > 0) && <div className="mt-3 flex flex-wrap gap-1.5">{match.play_styles.map((style) => <span key={style} className="rounded-full bg-bg-raised px-2.5 py-1 text-[11px] text-text-muted">{t(style === "casual" ? "สบาย ๆ" : style === "competitive" ? "จริงจัง / ไต่แรงก์" : "ฝึกฝน / เรียนรู้")}</span>)}{match.play_times.map((time) => <span key={time} className="rounded-full bg-bg-raised px-2.5 py-1 text-[11px] text-text-muted">{t(time === "morning" ? "เช้า" : time === "afternoon" ? "บ่าย" : time === "evening" ? "เย็น" : "ดึก")}</span>)}</div>}
      <div className="mt-4 space-y-3 border-t border-border pt-3">
        <p className="text-xs font-semibold text-text-muted">{t("ช่องทางติดต่อ · เปิดเผยหลัง Match")}</p>
        {match.game_name ? (
          <button type="button" onClick={copyUid} className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-border bg-bg-raised px-3 text-left text-sm">
            <span className="min-w-0 flex-1"><span className="block text-[11px] text-text-faint">{t("ชื่อในเกม / UID")}</span><span className="block truncate font-medium">{match.game_name}</span></span>
            <Copy className="h-4 w-4 shrink-0 text-text-muted" />
          </button>
        ) : <p className="text-sm text-text-faint">{t("ผู้เล่นยังไม่ได้เพิ่มชื่อในเกม")}</p>}
        {match.contact_links.length > 0 ? <ContactLinksView links={match.contact_links} /> : <p className="text-sm text-text-faint">{t("ยังไม่มีช่องทางติดต่อภายนอก")}</p>}
      </div>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" disabled={busy} onClick={report} className="min-h-10 rounded-lg border border-border px-3 text-xs text-text-muted disabled:opacity-50">{t("รายงาน")}</button>
        <button type="button" disabled={busy} onClick={endMatch} className="min-h-10 rounded-lg border border-border px-3 text-xs text-text-muted disabled:opacity-50">{t("ยกเลิก Match")}</button>
        <button type="button" disabled={busy} onClick={block} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-loss/40 px-3 text-xs text-loss disabled:opacity-50"><Ban className="h-3.5 w-3.5" />{t("บล็อกผู้เล่น")}</button>
      </div>
    </article>
  );
}

export function FindFriend() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("discover");
  const [prefs, setPrefs] = useState<Omit<FriendPreferences, "user_id" | "updated_at">>(EMPTY_PREFS);
  const [prefsState, setPrefsState] = useState<LoadState>("loading");
  const [saving, setSaving] = useState(false);
  const [candidates, setCandidates] = useState<FriendCandidate[]>([]);
  const [heroMap, setHeroMap] = useState<Map<string, FriendHeroChip>>(() => new Map());
  const [candidateState, setCandidateState] = useState<LoadState>("loading");
  const [matches, setMatches] = useState<FriendMatch[]>([]);
  const [matchesState, setMatchesState] = useState<LoadState>("ready");
  const [acting, setActing] = useState(false);
  const [reportReason, setReportReason] = useState<"spam" | "harassment" | "inappropriate" | "scam" | "other">("other");
  const [reportDetail, setReportDetail] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const cursor = useRef<Pick<FriendCandidate, "compatibility_score" | "user_id"> | undefined>(undefined);
  const loadingMore = useRef(false);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [swipeExit, setSwipeExit] = useState<"like" | "pass" | null>(null);
  const promoteNextCard = useRef(false);
  const cardRef = useRef<HTMLElement | null>(null);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [scoreInfoOpen, setScoreInfoOpen] = useState(false);

  useLayoutEffect(() => {
    if (!promoteNextCard.current || !current) return;
    promoteNextCard.current = false;
    const card = cardRef.current;
    if (!card) return;
    const animation = card.animate(
      [
        { transform: "translate3d(0, 10px, 0) scale(0.985)", opacity: 0.92 },
        { transform: "translate3d(0, 0, 0) scale(1)", opacity: 1 },
      ],
      { duration: 260, easing: "cubic-bezier(0.22, 0.75, 0.25, 1)" },
    );
    return () => animation.cancel();
  }, [candidates[0]?.user_id]);

  useEffect(() => {
    let alive = true;
    getFriendPreferences().then((data) => {
      if (!alive) return;
      setPrefs(data ? {
        is_discoverable: data.is_discoverable,
        preferred_ranks: data.preferred_ranks ?? [],
        preferred_lanes: data.preferred_lanes ?? [],
        play_styles: data.play_styles ?? [],
        play_times: data.play_times ?? [],
        voice_preference: data.voice_preference ?? "any",
      } : EMPTY_PREFS);
      setPrefsState("ready");
    }).catch(() => { if (alive) setPrefsState("error"); });
    return () => { alive = false; };
  }, []);

  const loadCandidates = useCallback(async (reset = false) => {
    if (loadingMore.current || !prefs.is_discoverable) return;
    loadingMore.current = true;
    setCandidateState(reset ? "loading" : "ready");
    try {
      const rows = await getFriendCandidates(reset ? undefined : cursor.current);
      const heroIds = [...new Set(rows.flatMap((row) => row.preferred_heroes ?? []))];
      if (heroIds.length > 0) {
        void getHeroChipsByIds(heroIds).then((chips) => {
          setHeroMap((previous) => {
            const next = new Map(previous);
            chips.forEach((chip) => next.set(chip.id, chip));
            return next;
          });
        }).catch(() => undefined);
      }
      if (reset) setCandidates(rows);
      else setCandidates((current) => [...current, ...rows]);
      const last = rows[rows.length - 1];
      cursor.current = last ? { compatibility_score: last.compatibility_score, user_id: last.user_id } : cursor.current;
      setHasMore(rows.length === 10);
      setCandidateState("ready");
    } catch {
      setCandidateState("error");
    } finally {
      loadingMore.current = false;
    }
  }, [prefs.is_discoverable]);

  useEffect(() => {
    if (prefsState !== "ready") return;
    cursor.current = undefined;
    setCandidates([]);
    if (prefs.is_discoverable) void loadCandidates(true);
    else setCandidateState("ready");
  }, [prefsState, prefs.is_discoverable, refreshKey, loadCandidates]);

  const current = candidates[0];
  const onboarding = useDraftOnboarding(tab === "discover" && candidateState === "ready" && !!current, FRIEND_ONBOARDING_KEY);
  const heroChips = current
    ? current.preferred_heroes.map((id) => heroMap.get(id)).filter((hero): hero is FriendHeroChip => Boolean(hero))
    : [];
  const nextCandidate = candidates[1];
  const nextHeroChips = nextCandidate
    ? nextCandidate.preferred_heroes.map((id) => heroMap.get(id)).filter((hero): hero is FriendHeroChip => Boolean(hero))
    : [];

  const refreshMatches = useCallback(async () => {
    setMatchesState("loading");
    try { setMatches(await getFriendMatches()); setMatchesState("ready"); }
    catch { setMatchesState("error"); }
  }, []);

  useEffect(() => {
    if (tab !== "matches") return;
    void refreshMatches();
    const onFocus = () => void refreshMatches();
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void refreshMatches();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [tab, refreshMatches]);

  async function choose(action: "like" | "pass") {
    if (!current || acting || swipeExit) return;
    const selectedUserId = current.user_id;
    setScoreInfoOpen(false);
    setActing(true);
    setIsDragging(false);
    setSwipeExit(action);
    setDragOffset({
      x: (action === "like" ? 1 : -1) * Math.max(420, window.innerWidth * 1.2),
      y: 0,
    });

    try {
      const result = await submitFriendSwipe(selectedUserId, action);
      if (result.matched) {
        toast.success(t("Match แล้ว! ตอนนี้ดูช่องทางติดต่อได้"));
        setTab("matches");
      }
      if (candidates.length <= 3 && hasMore) void loadCandidates(false);
    } catch (error) {
      setSwipeExit(null);
      setDragOffset({ x: 0, y: 0 });
      toast.error(error instanceof Error ? error.message : t("บันทึกการเลือกไม่สำเร็จ"));
      setRefreshKey((value) => value + 1);
    } finally {
      setActing(false);
    }
  }

  async function savePreferences() {
    setSaving(true);
    try {
      await saveFriendPreferences(prefs);
      toast.success(t("บันทึกการตั้งค่าแล้ว"));
      setPrefsState("ready");
      setRefreshKey((value) => value + 1);
      setTab("discover");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("บันทึกการตั้งค่าไม่สำเร็จ"));
    } finally { setSaving(false); }
  }

  async function reportCurrent() {
    if (!current || reportBusy) return;
    setReportBusy(true);
    try {
      await reportFriend(current.user_id, reportReason, reportDetail);
      toast.success(t("ส่งรายงานให้ทีมงานแล้ว"));
      setReportOpen(false);
      setReportDetail("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("ส่งรายงานไม่สำเร็จ"));
    } finally {
      setReportBusy(false);
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLElement>) {
    const start = pointerStart.current;
    if (!start || acting || swipeExit) return;
    setDragOffset({
      x: Math.max(-240, Math.min(240, event.clientX - start.x)),
      y: Math.max(-40, Math.min(40, (event.clientY - start.y) * 0.18)),
    });
  }

  function handlePointerUp(event: PointerEvent<HTMLElement>) {
    const start = pointerStart.current;
    if (!start) return;
    const delta = event.clientX - start.x;
    pointerStart.current = null;
    setIsDragging(false);
    if (Math.abs(delta) < 90 || acting || swipeExit) {
      setDragOffset({ x: 0, y: 0 });
      return;
    }
    void choose(delta > 0 ? "like" : "pass");
  }

  function resetCardDrag() {
    pointerStart.current = null;
    if (acting) return;
    setIsDragging(false);
    setDragOffset({ x: 0, y: 0 });
  }

  function handleCardTransitionEnd(event: TransitionEvent<HTMLElement>) {
    if (event.target !== event.currentTarget || event.propertyName !== "transform" || !swipeExit) return;
    const selectedUserId = current?.user_id;
    if (!selectedUserId) return;
    setCandidates((rows) => rows[0]?.user_id === selectedUserId ? rows.slice(1) : rows);
    promoteNextCard.current = true;
    setSwipeExit(null);
    setDragOffset({ x: 0, y: 0 });
  }

  if (prefsState === "loading") return <div className="mx-auto max-w-2xl animate-pulse space-y-4"><div className="h-12 rounded-xl bg-bg-raised" /><div className="h-[28rem] rounded-3xl bg-bg-raised" /></div>;
  if (prefsState === "error") return <div className="rounded-xl border border-loss/30 p-4 text-sm text-loss">{t("โหลดการตั้งค่าหาเพื่อนไม่สำเร็จ")}</div>;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 pb-8">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold">{t("หาเพื่อนเล่น")}</h1>
          <p className="text-sm text-text-muted">{t("พบผู้เล่นที่เข้ากับสไตล์ของคุณ แล้ว Match เพื่อแลกช่องทางติดต่อ")}</p>
        </div>
        <button type="button" onClick={onboarding.show} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium text-text-muted transition-colors hover:bg-bg-raised hover:text-text"><HelpCircle className="h-4 w-4" />{t("วิธีใช้งาน")}</button>
      </header>

      <div className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-bg-surface p-1" role="tablist" aria-label={t("เมนูหาเพื่อน")}>
        {([
          ["discover", t("ค้นหา"), Heart],
          ["matches", "Match", UsersRound],
          ["preferences", t("ตั้งค่า"), SlidersHorizontal],
        ] as const).map(([key, label, Icon]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} data-tour={key === "preferences" ? "find-friend-preferences" : undefined} className={`flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors sm:text-sm ${tab === key ? "bg-accent/10 text-accent" : "text-text-muted hover:bg-bg-raised"}`}>
            <Icon className="h-4 w-4" />{label}
          </button>
        ))}
      </div>

      {tab === "discover" && (
        !prefs.is_discoverable ? (
          <section className="rounded-2xl border border-dashed border-border bg-bg-surface p-6 text-center">
            <SlidersHorizontal className="mx-auto h-8 w-8 text-accent" />
            <h2 className="mt-3 font-semibold">{t("เปิดการค้นหาเพื่อเริ่มหาเพื่อน")}</h2>
            <p className="mt-1 text-sm text-text-muted">{t("โปรไฟล์ของคุณจะแสดงต่อผู้เล่นที่ตรงเงื่อนไขการค้นหาเท่านั้น")}</p>
            <button type="button" onClick={() => setTab("preferences")} className="mt-4 min-h-11 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-fg">{t("ตั้งค่าการค้นหา")}</button>
          </section>
        ) : candidateState === "loading" ? (
          <div className="h-[30rem] animate-pulse rounded-3xl bg-bg-raised" />
        ) : candidateState === "error" ? (
          <section className="rounded-2xl border border-loss/30 p-5 text-center">
            <p className="text-sm text-loss">{t("โหลดรายชื่อผู้เล่นไม่สำเร็จ")}</p>
            <button type="button" onClick={() => { cursor.current = undefined; void loadCandidates(true); }} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-4 text-sm"><RefreshCw className="h-4 w-4" />{t("ลองอีกครั้ง")}</button>
          </section>
        ) : !current ? (
          <section className="rounded-2xl border border-dashed border-border bg-bg-surface p-7 text-center">
            <UsersRound className="mx-auto h-9 w-9 text-text-faint" />
            <h2 className="mt-3 font-semibold">{t("ยังไม่พบผู้เล่นที่ตรงเงื่อนไข")}</h2>
            <p className="mt-1 text-sm text-text-muted">{t("ลองปรับแรงก์ เลน หรือช่วงเวลาที่ต้องการเล่น")}</p>
            {hasMore && <button type="button" onClick={() => void loadCandidates(false)} className="mt-4 min-h-10 rounded-lg border border-border px-4 text-sm">{t("โหลดเพิ่ม")}</button>}
            <button type="button" onClick={() => setTab("preferences")} className="mt-4 ml-2 min-h-10 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg">{t("ปรับตัวกรอง")}</button>
          </section>
        ) : (
          <div className="relative isolate">
            {nextCandidate && <div aria-hidden="true" className="pointer-events-none absolute left-0 right-0 top-[10px] z-0 rounded-3xl border border-border bg-bg-surface shadow-[0_10px_28px_rgba(0,0,0,0.16)]">
              <ProfileCover imageUrl={nextCandidate.cover_url} rankCode={nextCandidate.rank_code} label="ROV LAB / FIND YOUR FRIEND" compact />
              <div className="relative -mt-10 flex items-end gap-3 px-4 pb-3">
                <UserAvatar name={nextCandidate.display_name} url={nextCandidate.avatar_url} className="h-20 w-20 text-2xl" />
                <div className="min-w-0 flex-1 pb-1">
                  <h2 className="break-words font-display text-xl font-bold text-text">{nextCandidate.display_name}</h2>
                  {nextCandidate.handle && <p className="text-sm text-text-muted">@{nextCandidate.handle}</p>}
                  <div className="mt-1 flex flex-wrap items-center gap-2"><RankBadge rank={nextCandidate.rank_code} showName />{nextCandidate.verified_rank && <VerifiedRankBadge />}</div>
                </div>
                <span className="absolute right-4 top-3 rounded-full border border-rift/40 bg-bg-surface/95 px-3 py-1 text-xs font-semibold text-rift shadow-sm">{t("เข้ากัน {score}%", { score: nextCandidate.compatibility_score })}</span>
              </div>
              <div className="space-y-4 p-5">
                {nextCandidate.bio && <p className="whitespace-pre-wrap break-words text-sm leading-6 text-text">{nextCandidate.bio}</p>}
                {nextCandidate.preferred_lanes.length > 0 && <div><p className="mb-2 text-xs font-semibold text-text-muted">{t("เลนหลักของผู้เล่น")}</p><LaneBadges lanes={nextCandidate.preferred_lanes} /></div>}
                {(nextCandidate.play_styles.length > 0 || nextCandidate.play_times.length > 0) && <div><p className="mb-2 text-xs font-semibold text-text-muted">{t("สไตล์และเวลาที่เล่น")}</p><div className="flex flex-wrap gap-1.5">{nextCandidate.play_styles.map((style) => <span key={style} className="rounded-full border border-border bg-bg-raised px-2.5 py-1 text-xs">{t(style === "casual" ? "สบาย ๆ" : style === "competitive" ? "จริงจัง / ไต่แรงก์" : "ฝึกฝน / เรียนรู้")}</span>)}{nextCandidate.play_times.map((time) => <span key={time} className="rounded-full border border-border bg-bg-raised px-2.5 py-1 text-xs">{t(time === "morning" ? "เช้า" : time === "afternoon" ? "บ่าย" : time === "evening" ? "เย็น" : "ดึก")}</span>)}</div></div>}
                {nextHeroChips.length > 0 && <div><p className="mb-2 text-xs font-semibold text-text-muted">{t("ฮีโร่ที่เล่นบ่อย")}</p><div className="flex flex-wrap gap-2">{nextHeroChips.map((hero) => <div key={hero.id} className="flex items-center gap-2 rounded-lg border border-border bg-bg-raised px-2 py-1.5"><HeroIcon icon={hero.icon} name={hero.name} className="h-8 w-8 rounded-md" /><span className="text-xs">{hero.name}</span></div>)}</div></div>}
                <div aria-hidden="true" className="grid grid-cols-2 gap-3 pt-1">
                  <button type="button" tabIndex={-1} disabled className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border text-sm font-semibold text-text-muted opacity-100"><X className="h-5 w-5" />Pass</button>
                  <button type="button" tabIndex={-1} disabled className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-fg opacity-100"><Heart className="h-5 w-5" />Like</button>
                </div>
              </div>
            </div>}
          <article key={current.user_id} ref={cardRef} data-tour="find-friend-card"
            onPointerDown={(event) => {
              const target = event.target as HTMLElement;
              if (target.closest("button,a,[role='menu'],[data-no-swipe]") || acting || swipeExit) return;
              pointerStart.current = { x: event.clientX, y: event.clientY };
              setIsDragging(true);
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={resetCardDrag}
            onTransitionEnd={handleCardTransitionEnd}
            style={{
              transform: swipeExit
                ? `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) rotate(${Math.max(-14, Math.min(14, dragOffset.x * 0.035))}deg)`
                : `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) rotate(${Math.max(-14, Math.min(14, dragOffset.x * 0.035))}deg)`,
              opacity: swipeExit ? 0 : 1,
              transition: isDragging ? "none" : "transform 260ms cubic-bezier(0.22, 0.75, 0.25, 1), opacity 220ms ease-out",
              touchAction: "pan-y",
            }}
            className="relative z-10 overflow-hidden rounded-3xl border border-border bg-bg-surface shadow-[0_16px_48px_rgba(0,0,0,0.18)] will-change-transform" 
          >
            {dragOffset.x > 24 && <span className="pointer-events-none absolute left-5 top-5 z-20 -rotate-12 rounded-lg border-2 border-accent px-3 py-1 text-lg font-black tracking-widest text-accent">LIKE</span>}
            {dragOffset.x < -24 && <span className="pointer-events-none absolute right-5 top-5 z-20 rotate-12 rounded-lg border-2 border-loss px-3 py-1 text-lg font-black tracking-widest text-loss">PASS</span>}
            <ProfileCover imageUrl={current.cover_url} rankCode={current.rank_code} label="ROV LAB / FIND YOUR FRIEND" compact />
            <div className="relative -mt-10 flex items-end gap-3 px-4 pb-3">
              <button type="button" data-no-swipe onClick={() => setAvatarOpen(true)} aria-label={t("ขยายรูปโปรไฟล์")} className="shrink-0 rounded-full bg-bg-surface p-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
                <UserAvatar name={current.display_name} url={current.avatar_url} className="h-20 w-20 text-2xl" eager />
              </button>
              <div className="min-w-0 flex-1 pb-1">
                <h2 className="break-words font-display text-xl font-bold text-text">{current.display_name}</h2>
                {current.handle && <p className="text-sm text-text-muted">@{current.handle}</p>}
                <div className="mt-1 flex flex-wrap items-center gap-2"><RankBadge rank={current.rank_code} showName />{current.verified_rank && <VerifiedRankBadge />}</div>
              </div>
              <div className="absolute right-4 top-3 z-30 flex items-center gap-1.5">
                <button type="button" data-no-swipe data-tour="find-friend-score" aria-expanded={scoreInfoOpen} aria-describedby={scoreInfoOpen ? "friend-compatibility-tooltip" : undefined} onClick={() => setScoreInfoOpen((open) => !open)} className="rounded-full border border-rift/40 bg-bg-surface/95 px-3 py-1 text-xs font-semibold text-rift shadow-sm">{t("เข้ากัน {score}%", { score: current.compatibility_score })}</button>
                {scoreInfoOpen && <div id="friend-compatibility-tooltip" data-no-swipe role="tooltip" className="absolute right-0 top-full mt-2 w-[min(18rem,calc(100vw-3rem))] rounded-xl border border-border bg-bg-raised p-3 text-left shadow-xl">
                  <p className="text-xs font-semibold text-text">{t("วิธีคิดคะแนนความเข้ากัน")}</p>
                  <p className="mt-1 text-xs leading-5 text-text-muted">{t("คะแนนมาจากการเปรียบเทียบข้อมูลของทั้งสองฝ่าย ไม่ใช่คะแนนฝีมือ")}</p>
                  <p className="mt-1 text-xs leading-5 text-text-muted">{t("จะได้คะแนนในด้านที่ข้อมูลตรงกันและมีการตั้งค่าไว้เท่านั้น")}</p>
                  <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-text-muted">
                    <span>{t("แรงก์")} <b className="text-text">30%</b></span><span>{t("Lane")} <b className="text-text">30%</b></span>
                    <span>{t("เวลาเล่น")} <b className="text-text">20%</b></span><span>{t("สไตล์การเล่น")} <b className="text-text">15%</b></span>
                    <span>{t("ฮีโร่ที่ชอบ")} <b className="text-text">5%</b></span>
                  </div>
                </div>}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button type="button" aria-label={t("ตัวเลือกโปรไฟล์")} data-no-swipe className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-bg-surface/90 text-text-faint shadow-sm hover:bg-bg-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
                      <MoreHorizontal className="h-5 w-5" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setReportOpen(true)}>
                      <Flag className="h-4 w-4" />{t("รายงานโปรไฟล์นี้")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
            <div className="space-y-4 p-5">
              {current.bio && <p className="whitespace-pre-wrap break-words text-sm leading-6 text-text">{current.bio}</p>}
              {current.preferred_lanes.length > 0 && <div><p className="mb-2 text-xs font-semibold text-text-muted">{t("เลนหลักของผู้เล่น")}</p><LaneBadges lanes={current.preferred_lanes} /></div>}
              {(current.play_styles.length > 0 || current.play_times.length > 0) && <div><p className="mb-2 text-xs font-semibold text-text-muted">{t("สไตล์และเวลาที่เล่น")}</p><div className="flex flex-wrap gap-1.5">{current.play_styles.map((style) => <span key={style} className="rounded-full border border-border bg-bg-raised px-2.5 py-1 text-xs">{t(style === "casual" ? "สบาย ๆ" : style === "competitive" ? "จริงจัง / ไต่แรงก์" : "ฝึกฝน / เรียนรู้")}</span>)}{current.play_times.map((time) => <span key={time} className="rounded-full border border-border bg-bg-raised px-2.5 py-1 text-xs">{t(time === "morning" ? "เช้า" : time === "afternoon" ? "บ่าย" : time === "evening" ? "เย็น" : "ดึก")}</span>)}</div></div>}
              {heroChips.length > 0 && <div><p className="mb-2 text-xs font-semibold text-text-muted">{t("ฮีโร่ที่เล่นบ่อย")}</p><div className="flex flex-wrap gap-2">{heroChips.map((hero) => <div key={hero.id} className="flex items-center gap-2 rounded-lg border border-border bg-bg-raised px-2 py-1.5"><HeroIcon icon={hero.icon} name={hero.name} className="h-8 w-8 rounded-md" /><span className="text-xs">{hero.name}</span></div>)}</div></div>}
              <div data-tour="find-friend-actions" className="grid grid-cols-2 gap-3 pt-1">
                <button type="button" disabled={acting || !!swipeExit} onClick={() => void choose("pass")} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border text-sm font-semibold text-text-muted disabled:opacity-50"><X className="h-5 w-5" />Pass</button>
                <button type="button" disabled={acting || !!swipeExit} onClick={() => void choose("like")} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-fg disabled:opacity-50">{acting ? <Loader2 className="h-5 w-5 animate-spin" /> : <Heart className="h-5 w-5" />}Like</button>
              </div>

            </div>
          </article>
          </div>
        )
      )}

      {onboarding.open && <DraftOnboarding onClose={onboarding.close} steps={FRIEND_ONBOARDING_STEPS} />}

      <ProfileImageLightbox open={avatarOpen} src={current?.avatar_url} alt={t("รูปโปรไฟล์ของ {name}", { name: current?.display_name ?? "" })} fallback={(current?.display_name ?? "?").slice(0, 1)} onClose={() => setAvatarOpen(false)} />

      {reportOpen && current && (
        <Modal title={t("รายงานโปรไฟล์นี้")} onClose={() => { if (!reportBusy) setReportOpen(false); }}>
          <div className="space-y-4">
            <p className="text-sm text-text-muted">{t("เลือกเหตุผลที่ต้องการรายงาน ทีมงานจะตรวจสอบข้อมูลนี้")}</p>
            <label className="block text-sm text-text-muted">
              {t("เหตุผลในการรายงาน")}
              <Select value={reportReason} onChange={(event) => setReportReason(event.target.value as typeof reportReason)} className="mt-1 w-full">
                <option value="spam">{t("สแปม / โฆษณา")}</option>
                <option value="harassment">{t("คุกคาม / รบกวน")}</option>
                <option value="inappropriate">{t("เนื้อหาไม่เหมาะสม")}</option>
                <option value="scam">{t("หลอกลวง")}</option>
                <option value="other">{t("อื่น ๆ")}</option>
              </Select>
            </label>
            <label className="block text-sm text-text-muted">
              {t("รายละเอียดเพิ่มเติม (ไม่บังคับ)")}
              <Textarea value={reportDetail} onChange={(event) => setReportDetail(event.target.value)} rows={3} maxLength={500} className="mt-1 w-full resize-y" placeholder={t("ระบุรายละเอียด...")} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={reportBusy} onClick={() => setReportOpen(false)} className="min-h-11 rounded-lg border border-border px-4 text-sm">{t("ยกเลิก")}</button>
              <button type="button" disabled={reportBusy} onClick={() => void reportCurrent()} className="min-h-11 rounded-lg border border-loss/40 bg-loss/10 px-4 text-sm font-semibold text-loss-fg hover:bg-loss/15 disabled:opacity-50">{reportBusy ? t("กำลังส่ง…") : t("ส่งรายงาน")}</button>
            </div>
          </div>
        </Modal>
      )}

      {tab === "matches" && (
        matchesState === "loading" ? <div className="h-40 animate-pulse rounded-2xl bg-bg-raised" /> :
        matchesState === "error" ? <div className="rounded-xl border border-loss/30 p-4 text-sm text-loss">{t("โหลดรายการ Match ไม่สำเร็จ")} <button type="button" onClick={() => void refreshMatches()} className="ml-2 underline">{t("ลองอีกครั้ง")}</button></div> :
        matches.length === 0 ? <section className="rounded-2xl border border-dashed border-border p-7 text-center"><UsersRound className="mx-auto h-8 w-8 text-text-faint" /><h2 className="mt-3 font-semibold">{t("ยังไม่มี Match")}</h2><p className="mt-1 text-sm text-text-muted">{t("เมื่อคุณและผู้เล่นอีกคนกด Like ให้กัน จะปรากฏที่นี่")}</p><button type="button" onClick={() => setTab("discover")} className="mt-4 min-h-10 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg">{t("ค้นหาเพื่อน")}</button></section> :
        <div className="space-y-3">{matches.map((match) => <MatchCard key={match.match_id} match={match} onRefresh={() => void refreshMatches()} />)}</div>
      )}

      {tab === "preferences" && (
        <section className="space-y-5 rounded-2xl border border-border bg-bg-surface p-4 sm:p-5">
          <div>
            <h2 className="font-semibold">{t("การมองเห็นโปรไฟล์")}</h2>
            <label className="mt-3 flex min-h-12 items-center gap-3 rounded-xl border border-border bg-bg-raised px-3">
              <input type="checkbox" checked={prefs.is_discoverable} onChange={(event) => setPrefs((p) => ({ ...p, is_discoverable: event.target.checked }))} className="h-4 w-4 accent-accent" />
              <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{t("เปิดให้ค้นหาเจอ")}</span><span className="block text-xs text-text-faint">{t("ทุกคนที่ตรงเงื่อนไขค้นหา")}</span></span>
            </label>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">{t("แรงก์ที่ต้องการเล่นด้วย")}</h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {RANKS.map(([value, label]) => <label key={value} className="flex min-h-10 items-center gap-2 rounded-lg border border-border px-2 text-xs"><input type="checkbox" checked={prefs.preferred_ranks.includes(value)} onChange={() => setPrefs((p) => ({ ...p, preferred_ranks: toggle(p.preferred_ranks, value) }))} />{label}</label>)}
            </div>
            <p className="mt-1 text-[11px] text-text-faint">{t("ไม่เลือก = ไม่จำกัดแรงก์")}</p>
          </div>
          <div><h3 className="mb-2 text-sm font-semibold">{t("เลนที่ต้องการ")}</h3><LaneMultiSelect value={prefs.preferred_lanes} onToggle={(lane) => setPrefs((p) => ({ ...p, preferred_lanes: toggle(p.preferred_lanes, lane) }))} /></div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">{t("แนวการเล่น")}</h3>
            <div className="flex flex-wrap gap-2">{STYLES.map(([value, label]) => <label key={value} className="flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm"><input type="checkbox" checked={prefs.play_styles.includes(value)} onChange={() => setPrefs((p) => ({ ...p, play_styles: toggle(p.play_styles, value) }))} />{t(label)}</label>)}</div>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">{t("ช่วงเวลาที่เล่น")}</h3>
            <div className="grid grid-cols-2 gap-2">{TIMES.map(([value, label]) => <label key={value} className="flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm"><input type="checkbox" checked={prefs.play_times.includes(value)} onChange={() => setPrefs((p) => ({ ...p, play_times: toggle(p.play_times, value) }))} />{t(label)}</label>)}</div>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">{t("การใช้เสียง")}</h3>
            <Select value={prefs.voice_preference} onChange={(event) => setPrefs((p) => ({ ...p, voice_preference: event.target.value as FriendPreferences["voice_preference"] }))}>
              <option value="any">{t("ได้ทั้งสองแบบ")}</option><option value="voice">{t("ต้องการคุยด้วยเสียง")}</option><option value="no_voice">{t("ไม่ใช้เสียง")}</option>
            </Select>
          </div>
          <button type="button" disabled={saving} onClick={() => void savePreferences()} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-fg disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{t("บันทึกการตั้งค่า")}</button>
        </section>
      )}
    </div>
  );
}
