import { useCallback, useEffect, useState } from "react";
import { Copy, Globe, Lock, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "@/components/layout/EmptyState";
import { ErrorState } from "@/components/layout/ErrorState";
import { Skeleton } from "@/components/layout/Skeleton";
import { useAuth } from "@/features/auth/AuthContext";
import { withNext } from "@/features/auth/nav";
import { confirmDialog } from "@/features/community/confirm";
import { Switch } from "@/features/community/Switch";
import { timeAgo } from "@/features/community/format";
import { useToast } from "@/components/ui/toast";
import { getMyMacro, listMyMacros, syncMyMacro, type MyMacroSummary } from "@/services/myMacros";
import { deleteCommunityMacro, publishCommunityMacro, setCommunityMacroVisibility } from "@/services/communityMacros";
import { exportScenarioJson, parseScenarioJson } from "@/features/macro/scenarioJson";
import type { ScenarioStore } from "@/features/macro/store";
import type { Scenario } from "@/features/macro/scenario";
import { t } from "@/i18n";

const actionButton = "inline-flex min-h-9 items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-bg-raised disabled:opacity-50";

export function MacroMyMacros({
  store,
  currentScenario,
  onLoad,
}: {
  store: ScenarioStore;
  currentScenario: Scenario;
  onLoad: (scenario: Scenario, copied?: boolean) => Promise<void>;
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

  async function run(item: MyMacroSummary, action: () => Promise<void>, success: string) {
    if (!userId || busyId) return;
    setBusyId(item.id);
    try {
      await action();
      toast.success(success);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("ทำรายการไม่สำเร็จ"));
    } finally {
      setBusyId(null);
    }
  }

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

  async function copyMacro(item: MyMacroSummary) {
    if (!userId || busyId) return;
    setBusyId(item.id);
    try {
      const cloud = await getMyMacro(userId, item.id);
      const parsed = parseScenarioJson(exportScenarioJson(cloud.scenario), () => crypto.randomUUID().replace(/-/g, ""), Date.now());
      if (!parsed.ok) throw new Error(t("คัดลอก Macro ไม่สำเร็จ"));
      const copy = { ...parsed.scenario, name: t("{name} (สำเนา)", { name: cloud.title }) };
      await onLoad(copy, true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("คัดลอก Macro ไม่สำเร็จ"));
    } finally {
      setBusyId(null);
    }
  }

  async function changeVisibility(item: MyMacroSummary, makePublic: boolean) {
    if (!userId || busyId) return;
    setBusyId(item.id);
    try {
      if (makePublic) {
        const cloud = await getMyMacro(userId, item.id);
        await publishCommunityMacro({
          userId,
          scenario: cloud.scenario,
          title: cloud.title,
          description: cloud.description,
        });
        toast.success(t("เผยแพร่ใน Community แล้ว"));
      } else {
        await setCommunityMacroVisibility(userId, item.sourceScenarioId, "private");
        toast.success(t("เปลี่ยนเป็นส่วนตัวแล้ว"));
      }
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("เปลี่ยนสถานะไม่สำเร็จ"));
    } finally {
      setBusyId(null);
    }
  }

  async function updateMacro(item: MyMacroSummary) {
    if (!userId || busyId) return;
    setBusyId(item.id);
    try {
      const local = currentScenario.id === item.sourceScenarioId ? currentScenario : await store.get(item.sourceScenarioId);
      if (!local) {
        toast.info(t("โหลด Macro นี้มาแก้ไขใน Planner ก่อน แล้วจึงอัปเดตเวอร์ชันได้"));
        return;
      }
      await syncMyMacro({ userId, scenario: local, expectedVersion: item.version });
      toast.success(t("อัปเดตเป็นเวอร์ชันล่าสุดแล้ว"));
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("อัปเดต Macro ไม่สำเร็จ"));
    } finally {
      setBusyId(null);
    }
  }

  async function removeMacro(item: MyMacroSummary) {
    if (!userId || busyId) return;
    const confirmed = await confirmDialog({
      title: t("ลบ “{v}”?", { v: item.title }),
      message: item.visibility === "public"
        ? t("Macro นี้จะถูกนำออกจาก Community ด้วย และกู้คืนไม่ได้")
        : t("ลบ Macro จาก Cloud แล้วกู้คืนไม่ได้"),
      confirmLabel: t("ลบ"),
      danger: true,
    });
    if (!confirmed) return;
    await run(item, () => deleteCommunityMacro(userId, item.sourceScenarioId), t("ลบแล้ว"));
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
    return <EmptyState icon={Lock} title={t("ยังไม่มี Macro บน Cloud")} description={t("เปิดแผนในแท็บวางแผน แล้วกดบันทึก Cloud เพื่อให้เปิดจากอุปกรณ์อื่นได้")} />;
  }

  return (
    <ul className="space-y-2">
      {items.map((item) => {
        const isPublic = item.visibility === "public";
        const disabled = busyId !== null;
        return (
          <li key={item.id} className="rounded-card border border-border bg-bg-surface p-3">
            <div className="min-w-0">
              <p className="truncate font-medium">{item.title}</p>
              <p className="text-xs text-text-faint">
                {t("{count} Steps", { count: item.stepCount })} · v{item.version} · {isPublic ? "Public" : "Private"} · {t("· แก้ไขล่าสุด {timeAgo}", { timeAgo: timeAgo(item.updatedAt) })}
              </p>
              {item.description && <p className="mt-1 line-clamp-2 text-xs text-text-muted">{item.description}</p>}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <Switch
                checked={isPublic}
                disabled={disabled}
                label={
                  <span className="inline-flex items-center gap-1 text-xs">
                    {isPublic ? <Globe className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                    {isPublic ? t("เผยแพร่ใน Community") : t("ส่วนตัว")}
                  </span>
                }
                onChange={(next) => void changeVisibility(item, next)}
              />
              <div className="flex flex-wrap gap-1.5">
                <button type="button" disabled={disabled} className={actionButton} onClick={() => void openMacro(item)}>
                  <Pencil className="h-3.5 w-3.5" />{t("แก้ไข")}
                </button>
                <button type="button" disabled={disabled} className={actionButton} onClick={() => void copyMacro(item)}>
                  <Copy className="h-3.5 w-3.5" />{t("คัดลอก")}
                </button>
                {isPublic && (
                  <button type="button" disabled={disabled} className={actionButton} onClick={() => void updateMacro(item)}>
                    <RefreshCw className="h-3.5 w-3.5" />{t("อัปเดต")}
                  </button>
                )}
                <button type="button" disabled={disabled} className={actionButton + " text-loss"} onClick={() => void removeMacro(item)}>
                  <Trash2 className="h-3.5 w-3.5" />{t("ลบ")}
                </button>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
