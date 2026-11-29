import { useEffect, useMemo, useState } from "react";
import { Users } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import { Select } from "@/components/ui/select";
import { useAuth } from "@/features/auth/AuthContext";
import { useToast } from "@/components/ui/toast";
import { useAsync } from "@/hooks/useAsync";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { CreatorIdentity } from "@/components/CreatorIdentity";
import { Modal } from "@/features/community/Modal";
import { ReactionButtons } from "@/features/community/ReactionButtons";
import { CommunityContentMenu } from "@/features/community/CommunityContentMenu";
import { useCommunityList } from "@/features/community/useCommunityList";
import { useDebounced } from "@/features/community/useDebounced";
import { timeAgo } from "@/features/community/format";
import { applyReaction, type Reaction } from "@/features/community/reactions";
import {
  createTierListCopy,
  getCommunityTierList,
  listCommunityTierLists,
  reactToTierList,
  type CommunitySort,
  type CommunityTierListSummary,
} from "@/services/userTierLists";
import type { HeroSummary } from "@/types/hero";
import type { LaneAssign } from "./tierData";
import type { TierData } from "./tierData";
import { TierLaneView } from "./LaneGrid";
import { useCoachQuickChats } from "@/features/coach/CoachChatContext";
import { t } from "@/i18n";

const SORTS: { value: CommunitySort; label: string }[] = [
  { value: "new", label: "ล่าสุด" },
  { value: "popular", label: "ยอดนิยม" },
  { value: "liked", label: "ถูกใจมากที่สุด" },
];

export interface PresetLoad {
  name: string;
  description: string;
  patch: string;
  data: TierData;
  allowDuplicates?: boolean; // "อนุญาตให้ฮีโร่อยู่ได้หลาย Tier" of the published list (missing = false)
  lanes?: LaneAssign | null; // independent per-lane Tiers of the published list
  cloudId: string | null; // id of the new copy in My Tier Lists (null when not signed in)
}

