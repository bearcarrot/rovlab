import { Link } from "react-router-dom";
import { BookOpen, Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useAsync } from "@/hooks/useAsync";
import { useToast } from "@/components/ui/toast";
import { EmptyState } from "@/components/layout/EmptyState";
import { AuthRequiredCard } from "@/components/layout/AuthRequiredCard";
import { ErrorState } from "@/components/layout/ErrorState";
import { Skeleton } from "@/components/layout/Skeleton";
import { confirmDialog } from "@/features/community/confirm";
import { timeAgo } from "@/features/community/format";
import { deleteMyGuide, getMyGuides } from "@/services/communityGuides";
import { t } from "@/i18n";

const ACTION = "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-border bg-bg-raised px-3 text-sm text-text transition hover:border-text-faint disabled:opacity-50";

const STATUS: Record<string, { label: string; className: string }> = {
  draft: { label: "ฉบับร่าง", className: "text-text-muted" },
  published: { label: "เผยแพร่แล้ว", className: "text-accent" },
  hidden: { label: "ถูกซ่อนโดยทีมงาน", className: "text-loss" },
};

export function MyGuides({ embedded = false }: { embedded?: boolean }) {
  const { user, loading: authLoading } = useAuth();
  const toast = useToast();
  const query = useAsync(() => user ? getMyGuides(user.id) : Promise.resolve([]), [user?.id]);

  async function remove(id: string, title: string) {
    const ok = await confirmDialog({
      title: t("ลบคู่มือนี้?"),
      message: t("“{title}” จะถูกลบถาวร", { title }),
      confirmLabel: t("ลบถาวร"),
      danger: true,
    });
    if (!ok || !user) return;
    try {
      await deleteMyGuide(id, user.id);
      toast.success(t("ลบคู่มือแล้ว"));
      query.refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("ลบคู่มือไม่สำเร็จ"));
    }
  }

  if (authLoading) return <Skeleton className="h-24" />;
  if (!user) return <AuthRequiredCard icon={BookOpen} title={t("เข้าสู่ระบบเพื่อดูคู่มือของคุณ")} description={t("เข้าสู่ระบบเพื่อจัดการ แก้ไข และเผยแพร่คู่มือที่คุณเขียน")} loginTo="/learn?tab=mine" />;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 pb-4">
      <div className="flex items-center justify-between gap-3">
        {!embedded && <h1 className="font-display text-xl font-semibold sm:text-2xl">{t("คู่มือของฉัน")}</h1>}
        <Link to="/learn/create" className="ml-auto inline-flex min-h-10 items-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-fg">
          <Plus className="h-4 w-4" /> {t("เขียนคู่มือ")}
        </Link>
      </div>

      {query.status === "loading" && <div className="space-y-3"><Skeleton className="h-20" /><Skeleton className="h-20" /></div>}
      {query.status === "error" && <ErrorState message={query.message} onRetry={query.refetch} />}
      {query.status === "success" && query.data.length === 0 && (
        <EmptyState icon={BookOpen} title={t("ยังไม่มีคู่มือของคุณ")} description={t("เริ่มเขียนคู่มือและแบ่งปันความรู้กับผู้เล่นคนอื่นได้เลย")} />
      )}
      {query.status === "success" && query.data.length > 0 && (
        <div className="space-y-2">
          {query.data.map((guide) => {
            const status = STATUS[guide.status] ?? STATUS.draft;
            return (
              <article key={guide.id} className="flex items-center gap-3 rounded-card border border-border bg-bg-surface p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{guide.title}</p>
                  <p className={`mt-1 text-xs ${status.className}`}>{t("{label} · แก้ไข {timeAgo}", { label: t(status.label), timeAgo: timeAgo(guide.updated_at ?? guide.published_at ?? "") })}</p>
                  {guide.excerpt && <p className="mt-1 line-clamp-2 text-xs text-text-muted">{guide.excerpt}</p>}
                </div>
                {guide.status !== "hidden" && <Link to={`/learn/edit/${guide.id}`} aria-label={t("แก้ไข")} title={t("แก้ไข")} className={ACTION + " w-10 px-0"}><Pencil className="h-4 w-4" /></Link>}
                {guide.status === "published" && <Link to={`/learn/${guide.slug}`} aria-label={t("ดู")} title={t("ดู")} className={ACTION + " w-10 px-0"}><Eye className="h-4 w-4" /></Link>}
                <button type="button" aria-label={t("ลบคู่มือ")} onClick={() => void remove(guide.id, guide.title)} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-loss/40 bg-loss/10 text-loss transition hover:border-loss">
                  <Trash2 className="h-4 w-4" />
                </button>
              </article>
            );
          })}
        </div>
      )}
      <p className="text-[11px] text-text-faint">{t("แสดงคู่มือล่าสุดไม่เกิน 50 รายการ")}</p>
    </div>
  );
}
