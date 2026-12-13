import { useCallback, useEffect, useState } from "react";
import { CloudDownload, CloudUpload, Globe, Lock, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "@/components/layout/EmptyState";
import { ErrorState } from "@/components/layout/ErrorState";
import { Skeleton } from "@/components/layout/Skeleton";
import { useAuth } from "@/features/auth/AuthContext";
import { withNext } from "@/features/auth/nav";
import { confirmDialog } from "@/features/community/confirm";
import { timeAgo } from "@/features/community/format";
import { useToast } from "@/components/ui/toast";
import { getMyMacro, listMyMacros, type MyMacroSummary } from "@/services/myMacros";
import type { ScenarioStore } from "@/features/macro/store";
import type { Scenario } from "@/features/macro/scenario";
import { t } from "@/i18n";

const actionButton = "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-bg-raised disabled:opacity-50";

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

  if (authLoading) return <Skeleton className="h-24" />;
  if (!user) {
    return (
      <div className="space-y-3">
        <EmptyState
          icon={Lock}
          title={t("เข้าสู่ระบบเพื่อดู Macro ของฉัน")}
          description={t("Macro ที่บันทึกบน Cloud จะผูกกับบัญชีและเปิดใช้ได้จากอุปกรณ์อื่น")}
        />
        <div className="text-center">
          <Link to={withNext("/login", "/macro")} className="inline-block rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg">
            {t("เข้าสู่ระบบ")}
          </Link>
        </div>
      </div>
    );
  }

  if (loading) return <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>;
  if (error) return <ErrorState message={t("โหลด Macro ของฉันไม่สำเร็จ")} onRetry={() => void refresh()} />;
  if (items.length === 0) {
    return <EmptyState icon={CloudUpload} title={t("ยังไม่มี Macro บน Cloud")} description={t("เปิดแผนในแท็บวางแผน แล้วกดบันทึก Cloud เพื่อให้เปิดจากอุปกรณ์อื่นได้")} />;
  }

  return (
    <ul className="space-y-2">
      {items.map((item) => {
        const isPublic = item.visibility === "public";
        const disabled = busyId !== null;
        return (
          <li key={item.id} className="rounded-card border border-border bg-bg-surface p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-medium">{item.title}</p>
                <p className="text-xs text-text-faint">
                  {t("{count} Steps", { count: item.stepCount })} · v{item.version} · {isPublic ? "Public" : "Private"} · {t("· แก้ไขล่าสุด {timeAgo}", { timeAgo: timeAgo(item.updatedAt) })}
                </p>
                {item.description && <p className="mt-1 line-clamp-2 text-xs text-text-muted">{item.description}</p>}
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-xs text-text-muted">
                {isPublic ? <Globe className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                {isPublic ? t("เผยแพร่ใน Community") : t("ส่วนตัว")}
              </span>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" disabled={disabled} className={actionButton} onClick={() => void openMacro(item)}>
                  {busyId === item.id ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <CloudDownload className="h-3.5 w-3.5" />}
                  {t("เปิด Macro")}
                </button>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