export function CommunityTierLists({
  heroes,
  canReplace,
  onLoadPreset,
  openId,
  onOpenIdClosed,
}: {
  heroes: HeroSummary[];
  /** Asks the user before unsaved editor work is replaced; resolve false to cancel the load. */
  canReplace: () => Promise<boolean>;
  /** Receives a brand-new copy for the user; the published original is never modified. */
  onLoadPreset: (p: PresetLoad) => void;
  /** Community tier list to open straight away (from a share link /tier-list/<id>). */
  openId?: string | null;
  /** The opened share-link tier list was closed or loaded: the page drops the id from the URL. */
  onOpenIdClosed?: () => void;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const [sort, setSort] = useState<CommunitySort>("new");
  const [query, setQuery] = useState("");
  const q = useDebounced(query, 300);
  const [viewId, setViewId] = useState<string | null>(openId ?? null);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const list = useCommunityList((offset, limit) => listCommunityTierLists({ sort, q, offset, limit }), [sort, q]);
  const byId = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);

  useEffect(() => {
    if (openId) setViewId(openId);
  }, [openId]);

  const closeView = () => {
    if (openId && viewId === openId) onOpenIdClosed?.();
    setViewId(null);
  };

  async function setReaction(item: CommunityTierListSummary, next: Reaction) {
    if (!user) {
      toast.info(t("เข้าสู่ระบบเพื่อกด ถูกใจ / ไม่ถูกใจ"));
      return;
    }
    const prev = item.myValue;
    const apply = (value: Reaction, counts: { likes: number; dislikes: number }) =>
      list.setItems((cur) => cur.map((x) => (x.id === item.id ? { ...x, myValue: value, ...counts } : x)));
    apply(next, applyReaction({ likes: item.likes, dislikes: item.dislikes }, prev, next));
    setPending((s) => new Set(s).add(item.id));
    try {
      await reactToTierList(item.id, user.id, next);
    } catch {
      apply(prev, { likes: item.likes, dislikes: item.dislikes }); // revert
      toast.error(t("บันทึกการกดไม่สำเร็จ"));
    } finally {
      setPending((s) => {
        const n = new Set(s);
        n.delete(item.id);
        return n;
      });
    }
  }

  async function loadPreset(id: string) {
    if (!(await canReplace())) return;
    try {
      const full = await getCommunityTierList(id);
      if (!user) {
        // Not signed in: open an unsaved copy in the editor (saving it later asks to sign in).
        onLoadPreset({ name: full.title, description: full.description, patch: full.patch, data: full.data, allowDuplicates: full.allowDuplicates, lanes: full.lanes, cloudId: null });
        toast.info(t("โหลดเป็นสำเนาในตัวจัดอันดับแล้ว เข้าสู่ระบบเพื่อบันทึกไว้ใน Tier List ของฉัน"));
        return;
      }
      const cloudId = await createTierListCopy(user.id, {
        name: full.title,
        description: full.description,
        patch: full.patch,
        data: full.data,
        allowDuplicates: full.allowDuplicates,
        lanes: full.lanes,
      });
      onLoadPreset({ name: full.title, description: full.description, patch: full.patch, data: full.data, allowDuplicates: full.allowDuplicates, lanes: full.lanes, cloudId });
      toast.success(t("เพิ่มสำเนาไว้ใน Tier List ของฉันแล้ว"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("โหลด Tier List ไม่สำเร็จ"));
    }
  }

  const viewItem = viewId ? list.items.find((i) => i.id === viewId) : undefined;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder={t("ค้นหาชื่อ Tier List, Patch หรือผู้สร้าง")}
          ariaLabel={t("ค้นหา Community Tier List")}
          className="min-w-0 flex-1"
        />
        <Select value={sort} onChange={(e) => setSort(e.target.value as CommunitySort)} aria-label={t("เรียงตาม")} className="rounded-lg border border-border bg-bg px-2.5 py-2 text-sm">
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>{t(s.label)}</option>
          ))}
        </Select>
      </div>

      {list.status === "loading" && <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>}
      {list.status === "error" && <ErrorState message={t("ไม่สามารถโหลด Tier List ได้")} onRetry={list.retry} />}
      {list.status === "ready" && list.items.length === 0 && (
        <EmptyState
          icon={Users}
          title={q.trim() ? t("ไม่พบ Tier List ที่ตรงกับคำค้น") : t("ยังไม่มี Community Tier List")}
          description={q.trim() ? t("ลองเปลี่ยนคำค้น") : t("ลองจัด Tier List ของคุณเองแล้วเผยแพร่ให้ชุมชน")}
        />
      )}
      {list.status === "ready" && list.items.length > 0 && (
        <ul className="space-y-2">
          {list.items.map((it) => (
            <li key={it.id} className="rounded-card border border-border bg-bg-surface p-3">
              <div className="flex items-start justify-between gap-2"><p className="min-w-0 truncate font-medium">{it.title}</p><CommunityContentMenu kind="tier_list" contentId={it.id} onModerated={() => list.setItems((current) => current.filter((item) => item.id !== it.id))} /></div>
              <p className="text-xs text-text-faint">
                {it.patch ? `Patch ${it.patch} · ` : ""}
                {t("{heroCount} ฮีโร่ · เผยแพร่ {timeAgo}", { heroCount: it.heroCount, timeAgo: timeAgo(it.publishedAt) })}
                {it.version > 1 ? t(" · อัปเดต v{version}", { version: it.version }) : ""}
              </p>
              <CreatorIdentity userId={it.ownerId} handle={it.handle} name={it.authorName} avatarUrl={it.avatarUrl} verifiedCategory={it.verifiedCategory} isSupporter={it.isSupporter} verifiedRank={it.verifiedRank} rankCode={it.rankCode} compact />
              {it.description && <p className="mt-1 line-clamp-2 text-xs text-text-muted">{it.description}</p>}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2"><ReactionButtons likes={it.likes} dislikes={it.dislikes} value={it.myValue} disabled={pending.has(it.id)} onChange={(n) => void setReaction(it, n)} /></div>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => setViewId(it.id)} className="rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-bg-raised">
                    {t("ดู Tier List")}</button>
                  <button type="button" onClick={() => void loadPreset(it.id)} className="rounded-lg bg-accent px-2.5 py-1.5 text-xs font-semibold text-accent-fg">
                    Load Preset
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {list.status === "ready" && list.hasMore && (
        <button
          type="button"
          disabled={list.loadingMore}
          onClick={() => list.loadMore().catch(() => toast.error(t("โหลดเพิ่มไม่สำเร็จ")))}
          className="w-full rounded-lg border border-border py-2 text-sm text-text-muted hover:text-text disabled:opacity-60"
        >
          {list.loadingMore ? t("กำลังโหลด…") : t("โหลดเพิ่ม")}
        </button>
      )}

      {viewId && (
        <TierViewModal
          id={viewId}
          item={viewItem}
          byId={byId}
          pending={pending.has(viewId)}
          onReact={(n) => viewItem && void setReaction(viewItem, n)}
          onClose={closeView}
          onLoad={() => {
            const id = viewId;
            closeView();
            void loadPreset(id);
          }}
        />
      )}
    </div>
  );
}

function TierViewModal({
  id,
  item,
  byId,
  pending,
  onReact,
  onClose,
  onLoad,
}: {
  id: string;
  item?: CommunityTierListSummary;
  byId: Map<string, HeroSummary>;
  pending: boolean;
  onReact: (n: Reaction) => void;
  onClose: () => void;
  onLoad: () => void;
}) {
  const state = useAsync(() => getCommunityTierList(id), [id]);
  useCoachQuickChats(
    state.status === "success"
      ? [{
          id: "tier-list-analysis", label: t("วิเคราะห์ Tier List นี้"),
          prompt: t("วิเคราะห์ Tier List ของ Community ที่เปิดอยู่ อธิบายการกระจาย Tier และจุดที่น่าสังเกต โดยยึดตามรายการจริง ห้ามอ้างว่าเป็น Tier ทางการ"),
          context: {
            source: "community", name: state.data.title, description: state.data.description, patch: state.data.patch,
            tiers: state.data.data.map((row) => ({ tier: row.label, heroes: row.heroes.map((heroId) => byId.get(heroId)?.nameTh ?? heroId) })),
            lanes: Object.entries(state.data.lanes ?? {}).map(([lane, rows]) => ({ lane, tiers: Object.entries(rows).map(([rowId, ids]) => ({
              tier: state.data.data.find((row) => row.id === rowId)?.label ?? rowId,
              heroes: ids.map((heroId) => byId.get(heroId)?.nameTh ?? heroId),
            })) })),
          },
        }]
      : [],
    "tier-community:" + id,
  );
  return (
    <Modal title={state.status === "success" ? state.data.title : "Tier List"} onClose={onClose} wide>
      {state.status === "loading" && <Skeleton className="h-40" />}
      {state.status === "error" && <ErrorState message={t("ไม่สามารถโหลด Tier List ได้")} onRetry={state.refetch} />}
      {state.status === "success" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CreatorIdentity userId={state.data.ownerId} handle={state.data.handle} name={state.data.authorName} avatarUrl={state.data.avatarUrl} verifiedCategory={state.data.verifiedCategory} isSupporter={state.data.isSupporter} verifiedRank={state.data.verifiedRank} rankCode={state.data.rankCode} compact />
            {state.data.patch && <span className="text-xs text-text-faint">Patch {state.data.patch}</span>}
          </div>
          {state.data.description && <p className="text-sm text-text-muted">{state.data.description}</p>}
          <TierLaneView data={state.data.data} byId={byId} lanes={state.data.lanes} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {item ? (
              <ReactionButtons likes={item.likes} dislikes={item.dislikes} value={item.myValue} disabled={pending} onChange={onReact} />
            ) : (
              <span />
            )}
            <button type="button" onClick={onLoad} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg">
              Load Preset
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
