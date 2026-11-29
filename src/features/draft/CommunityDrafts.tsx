import { useCallback, useEffect, useState } from "react";
import { Users } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useToast } from "@/components/ui/toast";
import { useAsync } from "@/hooks/useAsync";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { HeroIcon } from "@/components/HeroIcon";
import { CreatorIdentity } from "@/components/CreatorIdentity";
import { Modal } from "@/features/community/Modal";
import { ReactionButtons } from "@/features/community/ReactionButtons";
import { CommunityContentMenu } from "@/features/community/CommunityContentMenu";
import { useCommunityList } from "@/features/community/useCommunityList";
import { useDebounced } from "@/features/community/useDebounced";
import { copyName, timeAgo } from "@/features/community/format";
import { applyReaction, type Reaction } from "@/features/community/reactions";
import {
  createDraftCopy,
  DRAFT_NAME_MAX,
  getCommunityDraft,
  listCommunityDrafts,
  reactToDraft,
  type CommunityDraftSummary,
  type CommunitySort,
} from "@/services/draftSeries";
import type { HeroSummary } from "@/types/hero";
import { isGameEmpty, type DraftSeries } from "./series";
import { FORMAT_LABEL } from "./SeriesBar";
import { MiniHero } from "./MiniHero";
import { useCoachQuickChats, type QuickChat } from "@/features/coach/CoachChatContext";
import { SearchField } from "@/components/ui/search-field";
import { Select } from "@/components/ui/select";
import { t as tr } from "@/i18n";

const SORTS: { value: CommunitySort; label: string }[] = [
  { value: "new", label: "ล่าสุด" },
  { value: "popular", label: "ยอดนิยม" },
  { value: "liked", label: "ถูกใจมากที่สุด" },
];

