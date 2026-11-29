import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Copy, Eye, FolderOpen, Globe, Lock, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { withNext } from "@/features/auth/nav";
import { useToast } from "@/components/ui/toast";
import { useAsync } from "@/hooks/useAsync";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { Modal } from "@/features/community/Modal";
import { timeAgo } from "@/features/community/format";
import { confirmDialog } from "@/features/community/confirm";
import { Switch } from "@/features/community/Switch";
import {
  createTierListCopy,
  deleteTierList,
  listMyTierLists,
  publishTierList,
  setTierListVisibility,
  type MyTierList,
} from "@/services/userTierLists";
import type { HeroSummary } from "@/types/hero";
import { TierRows } from "./TierRows";
import { t } from "@/i18n";

const btn = "inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-bg-raised disabled:opacity-50";

export function MyTierLists({
  heroes,
  currentId,
  refreshKey,
  onOpen,
  onDeleted,
}: {
  heroes: HeroSummary[];
  currentId: string | null;
  refreshKey: number; // bump to reload after the editor saved something
  onOpen: (l: MyTierList) => void; // the workspace confirms replacing unsaved work and shows the toast
  onDeleted: (id: string) => void;
}) {
  const { user, loading: authLoading } = useAuth();
  const toast = useToast();
  const list = useAsync(() => (user ? listMyTierLists() : Promise.resolve([] as MyTierList[])), [user?.id, refreshKey]);
  const [busy, setBusy] = useState<string | null>(null);
  // Hero images of a tier list load only when the user opens it (keeps the list light on CDN requests).
  const [viewId, setViewId] = useState<string | null>(null);
  const byId = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);

  async function run(id: string, ok: string, fn: () => Promise<unknown>) {
    setBusy(id);
    try {
      await fn();
      toast.success(ok);
      list.refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("ทำรายการไม่สำเร็จ"));
    } finally {
      setBusy(null);
    }
  }

  if (authLoading) return <Skeleton className="h-24" />;
  if (!user) {
    return (
      <div className="space-y-3">
        <EmptyState icon={FolderOpen} title={t("เข้าสู่ระบบเพื่อดู Tier List ของคุณ")} description={t("Tier List ที่กำลังจัดอยู่ยังเก็บไว้ในเครื่องนี้ ไม่หายเมื่อเข้าสู่ระบบ")} />
        <div className="text-center">
          <Link to={withNext("/login", "/tier-list")} className="inline-block rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg">
            {t("เข้าสู่ระบบ")}</Link>
        </div>
      </div>
    );
  }
  if (list.status === "loading") return <div className="space-y-2">{[0, 1].map((i) => <Skeleton key={i} className="h-32" />)}</div>;
  if (list.status === "error") return <ErrorState message={t("ไม่สามารถโหลด Tier List ได้")} onRetry={list.refetch} />;
  if (list.data.length === 0) {
    return <EmptyState icon={FolderOpen} title={t("ยังไม่มี Tier List ที่บันทึกไว้")} description={t("จัดอันดับฮีโร่แล้วกด “บันทึก” เพื่อเก็บไว้ที่นี่")} />;
  }

  const viewItem = viewId ? list.data.find((x) => x.id === viewId) : undefined;

  return (
    <>
      <ul className="space-y-2">
        {list.data.map((l) => {
          const isPublic = l.visibility === "public";
          const disabled = busy !== null;
          return (
            <li key={l.id} className="space-y-2 rounded-card border border-border bg-bg-surface p-3">
              <div className="min-w-0">
                <p className="truncate font-medium">
                  {l.name}
                  {l.id === currentId && <span className="ml-2 text-xs text-accent">{t("กำลังแก้ไข")}</span>}
                </p>
                <p className="text-xs text-text-faint">
                  {l.patch ? `Patch ${l.patch} · ` : ""}
                  {t("{heroCount} ฮีโร่ ·", { heroCount: l.heroCount })}{" "}{isPublic ? "Public" : "Private"} {" "}{t("· แก้ไขล่าสุด {timeAgo}", { timeAgo: timeAgo(l.updatedAt) })}
                </p>
                {l.description && <p className="mt-1 line-clamp-2 text-xs text-text-muted">{l.description}</p>}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Switch
                  checked={isPublic}
                  disabled={disabled}
                  label={
                    <span className="inline-flex items-center gap-1">
                      {isPublic ? <Globe className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                      {isPublic ? t("เผยแพร่ใน Community") : t("ส่วนตัว")}
                    </span>
                  }
                  onChange={(on) =>
                    run(l.id, on ? t("เผยแพร่ไปยัง Community แล้ว") : t("เอาออกจาก Community แล้ว"), () =>
                      on ? publishTierList(l.id) : setTierListVisibility(l.id, "private")
                    )
                  }
                />
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className={btn} onClick={() => setViewId(l.id)}>
                    <Eye className="h-3.5 w-3.5" />
                    {t("ดู Tier List")}</button>
                  <button type="button" disabled={disabled} className={btn} onClick={() => onOpen(l)}>
                    <Pencil className="h-3.5 w-3.5" />
                    {t("แก้ไข")}</button>
                  <button type="button" disabled={disabled} className={btn} onClick={() => run(l.id, t("คัดลอกแล้ว"), () => createTierListCopy(user.id, l))}>
                    <Copy className="h-3.5 w-3.5" />
                    {t("คัดลอก")}</button>
                  {isPublic && (
                    <button type="button" disabled={disabled} className={btn} onClick={() => run(l.id, t("อัปเดตเป็นเวอร์ชันล่าสุดแล้ว"), () => publishTierList(l.id))}>
                      <RefreshCw className="h-3.5 w-3.5" />
                      {t("อัปเดต")}</button>
                  )}
                  <button
                    type="button"
                    disabled={disabled}
                    className={`${btn} text-loss`}
                    onClick={async () => {
                      const ok = await confirmDialog({
                        title: t("ลบ “{name}”?", { name: l.name }),
                        message: isPublic ? t("Tier List นี้จะถูกเอาออกจาก Community ด้วย และกู้คืนไม่ได้") : t("ลบแล้วกู้คืนไม่ได้"),
                        confirmLabel: t("ลบ"),
                        danger: true,
                      });
                      if (!ok) return;
                      await run(l.id, t("ลบแล้ว"), async () => {
                        await deleteTierList(l.id);
                        onDeleted(l.id);
                      });
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t("ลบ")}</button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {viewItem && (
        <Modal title={viewItem.name} onClose={() => setViewId(null)} wide>
          <div className="space-y-4">
            <p className="text-xs text-text-faint">
              {viewItem.patch ? `Patch ${viewItem.patch} · ` : ""}
              {t("{heroCount} ฮีโร่", { heroCount: viewItem.heroCount })}</p>
            {viewItem.description && <p className="text-sm text-text-muted">{viewItem.description}</p>}
            <TierRows data={viewItem.data} byId={byId} />
          </div>
        </Modal>
      )}
    </>
  );
}
