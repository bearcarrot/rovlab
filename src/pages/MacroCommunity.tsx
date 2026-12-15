import { useEffect, useRef, useState } from "react";
import { Download, Eye } from "lucide-react";
import { Link } from "react-router-dom";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { CreatorIdentity } from "@/components/CreatorIdentity";
import { CommunityContentMenu } from "@/features/community/CommunityContentMenu";
import { LoadMoreButton } from "@/features/community/LoadMoreButton";
import { Modal } from "@/features/community/Modal";
import { useCommunityList } from "@/features/community/useCommunityList";
import { useDebounced } from "@/features/community/useDebounced";
import { useToast } from "@/components/ui/toast";
import { timeAgo } from "@/features/community/format";
import { getPublicAuthors, type PublicAuthor } from "@/services/publicAuthors";
import { listCommunityMacros, getCommunityMacro, type CommunityMacro, type CommunityMacroSummary } from "@/services/communityMacros";
import { exportScenarioJson, parseScenarioJson } from "@/features/macro/scenarioJson";
import type { Scenario } from "@/features/macro/scenario";
import { t } from "@/i18n";

const uid = () => crypto.randomUUID().replace(/-/g, "");

export function MacroCommunity({
  embedded = false,
  onLoad,
}: {
  embedded?: boolean;
  onLoad: (scenario: Scenario) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const q = useDebounced(query, 300);
  const [viewId, setViewId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [authors, setAuthors] = useState<Record<string, PublicAuthor>>({});
  const requestedAuthors = useRef(new Set<string>());
  const mounted = useRef(true);
  const toast = useToast();
  const list = useCommunityList(
    (offset, limit) => listCommunityMacros({ q, offset, limit }),
    [q],
  );

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // Look up creators once per owner: "Load more" only asks for owners not seen yet.
  useEffect(() => {
    const missing = [...new Set(list.items.map((item) => item.ownerId))].filter((id) => !requestedAuthors.current.has(id));
    if (missing.length === 0) return;
    missing.forEach((id) => requestedAuthors.current.add(id));
    void getPublicAuthors(missing).then((rows) => {
      if (mounted.current) setAuthors((current) => ({ ...current, ...Object.fromEntries(rows.map((author) => [author.id, author])) }));
    }).catch(() => {
      missing.forEach((id) => requestedAuthors.current.delete(id));
    });
  }, [list.items]);

  async function loadPreset(item: CommunityMacroSummary | CommunityMacro) {
    if (loadingId) return;
    setLoadingId(item.id);
    try {
      const full = "scenario" in item ? item : await getCommunityMacro(item.id);
      const parsed = parseScenarioJson(exportScenarioJson(full.scenario), uid, Date.now());
      if (!parsed.ok) throw new Error(t("ข้อมูล Scenario ไม่ถูกต้อง"));
      const copy = { ...parsed.scenario, name: full.title };
      await onLoad(copy);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("โหลด Macro ไม่สำเร็จ"));
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <main className="mx-auto w-full max-w-5xl space-y-4 pb-4">
      {!embedded && (
        <div className="space-y-1">
          <h1 className="font-display text-xl font-semibold sm:text-2xl">{t("Community Macro Planner")}</h1>
          <p className="text-sm text-text-muted">{t("เปิดดูแผนจากผู้เล่นคนอื่น แล้วนำเข้าเป็นสำเนาเพื่อแก้ไขต่อ")}</p>
        </div>
      )}
      <SearchField
        value={query}
        onChange={setQuery}
        placeholder={t("ค้นหา Scenario")}
        ariaLabel={t("ค้นหา Scenario")}
      />
      {list.status === "loading" && (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-28" />)}</div>
      )}
      {list.status === "error" && <ErrorState message={t("โหลด Community Macro ไม่สำเร็จ")} onRetry={list.retry} />}
      {list.status === "ready" && list.items.length === 0 && (
        <EmptyState title={t("ยังไม่มี Scenario ใน Community")} description={t("ลองค้นหาด้วยชื่ออื่น หรือเผยแพร่แผนของคุณ")} />
      )}
      {list.status === "ready" && list.items.length > 0 && (
        <ul className="space-y-2">
          {list.items.map((item) => (
            <li key={item.id} className="rounded-card border border-border bg-bg-surface p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 truncate font-medium">{item.title}</p>
                <CommunityContentMenu
                  kind="macro"
                  contentId={item.id}
                  onModerated={() => list.setItems((current) => current.filter((entry) => entry.id !== item.id))}
                />
              </div>
              <p className="text-xs text-text-faint">
                {t("{count} Steps", { count: item.stepCount })} · v{item.version} · {t("· เผยแพร่ {timeAgo}", { timeAgo: timeAgo(item.publishedAt) })}
              </p>
              <CreatorIdentity userId={item.ownerId} handle={authors[item.ownerId]?.handle} name={authors[item.ownerId]?.displayName} avatarUrl={authors[item.ownerId]?.avatarUrl} verifiedCategory={authors[item.ownerId]?.verifiedCategory} verifiedRank={authors[item.ownerId]?.verifiedRank} rankCode={authors[item.ownerId]?.rankCode} isSupporter={authors[item.ownerId]?.isSupporter ?? false} compact />
              {item.description && <p className="mt-1 line-clamp-2 text-xs text-text-muted">{item.description}</p>}
              <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setViewId(item.id)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-bg-raised"
                >
                  <Eye className="h-3.5 w-3.5" />{t("ดู Macro")}
                </button>
                <button
                  type="button"
                  disabled={loadingId !== null}
                  onClick={() => void loadPreset(item)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg hover:brightness-105 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />Load Preset
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {list.status === "ready" && list.hasMore && (
        <LoadMoreButton loading={list.loadingMore} onClick={() => list.loadMore().catch(() => toast.error(t("โหลดเพิ่มไม่สำเร็จ")))} />
      )}
      {!embedded && <Link to="/macro" className="inline-flex min-h-11 items-center text-sm text-text-muted hover:text-text">← {t("กลับไป Macro Planner")}</Link>}
      {viewId && (
        <MacroViewModal
          id={viewId}
          onClose={() => setViewId(null)}
          onLoad={(item) => {
            setViewId(null);
            void loadPreset(item);
          }}
        />
      )}
    </main>
  );
}

function MacroViewModal({ id, onClose, onLoad }: { id: string; onClose: () => void; onLoad: (item: CommunityMacro) => void }) {
  const [item, setItem] = useState<CommunityMacro | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void getCommunityMacro(id).then((value) => {
      if (active) setItem(value);
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : t("โหลด Macro ไม่สำเร็จ"));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [id, attempt]);

  return (
    <Modal title={item?.title ?? t("ดู Macro")} onClose={onClose} wide>
      {loading && <Skeleton className="h-40" />}
      {!loading && error && <ErrorState message={error} onRetry={() => setAttempt((n) => n + 1)} />}
      {item && (
        <div className="space-y-4">
          <div>
            <p className="text-xs text-text-faint">{t("Community Macro Planner")} · v{item.version} · {t("{count} Steps", { count: item.stepCount })}</p>
            {item.description && <p className="mt-2 text-sm text-text-muted">{item.description}</p>}
          </div>
          <div className="space-y-2">
            {item.scenario.steps.map((step, index) => (
              <section key={step.id} className="space-y-1 rounded-lg border border-border bg-bg p-3">
                <h3 className="text-sm font-medium">{index + 1}. {step.name}</h3>
                <p className="text-xs text-text-muted">
                  {t("{heroes} ฮีโร่ · {paths} เส้นทาง · {marks} หมุด/โซน", { heroes: step.heroes.length, paths: step.paths.length, marks: step.marks.length })}
                </p>
              </section>
            ))}
          </div>
          <div className="flex justify-end">
            <button type="button" onClick={() => onLoad(item)} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg">
              <Download className="h-4 w-4" />Load Preset
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