export function CommunityDrafts({
  heroes,
  onOpenCopy,
  canReplace,
  openId,
  onOpenIdClosed,
}: {
  heroes: HeroSummary[];
  /** Called with a brand-new copy for the user; the original snapshot is never modified. */
  onOpenCopy: (c: { series: DraftSeries; name: string; description: string; draftId: string | null }) => void;
  /** Asks the user before unsaved editor work is replaced; resolve false to cancel the load. */
  canReplace: () => Promise<boolean>;
  /** Community draft to open straight away (from a share link /draft/<id>). */
  openId?: string | null;
  /** The opened share-link draft was closed or loaded: the page drops the id from the URL. */
  onOpenIdClosed?: () => void;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const [sort, setSort] = useState<CommunitySort>("new");
  const [query, setQuery] = useState("");
  const q = useDebounced(query, 300);
  const [viewId, setViewId] = useState<string | null>(openId ?? null);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const list = useCommunityList((offset, limit) => listCommunityDrafts({ sort, q, offset, limit }), [sort, q]);

  // Coach ใช้รายการ Community ที่โหลดอยู่แล้ว และดึง snapshot เต็มเฉพาะ Draft ที่คำถามระบุ
  const ensureCommunityDraftContext = useCallback(async (question: string): Promise<QuickChat[] | null> => {
    if (!/(draft|ดราฟต์|community draft|คอมมูนิตี้ดราฟต์|ซีรีส์|series)/i.test(question)) return null;
    if (list.status !== "ready") throw new Error(tr("ข้อมูล Community Draft ยังโหลดไม่เสร็จ กรุณาลองอีกครั้ง"));
    const normalized = question.trim().toLocaleLowerCase();
    const matched = list.items.find((draft) => draft.title && normalized.includes(draft.title.toLocaleLowerCase()))
      ?? (list.items.length === 1 && !list.hasMore ? list.items[0] : null);
    if (matched) {
      const draft = await getCommunityDraft(matched.id);
      return [{
        id: "community-draft-detail",
        label: `Community: ${matched.title}`,
        prompt: question,
        context: {
          source: "community-draft",
          title: draft.title,
          description: draft.description,
          series: draft.series,
          format: draft.format,
          globalBanPick: draft.globalBanPick,
        },
      }];
    }
    return [{
      id: "community-draft-list",
      label: "Community Draft",
      prompt: question,
      context: {
        source: "community-draft-list",
        sort,
        search: q,
        drafts: list.items.map((draft) => ({
          title: draft.title, description: draft.description, author: draft.authorName,
          format: draft.format, globalBanPick: draft.globalBanPick, likes: draft.likes,
          publishedAt: draft.publishedAt,
        })),
        hasMore: list.hasMore,
        note: tr("รายการนี้เป็นข้อมูลหน้าปัจจุบัน หากต้องการวิเคราะห์ Draft ฉบับเต็ม ให้ระบุชื่อ Draft ที่ต้องการ"),
      },
    }];
  }, [list.status, list.items, list.hasMore, sort, q]);
  useCoachQuickChats([], `community-drafts:${sort}:${q}`, list.status === "ready" ? ensureCommunityDraftContext : undefined);

  useEffect(() => {
    if (openId) setViewId(openId);
  }, [openId]);

  const closeView = () => {
    if (openId && viewId === openId) onOpenIdClosed?.();
    setViewId(null);
  };

  async function setReaction(item: CommunityDraftSummary, next: Reaction) {
    if (!user) {
      toast.info(tr("เข้าสู่ระบบเพื่อกด ถูกใจ / ไม่ถูกใจ"));
      return;
    }
    const prev = item.myValue;
    const apply = (value: Reaction, counts: { likes: number; dislikes: number }) =>
      list.setItems((cur) => cur.map((x) => (x.id === item.id ? { ...x, myValue: value, ...counts } : x)));
    apply(next, applyReaction({ likes: item.likes, dislikes: item.dislikes }, prev, next));
    setPending((s) => new Set(s).add(item.id));
    try {
      await reactToDraft(item.id, user.id, next);
    } catch {
      apply(prev, { likes: item.likes, dislikes: item.dislikes }); // revert
      toast.error(tr("บันทึกการกดไม่สำเร็จ"));
    } finally {
      setPending((s) => {
        const n = new Set(s);
        n.delete(item.id);
        return n;
      });
    }
  }

  async function loadPreset(item: CommunityDraftSummary) {
    if (!(await canReplace())) return;
    try {
      const full = await getCommunityDraft(item.id);
      const name = copyName(full.title, DRAFT_NAME_MAX);
      if (!user) {
        // Not signed in: open an unsaved copy in the editor (saving it later asks to sign in).
        onOpenCopy({ series: full.series, name, description: full.description, draftId: null });
        toast.info(tr("โหลดเป็นสำเนาในตัวแก้ไขแล้ว เข้าสู่ระบบเพื่อบันทึกไว้ใน Draft ของฉัน"));
        return;
      }
      const id = await createDraftCopy(user.id, { name: full.title, description: full.description, series: full.series });
      onOpenCopy({ series: full.series, name, description: full.description, draftId: id });
      toast.success(tr("เพิ่ม “{name}” ไว้ใน Draft ของฉันแล้ว", { name }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr("โหลด Draft ไม่สำเร็จ"));
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder={tr("ค้นหาชื่อ Draft หรือผู้สร้าง")}
          ariaLabel={tr("ค้นหา Community Draft")}
          className="min-w-0 flex-1"
        />
        <Select value={sort} onChange={(e) => setSort(e.target.value as CommunitySort)} aria-label={tr("เรียงตาม")} className="w-auto min-w-[8rem]">
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>{tr(s.label)}</option>
          ))}
        </Select>
      </div>

      {list.status === "loading" && <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>}
      {list.status === "error" && <ErrorState message={tr("ไม่สามารถโหลด Draft ได้")} onRetry={list.retry} />}
      {list.status === "ready" && list.items.length === 0 && (
        <EmptyState
          icon={Users}
          title={q.trim() ? tr("ไม่พบ Draft ที่ตรงกับคำค้น") : tr("ยังไม่มี Community Draft")}
          description={q.trim() ? tr("ลองเปลี่ยนคำค้น") : tr("ลองสร้าง Draft ของคุณเองแล้วแชร์ให้ชุมชน")}
        />
      )}
      {list.status === "ready" && list.items.length > 0 && (
        <ul className="space-y-2">
          {list.items.map((it) => (
            <li key={it.id} className="rounded-card border border-border bg-bg-surface p-3">
              <div className="flex items-start justify-between gap-2"><p className="min-w-0 truncate font-medium">{it.title}</p><CommunityContentMenu kind="draft" contentId={it.id} onModerated={() => list.setItems((current) => current.filter((item) => item.id !== it.id))} /></div>
              <p className="text-xs text-text-faint">
                {FORMAT_LABEL[it.format]}
                {it.format !== "single" && it.globalBanPick ? " · Global Ban Pick" : ""} {" "}{tr("· เผยแพร่ {timeAgo}", { timeAgo: timeAgo(it.publishedAt) })}
                {it.version > 1 ? tr(" · อัปเดต v{version}", { version: it.version }) : ""}
              </p>
              <CreatorIdentity userId={it.ownerId} handle={it.handle} name={it.authorName} avatarUrl={it.avatarUrl} verifiedCategory={it.verifiedCategory} isSupporter={it.isSupporter} verifiedRank={it.verifiedRank} rankCode={it.rankCode} compact />
              {it.description && <p className="mt-1 line-clamp-2 text-xs text-text-muted">{it.description}</p>}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2"><ReactionButtons likes={it.likes} dislikes={it.dislikes} value={it.myValue} disabled={pending.has(it.id)} onChange={(n) => void setReaction(it, n)} /></div>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => setViewId(it.id)} className="rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-bg-raised">
                    {tr("ดู Draft")}</button>
                  <button type="button" onClick={() => void loadPreset(it)} className="rounded-lg bg-accent px-2.5 py-1.5 text-xs font-semibold text-accent-fg">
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
          onClick={() => list.loadMore().catch(() => toast.error(tr("โหลดเพิ่มไม่สำเร็จ")))}
          className="w-full rounded-lg border border-border py-2 text-sm text-text-muted hover:text-text disabled:opacity-60"
        >
          {list.loadingMore ? tr("กำลังโหลด…") : tr("โหลดเพิ่ม")}
        </button>
      )}

      {viewId && (
        <DraftViewModal
          id={viewId}
          heroes={heroes}
          onClose={closeView}
          onLoad={(it) => {
            closeView();
            void loadPreset(it);
          }}
        />
      )}
    </div>
  );
}

function DraftViewModal({
  id,
  heroes,
  onClose,
  onLoad,
}: {
  id: string;
  heroes: HeroSummary[];
  onClose: () => void;
  onLoad: (it: CommunityDraftSummary) => void;
}) {
  const state = useAsync(() => getCommunityDraft(id), [id]);
  const bySlug = new Map(heroes.map((h) => [h.slug, h]));
  return (
    <Modal title={state.status === "success" ? state.data.title : "Draft"} onClose={onClose} wide>
      {state.status === "loading" && <Skeleton className="h-40" />}
      {state.status === "error" && <ErrorState message={tr("ไม่สามารถโหลด Draft ได้")} onRetry={state.refetch} />}
      {state.status === "success" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CreatorIdentity userId={state.data.ownerId} handle={state.data.handle} name={state.data.authorName} avatarUrl={state.data.avatarUrl} verifiedCategory={state.data.verifiedCategory} isSupporter={state.data.isSupporter} verifiedRank={state.data.verifiedRank} rankCode={state.data.rankCode} compact />
            <span className="text-xs text-text-faint">{FORMAT_LABEL[state.data.format]}{state.data.format !== "single" && state.data.globalBanPick ? " · Global Ban Pick" : ""}</span>
          </div>
          {state.data.description && <p className="text-sm text-text-muted">{state.data.description}</p>}
          {state.data.series.games.filter((g) => !isGameEmpty(g)).length === 0 && <p className="text-sm text-text-faint">{tr("Draft นี้ยังไม่มีฮีโร่")}</p>}
          {state.data.series.games.map((g) =>
            isGameEmpty(g) ? null : (
              <section key={g.gameNumber} className="space-y-2 rounded-card border border-border p-3">
                <h3 className="font-display text-sm font-semibold">Game {g.gameNumber}</h3>
                {(["mine", "enemy"] as const).map((t) => (
                  <div key={t} className="space-y-1">
                    <p className="text-xs text-text-faint">{t === "mine" ? tr("ทีมผู้สร้าง") : tr("ทีมคู่แข่ง")}</p>
                    {/* ไอคอน pick ขยายตามความกว้าง (grid 5 คอลัมน์, aspect-square) แทนชิป 24px ชิดซ้าย ไม่เหลือที่ว่างขวา */}
                    <div className="grid max-w-80 grid-cols-5 gap-1.5">
                      {g[t].picks.map((s, i) => {
                        if (!s) return null;
                        const hero = bySlug.get(s);
                        const name = hero?.nameTh ?? s;
                        return (
                          <div key={`${s}-${i}`} title={name}>
                            <HeroIcon icon={hero?.icon} name={hero?.name ?? s} className="aspect-square h-auto w-full rounded-md" />
                          </div>
                        );
                      })}
                    </div>
                    {g[t].bans.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-text-faint">{tr("แบน")}</span>
                        {g[t].bans.map((s) => <MiniHero key={s} hero={bySlug.get(s)} fallback={s} className="opacity-70" showName={false} />)}
                      </div>
                    )}
                  </div>
                ))}
              </section>
            )
          )}
          <div className="flex justify-end">
            <button type="button" onClick={() => onLoad(state.data)} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg">
              Load Preset
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
