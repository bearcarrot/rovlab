import { Button } from "@/components/ui/button";
import { useEffect, useMemo, useState } from "react";
import { ExternalLink, ShieldCheck, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import {
  deleteCommunityContent,
  listCommunityContent,
  listPublishedBuilds,
  listAdminCommunityMacros,
  listAdminCommunityGuides,
  setAdminMacroHidden,
  deleteAdminMacro,
  setAdminGuideHidden,
  deleteAdminGuide,
  MODERATION_LIMIT,
  RATIO_MIN_VOTES,
  setCommunityHidden,
  sortByReactions,
  type ModerationKind,
  type ModerationSort,
} from "@/services/adminModeration";
import { buildError, deleteBuild, setBuildHidden } from "@/services/userBuilds";
import { useAsync } from "@/hooks/useAsync";
import { usePersistedState } from "@/hooks/usePersistedState";
import { useToast } from "@/components/ui/toast";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { FilterChip } from "@/components/ui/filter-chip";
import { CreatorIdentity } from "@/components/CreatorIdentity";
import type { PublicAuthor } from "@/services/publicAuthors";
import { Switch } from "@/features/community/Switch";
import { confirmDialog } from "@/features/community/confirm";
import { useDebounced } from "@/features/community/useDebounced";
import { timeAgo } from "@/features/community/format";
import { AdminCombos } from "@/pages/AdminCombos";
import { uuidToShortId } from "@/features/share/shareId";

// แท็บที่ใช้ตารางรายการร่วมกัน (ซ่อน/ลบ) — Combo มีหน้าจอของตัวเอง (AdminCombos) จึงแยกเป็นชนิดของชิปด้านนอกอย่างเดียว
type Tab = ModerationKind | "build" | "macro" | "guide";
export type CommunityTab = Tab | "combo";
const TABS: [CommunityTab, string][] = [
  ["draft", "Draft"],
  ["tier_list", "Tier List"],
  ["build", "Item Build"],
  ["combo", "Combo"],
  ["macro", "Macro"],
  ["guide", "คู่มือ"],
];
const SORTS: [ModerationSort, string][] = [
  ["newest", "ล่าสุด"],
  ["dislikes", "ไม่ถูกใจมากสุด"],
  ["ratio", "สัดส่วนไม่ถูกใจสูงสุด"],
];
const NOUN: Record<Tab, string> = { draft: "Draft", tier_list: "Tier List", build: "บิลด์", macro: "Macro", guide: "คู่มือ" };
const HREF: Record<Tab, string> = { draft: "/draft/", tier_list: "/tier-list/", build: "/build/view/", macro: "/macro/", guide: "/learn/" };
const DELETE_NOTE: Record<Tab, string> = {
  draft: "จะถูกลบออกจาก Community ถาวร (รวมถึงคะแนนถูกใจ/ไม่ถูกใจ) เจ้าของยังมีต้นฉบับส่วนตัวอยู่",
  tier_list: "จะถูกลบออกจาก Community ถาวร (รวมถึงคะแนนถูกใจ/ไม่ถูกใจ) เจ้าของยังมีต้นฉบับส่วนตัวอยู่",
  build: "จะถูกลบถาวรจากบัญชีของเจ้าของด้วย (รวมถึงคะแนนถูกใจ/ไม่ถูกใจ) กู้คืนไม่ได้",
  macro: "จะถูกนำออกจาก Community และลบออกจาก Cloud ของเจ้าของ กู้คืนไม่ได้",
  guide: "จะถูกลบถาวรจาก Community และบัญชีของผู้เขียน กู้คืนไม่ได้",
};

const ICON_BTN = "inline-flex h-9 w-9 shrink-0 items-center justify-center p-0 rounded-lg border border-border text-text-muted hover:text-text disabled:opacity-60";

interface Row {
  id: string;
  title: string;
  author: PublicAuthor | null;
  sub: string;
  hidden: boolean;
  /** แสดงเฉพาะเมื่อมีคนโหวตอย่างน้อย 1 ครั้ง (draft / tier list / item build) */
  votes?: { likes: number; dislikes: number };
  href?: string;
}

const KIND_DETAIL: Record<string, string> = { single: "เกมเดียว", bo3: "BO3", bo5: "BO5", bo7: "BO7" };

async function loadRows(tab: Tab, search: string, sort: ModerationSort): Promise<{ rows: Row[]; capped: boolean }> {
  if (tab === "macro") {
    const list = await listAdminCommunityMacros(search);
    return { rows: list.map((m) => ({ id: m.id, title: m.title, author: m.author, sub: [`${m.stepCount} Steps`, `v${m.version}`, `เผยแพร่ ${timeAgo(m.publishedAt)}`].join(" · "), hidden: m.hidden, href: `/macro/${uuidToShortId(m.id)}` })), capped: list.length >= MODERATION_LIMIT };
  }
  if (tab === "guide") {
    const list = await listAdminCommunityGuides(search);
    return { rows: list.map((g) => ({ id: g.id, title: g.title, author: g.author, sub: [g.excerpt, g.publishedAt ? `เผยแพร่ ${timeAgo(g.publishedAt)}` : ""].filter(Boolean).join(" · "), hidden: g.hidden, href: `/learn/${g.slug}` })), capped: list.length >= MODERATION_LIMIT };
  }
  if (tab === "build") {
    const needle = search.trim().toLowerCase();
    const list = await listPublishedBuilds();
    const filtered = list.filter((b) => needle === "" || b.name.toLowerCase().includes(needle) || b.heroName.toLowerCase().includes(needle));
    // Item Build โหลดมาทั้งชุด (≤ 200) แล้วเรียงฝั่งหน้า — ต่างจาก Draft/Tier List ที่เรียงที่ SQL
    const rows = sortByReactions(filtered, sort).map((b) => ({
      id: b.id,
      title: b.name,
      author: b.author,
      sub: [b.heroName, b.publishedAt ? `เผยแพร่ ${timeAgo(b.publishedAt)}` : ""].filter(Boolean).join(" · "),
      hidden: b.hidden,
      votes: b.likes + b.dislikes > 0 ? { likes: b.likes, dislikes: b.dislikes } : undefined,
    }));
    return { rows, capped: list.length >= 200 };
  }
  const list = await listCommunityContent(tab, search, sort);
  const rows = list.map((it) => {
    const detail =
      tab === "draft"
        ? (it.detail ? (KIND_DETAIL[it.detail] ?? it.detail) : "")
        : [it.detail, it.heroCount != null ? `${it.heroCount} ฮีโร่` : ""].filter(Boolean).join(" · ");
    return {
      id: it.id,
      title: it.title,
      author: it.author,
      sub: [detail, `เผยแพร่ ${timeAgo(it.publishedAt)}`].filter(Boolean).join(" · "),
      hidden: it.hidden,
      votes: it.likes + it.dislikes > 0 ? { likes: it.likes, dislikes: it.dislikes } : undefined,
    };
  });
  return { rows, capped: list.length >= MODERATION_LIMIT };
}

// แท็บ Community ในหน้าแอดมิน: ซ่อน / ลบถาวร Community Draft, Community Tier List และ Item Build ที่ผู้ใช้เผยแพร่ + จัดการ Combo (ชิป "Combo" → AdminCombos)
// สิทธิ์บังคับที่ DB: RPC ตรวจ is_admin() / RLS + trigger ของ user_builds / user_combos
export function AdminCommunity({ initialTab }: { initialTab?: CommunityTab }) {
  const [tab, setTab] = usePersistedState<CommunityTab>("admin:community:tab", initialTab ?? "draft");
  useEffect(() => { if (initialTab !== undefined) setTab(initialTab); }, [initialTab, setTab]);
  return (
    <div className="space-y-4 pb-4">
      <div>
        <h2 className="font-display text-lg font-semibold">Community</h2>
        <p className="mt-1 text-sm text-text-muted">
          “ซ่อน” = ไม่แสดงให้ใครนอกจากเจ้าของและแอดมิน (เลิกซ่อนได้) · “ลบถาวร” = กู้คืนไม่ได้
        </p>
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 no-scrollbar sm:mx-0 sm:px-0" role="group" aria-label="ประเภทเนื้อหา">
        {TABS.map(([k, label]) => (
          <FilterChip key={k} active={tab === k} onClick={() => setTab(k)} label={label} />
        ))}
      </div>

      {tab === "combo" ? <AdminCombos /> : <ModerationPanel tab={tab} />}
    </div>
  );
}

// การเรียง (ล่าสุด / ไม่ถูกใจมากสุด / สัดส่วนไม่ถูกใจ): Draft / Tier List ทำที่ SQL เพราะลิสต์ถูกจำกัด 100 รายการ · Item Build เรียงฝั่งหน้าจากที่โหลดมา (≤ 200)
function ModerationPanel({ tab }: { tab: Tab }) {
  const toast = useToast();
  const [query, setQuery] = usePersistedState<string>(`admin:community:${tab}:query`, "");
  const search = useDebounced(query, 300);
  const [sort, setSort] = usePersistedState<ModerationSort>(`admin:community:${tab}:sort`, "newest");
  const [onlyHidden, setOnlyHidden] = usePersistedState<boolean>(`admin:community:${tab}:hidden`, false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const q = useAsync(() => loadRows(tab, search, sort), [tab, search, sort], { keepPreviousDataOnRefetch: true });

  // Keep moderation changes local after a successful save; the next normal load remains the source of truth.
  const [hiddenOverrides, setHiddenOverrides] = useState<Record<string, boolean>>({});
  const shown = useMemo(() => {
    if (q.status !== "success") return [];
    const rows = q.data.rows.map((r) =>
      hiddenOverrides[r.id] === undefined ? r : { ...r, hidden: hiddenOverrides[r.id] }
    );
    return onlyHidden ? rows.filter((r) => r.hidden) : rows;
  }, [q, onlyHidden, hiddenOverrides]);

  async function fail(e: unknown, fallback: string) {
    toast.error(tab === "build" ? buildError(e, fallback) : e instanceof Error ? e.message : fallback);
  }

  async function toggleHidden(r: Row, hidden: boolean) {
    const previousHidden = r.hidden;
    setHiddenOverrides((current) => ({ ...current, [r.id]: hidden }));
    setBusyId(r.id);
    try {
      if (tab === "build") await setBuildHidden(r.id, hidden);
      else if (tab === "macro") await setAdminMacroHidden(r.id, hidden);
      else if (tab === "guide") await setAdminGuideHidden(r.id, hidden);
      else await setCommunityHidden(tab, r.id, hidden);
      toast.success(hidden ? "ซ่อนแล้ว" : "เลิกซ่อนแล้ว");
    } catch (e) {
      setHiddenOverrides((current) => ({ ...current, [r.id]: previousHidden }));
      await fail(e, "ทำรายการไม่สำเร็จ");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(r: Row) {
    const ok = await confirmDialog({ title: `ลบ ${NOUN[tab]} นี้?`, message: `“${r.title}” ${DELETE_NOTE[tab]}`, confirmLabel: "ลบถาวร", danger: true });
    if (!ok) return;
    setBusyId(r.id);
    try {
      if (tab === "build") await deleteBuild(r.id);
      else if (tab === "macro") await deleteAdminMacro(r.id);
      else if (tab === "guide") await deleteAdminGuide(r.id);
      else await deleteCommunityContent(tab, r.id);
      toast.success("ลบแล้ว");
      q.refetch();
    } catch (e) {
      await fail(e, "ลบไม่สำเร็จ ลองใหม่อีกครั้ง");
    } finally {
      setBusyId(null);
    }
  }

  const emptyTitle = search.trim()
    ? "ไม่พบรายการที่ตรงกับคำค้น"
    : sort === "dislikes"
      ? "ยังไม่มีรายการที่ถูกกดไม่ถูกใจ"
      : sort === "ratio"
        ? `ยังไม่มีรายการที่มีโหวตครบ ${RATIO_MIN_VOTES} ครั้งขึ้นไป`
        : `ยังไม่มี ${NOUN[tab]} ที่เผยแพร่`;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 sm:space-y-6">

      <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder={tab === "build" ? "ค้นหาชื่อบิลด์หรือฮีโร่..." : "ค้นหาชื่อหรือผู้สร้าง..."}
          ariaLabel="ค้นหา"
          className="w-full sm:min-w-0 sm:flex-1"
        />
        <FilterChip active={onlyHidden} onClick={() => setOnlyHidden(!onlyHidden)} label="ซ่อนอยู่" />
      </div>

      {tab !== "macro" && tab !== "guide" && <div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 no-scrollbar sm:mx-0 sm:px-0" role="group" aria-label="เรียงตาม">
          {SORTS.map(([k, label]) => (
            <FilterChip key={k} active={sort === k} onClick={() => setSort(k)} label={label} />
          ))}
        </div>
        {sort === "ratio" && (
          <p className="mt-1.5 text-xs text-text-faint">นับเฉพาะรายการที่มีโหวตอย่างน้อย {RATIO_MIN_VOTES} ครั้ง</p>
        )}
      </div>}

      {q.status === "loading" && (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
      )}
      {q.status === "error" && <ErrorState message={q.message} onRetry={q.refetch} />}

      {q.status === "success" && (
        <>
          <p className="text-xs text-text-muted">
            {shown.length === q.data.rows.length ? q.data.rows.length : `${shown.length}/${q.data.rows.length}`} รายการ
            {q.data.capped && " (แสดงเฉพาะรายการแรก ใช้ช่องค้นหาเพื่อหาเพิ่ม)"}
          </p>
          {q.data.rows.length === 0 && <EmptyState icon={ShieldCheck} title={emptyTitle} description="รายการที่ผู้ใช้เผยแพร่จะแสดงที่นี่" />}
          {q.data.rows.length > 0 && shown.length === 0 && <p className="text-sm text-text-faint">ไม่มีรายการที่ถูกซ่อน</p>}
          {shown.length > 0 && (
            <ul className="space-y-3">
              {shown.map((r) => (
                <li key={r.id} className="rounded-2xl border border-border bg-bg-surface p-4 shadow-[0_8px_24px_rgba(0,0,0,0.08)]">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <a href={r.href ?? `${HREF[tab]}${r.id}`} target="_blank" rel="noreferrer" className="inline-block break-words font-medium text-text hover:text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-sm" aria-label={`เปิดดู ${NOUN[tab]}: ${r.title} (แท็บใหม่)`}>{r.title}</a>
                      {r.author && <CreatorIdentity userId={r.author.id} handle={r.author.handle} name={r.author.displayName} avatarUrl={r.author.avatarUrl} verifiedCategory={r.author.verifiedCategory} isSupporter={r.author.isSupporter} verifiedRank={r.author.verifiedRank} rankCode={r.author.rankCode} compact className="mt-1" />}
                      <p className="mt-0.5 break-words text-xs text-text-muted">{r.sub}</p>
                      {r.votes && (
                        <p className="mt-1 flex items-center gap-3 text-xs text-text-muted">
                          <span className="inline-flex items-center gap-1" aria-label={`ถูกใจ ${r.votes.likes}`}>
                            <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                            {r.votes.likes}
                          </span>
                          <span className="inline-flex items-center gap-1" aria-label={`ไม่ถูกใจ ${r.votes.dislikes}`}>
                            <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                            {r.votes.dislikes}
                          </span>
                        </p>
                      )}
                    </div>
                    {r.hidden && (
                      <span className="shrink-0 rounded-full border border-loss/40 px-2 py-0.5 text-[11px] text-loss">ซ่อนอยู่</span>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-2">
                    <Switch
                      checked={r.hidden}
                      busy={busyId === r.id}
                      onChange={(v) => void toggleHidden(r, v)}
                      label="ซ่อน"
                    />
                    <div className="ml-auto flex gap-1.5">
                      <a
                        href={r.href ?? `${HREF[tab]}${r.id}`}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`เปิดดู ${NOUN[tab]} (แท็บใหม่)`}
                        className={ICON_BTN}
                      >
                        <ExternalLink className="h-4 w-4" />
                      </a>
                      <Button size="icon" type="button" aria-label={`ลบ ${NOUN[tab]}`} disabled={busyId === r.id} onClick={() => void remove(r)} className={`${ICON_BTN} hover:text-loss`}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
