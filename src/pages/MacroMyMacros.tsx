import { useCallback, useEffect, useState } from "react";
import { CloudDownload, CloudUpload, LockKeyhole, Globe2, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/layout/EmptyState";
import { ErrorState } from "@/components/layout/ErrorState";
import { Skeleton } from "@/components/layout/Skeleton";
import { useAuth } from "@/features/auth/AuthContext";
import { withNext } from "@/features/auth/nav";
import { confirmDialog } from "@/features/community/confirm";
import { useToast } from "@/components/ui/toast";
import { getMyMacro, listMyMacros, type MyMacroSummary } from "@/services/myMacros";
import type { ScenarioStore } from "@/features/macro/store";
import type { Scenario } from "@/features/macro/scenario";
import { t } from "@/i18n";

export function MacroMyMacros({
  store,
  onLoad,
}: {
  store: ScenarioStore;
  onLoad: (scenario: Scenario) => Promise<void>;
}) {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id;
  const toast = useToast();
  const [items, setItems] = useState<MyMacroSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!userId) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      setItems(await listMyMacros(userId));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("โหลด Macro ของฉันไม่สำเร็จ"));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function openMacro(item: MyMacroSummary) {
    if (!userId || busyId) return;
    setBusyId(item.id);
    try {
      const cloud = await getMyMacro(userId, item.id);
      const local = await store.get(cloud.scenario.id);
      if (local) {
        const confirmed = await confirmDialog({
          title: t("มี Scenario นี้ในเครื่องแล้ว"),
          message: t("การโหลดจาก Cloud จะแทนที่สำเนาในเครื่องของ Scenario นี้ ต้องการดำเนินการต่อหรือไม่?"),
          confirmLabel: t("โหลดจาก Cloud"),
        });
        if (!confirmed) return;
      }
      await onLoad(cloud.scenario);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("โหลด Macro จาก Cloud ไม่สำเร็จ"));
    } finally {
      setBusyId(null);
    }
  }

  if (authLoading) return <Skeleton className="h-40" />;
  if (!user) {
    return (
      <div className="space-y-3">
        <EmptyState icon={LockKeyhole} title={t("เข้าสู่ระบบเพื่อดู Macro ของฉัน")} description={t("Macro ที่บันทึกบน Cloud จะผูกกับบัญชีและเปิดใช้ได้จากอุปกรณ์อื่น")} />
        <Link to={withNext("/login", "/macro")} className="mx-auto inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg">{t("เข้าสู่ระบบ")}</Link>
      </div>
    );
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold">{t("Macro ของฉัน")}</h2>
          <p className="text-xs text-text-muted">{t("Macro ที่บันทึกบน Cloud จากบัญชีนี้")}</p>
        </div>
        <Button size="icon" variant="outline" onClick={() => void refresh()} disabled={loading} aria-label={t("โหลดรายการใหม่")} title={t("โหลดรายการใหม่")}>
          <RefreshCw size={16} className={loading ? "animate-spin" : undefined} />
        </Button>
      </div>
      {loading && <div className="space-y-2"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>}
      {!loading && error && <ErrorState message={error} onRetry={() => void refresh()} />}
      {!loading && !error && items.length === 0 && <EmptyState icon={CloudUpload} title={t("ยังไม่มี Macro บน Cloud")} description={t("เปิดแผนในแท็บวางแผน แล้วกดบันทึก Cloud เพื่อให้เปิดจากอุปกรณ์อื่นได้")} />}
      {!loading && !error && items.length > 0 && (
        <div className="space-y-2">
          {items.map((item) => (
            <article key={item.id} className="rounded-card border border-border bg-bg-surface p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-medium">{item.title}</h3>
                  {item.description && <p className="mt-1 line-clamp-2 text-xs text-text-muted">{item.description}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-text-faint">
                    <span>{t("{count} Steps", { count: item.stepCount })}</span>
                    <span>·</span>
                    <span>v{item.version}</span>
                    <span>·</span>
                    <span>{new Date(item.updatedAt).toLocaleDateString()}</span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5">
                      {item.visibility === "public" ? <Globe2 size={12} /> : <LockKeyhole size={12} />}
                      {item.visibility === "public" ? t("Public") : t("Private")}
                    </span>
                  </div>
                </div>
                <Button size="sm" variant="outline" className="min-h-10 shrink-0 gap-1.5" disabled={busyId !== null} onClick={() => void openMacro(item)}>
                  {busyId === item.id ? <RefreshCw size={14} className="animate-spin" /> : <CloudDownload size={14} />}
                  {t("เปิด Macro")}
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
