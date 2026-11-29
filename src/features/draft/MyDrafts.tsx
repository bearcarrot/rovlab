import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { Copy, FolderOpen, Globe, Lock, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { withNext } from "@/features/auth/nav";
import { useToast } from "@/components/ui/toast";
import { useAsync } from "@/hooks/useAsync";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { timeAgo } from "@/features/community/format";
import { confirmDialog } from "@/features/community/confirm";
import { Switch } from "@/features/community/Switch";
import {
  deleteDraft,
  duplicateDraft,
  getMyDraft,
  listMyDrafts,
  publishDraft,
  setDraftVisibility,
  type MyDraft,
  type MyDraftSummary,
} from "@/services/draftSeries";
import { FORMAT_LABEL } from "./SeriesBar";
import { useCoachQuickChats, type QuickChat } from "@/features/coach/CoachChatContext";
import { t } from "@/i18n";

const btn = "inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-bg-raised disabled:opacity-50";

export function MyDrafts({
  currentId,
  onOpen,
  onDeleted,
}: {
  currentId: string | null;
  onOpen: (d: MyDraft) => void; // the page confirms replacing unsaved work and shows the toast
  onDeleted: (id: string) => void;
}) {
  const { user, loading: authLoading } = useAuth();
  const toast = useToast();
  const list = useAsync(() => (user ? listMyDrafts(user?.id) : Promise.resolve([] as MyDraftSummary[])), [user?.id]);
  const [busy, setBusy] = useState<string | null>(null);

  // โหลดรายละเอียด Draft เฉพาะเมื่อคำถามต้องอ้างอิง Draft ที่บันทึกไว้
  // ปกติใช้ summary ที่โหลดอยู่แล้ว ไม่ยิง query เพิ่ม และ RLS จำกัดเฉพาะ Draft ของเจ้าของบัญชี
  const ensureDraftContext = useCallback(async (question: string): Promise<QuickChat[] | null> => {
    if (!/(draft|ดราฟต์|ซีรีส์|series|แบน|ban|pick)/i.test(question)) return null;
    if (list.status !== "success") throw new Error(t("ข้อมูล Draft ของฉันยังโหลดไม่เสร็จ กรุณาลองอีกครั้ง"));
    const summaries = list.data;
    const normalized = question.trim().toLocaleLowerCase();
    const matched = summaries.find((draft) => draft.name && normalized.includes(draft.name.toLocaleLowerCase()))
      ?? (summaries.length === 1 ? summaries[0] : null);
    if (matched) {
      const draft = await getMyDraft(matched.id, user?.id);
      return [{
        id: "my-draft-detail",
        label: `Draft: ${draft.name || t("ไม่มีชื่อ")}`,
        prompt: question,
        context: {
          source: "user-private-draft",
          draft: {
            name: draft.name, description: draft.description, format: draft.format,
            globalBanPick: draft.globalBanPick, visibility: draft.visibility, series: draft.series,
          },
        },
      }];
    }
    return [{
      id: "my-drafts-list",
      label: t("Draft ที่บันทึกไว้"),
      prompt: question,
      context: {
        source: "user-private-draft-list",
        drafts: summaries.map((draft) => ({
          name: draft.name, description: draft.description, format: draft.format,
          globalBanPick: draft.globalBanPick, visibility: draft.visibility, updatedAt: draft.updatedAt,
        })),
        note: t("เป็นข้อมูลสรุปเท่านั้น หากต้องการวิเคราะห์รายละเอียด ให้ระบุชื่อ Draft เพื่อโหลดข้อมูลฉบับเต็ม"),
      },
    }];
  }, [list.status, list.status === "success" ? list.data : null]);
  useCoachQuickChats([], `my-drafts:${user?.id ?? "signed-out"}`, list.status === "success" ? ensureDraftContext : undefined);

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

  async function open(id: string) {
    setBusy(id);
    try {
      onOpen(await getMyDraft(id, user?.id));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("โหลด Draft ไม่สำเร็จ"));
    } finally {
      setBusy(null);
    }
  }

  if (authLoading) return <Skeleton className="h-24" />;
  if (!user) {
    return (
      <div className="space-y-3">
        <EmptyState
          icon={FolderOpen}
          title={t("เข้าสู่ระบบเพื่อดู Draft ของคุณ")}
          description={t("Draft ที่กำลังทำอยู่จะยังอยู่ในหน้านี้ ไม่หายเมื่อเข้าสู่ระบบ")}
        />
        <div className="text-center">
          <Link to={withNext("/login", "/draft?tab=my")} className="inline-block rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg">
            {t("เข้าสู่ระบบ")}</Link>
        </div>
      </div>
    );
  }
  if (list.status === "loading") return <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>;
  if (list.status === "error") return <ErrorState message={t("ไม่สามารถโหลด Draft ได้")} onRetry={list.refetch} />;
  if (list.data.length === 0) {
    return <EmptyState icon={FolderOpen} title={t("ยังไม่มี Draft ที่บันทึกไว้")} description={t("สร้าง Draft แล้วกด “บันทึก” เพื่อเก็บไว้ที่นี่")} />;
  }

  return (
    <ul className="space-y-2">
      {list.data.map((d) => {
        const isPublic = d.visibility === "public";
        const disabled = busy !== null;
        return (
          <li key={d.id} className="rounded-card border border-border bg-bg-surface p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-medium">
                  {d.name || t("ไม่มีชื่อ")}
                  {d.id === currentId && <span className="ml-2 text-xs text-accent">{t("กำลังแก้ไข")}</span>}
                </p>
                <p className="text-xs text-text-faint">
                  {FORMAT_LABEL[d.format]}
                  {d.format !== "single" && d.globalBanPick ? " · Global Ban Pick" : ""} · {isPublic ? "Public" : "Private"} {" "}{t("· แก้ไขล่าสุด {timeAgo}", { timeAgo: timeAgo(d.updatedAt) })}
                </p>
                {d.description && <p className="mt-1 line-clamp-2 text-xs text-text-muted">{d.description}</p>}
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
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
                  run(d.id, on ? t("เผยแพร่ไปยัง Community แล้ว") : t("เอาออกจาก Community แล้ว"), () =>
                    on ? publishDraft(d.id) : setDraftVisibility(d.id, "private")
                  )
                }
              />
              <div className="flex flex-wrap gap-1.5">
                <button type="button" disabled={disabled} className={btn} onClick={() => void open(d.id)}>
                  <Pencil className="h-3.5 w-3.5" />
                  {t("แก้ไข")}</button>
                <button type="button" disabled={disabled} className={btn} onClick={() => run(d.id, t("คัดลอกแล้ว"), () => duplicateDraft(user.id, d.id))}>
                  <Copy className="h-3.5 w-3.5" />
                  {t("คัดลอก")}</button>
                {isPublic && (
                  <button type="button" disabled={disabled} className={btn} onClick={() => run(d.id, t("อัปเดตเป็นเวอร์ชันล่าสุดแล้ว"), () => publishDraft(d.id))}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    {t("อัปเดต")}</button>
                )}
                <button
                  type="button"
                  disabled={disabled}
                  className={`${btn} text-loss`}
                  onClick={async () => {
                    const ok = await confirmDialog({
                      title: t("ลบ “{v}”?", { v: d.name || "Draft" }),
                      message: isPublic ? t("Draft นี้จะถูกเอาออกจาก Community ด้วย และกู้คืนไม่ได้") : t("ลบแล้วกู้คืนไม่ได้"),
                      confirmLabel: t("ลบ"),
                      danger: true,
                    });
                    if (!ok) return;
                    await run(d.id, t("ลบแล้ว"), async () => {
                      await deleteDraft(d.id);
                      onDeleted(d.id);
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
  );
}
