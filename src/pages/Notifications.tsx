import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AtSign, Bell, CheckCheck, MessageCircle, ThumbsUp, UserPlus, type LucideIcon } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useNotifications } from "@/features/notifications/NotificationsContext";
import { useAsync } from "@/hooks/useAsync";
import { listNotifications, markNotificationRead } from "@/services/community";
import { EmptyState } from "@/components/layout/EmptyState";
import { ErrorState } from "@/components/layout/ErrorState";
import { Skeleton } from "@/components/layout/Skeleton";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { useToast } from "@/components/ui/toast";
import { timeAgo } from "@/lib/timeAgo";
import { cn } from "@/lib/utils";
import type { NotificationItem, NotificationType } from "@/types/community";

type FilterKey = "all" | "unread" | NotificationType;

const META: Record<NotificationType, { icon: LucideIcon; text: string; label: string; tone: string }> = {
  mention: { icon: AtSign, text: "แท็กคุณในความคิดเห็น", label: "การแท็ก", tone: "bg-blue-500/10 text-blue-400 ring-blue-500/20" },
  reply: { icon: MessageCircle, text: "ตอบกลับความคิดเห็นของคุณ", label: "การตอบกลับ", tone: "bg-violet-500/10 text-violet-400 ring-violet-500/20" },
  like: { icon: ThumbsUp, text: "ถูกใจความคิดเห็นของคุณ", label: "การถูกใจ", tone: "bg-rose-500/10 text-rose-400 ring-rose-500/20" },
  follow: { icon: UserPlus, text: "เริ่มติดตามคุณ", label: "ผู้ติดตาม", tone: "bg-emerald-500/10 text-emerald-400 ring-emerald-500/20" },
};

const FILTERS: { id: FilterKey; label: string }[] = [
  { id: "all", label: "ทั้งหมด" }, { id: "unread", label: "ยังไม่อ่าน" },
  { id: "mention", label: "การแท็ก" }, { id: "reply", label: "การตอบกลับ" },
  { id: "like", label: "การถูกใจ" }, { id: "follow", label: "ผู้ติดตาม" },
];

function hrefFor(n: NotificationItem): string {
  if (n.type === "follow") return `/players/${n.actorId}`;
  if (n.heroSlug && n.commentId) return `/heroes/${n.heroSlug}?c=${n.commentId}`;
  return "/";
}

export function Notifications() {
  const { user } = useAuth();
  const { refresh, markAllRead } = useNotifications();
  const toast = useToast();
  const [filter, setFilter] = useState<FilterKey>("all");
  const q = useAsync(() => (user ? listNotifications() : Promise.resolve<NotificationItem[]>([])), [user?.id]);
  const unreadCount = useMemo(() => q.data?.filter((item) => !item.readAt).length ?? 0, [q.data]);
  const visibleItems = useMemo(() => {
    const items = q.data ?? [];
    if (filter === "unread") return items.filter((item) => !item.readAt);
    if (filter === "all") return items;
    return items.filter((item) => item.type === filter);
  }, [filter, q.data]);

  async function handleMarkAllRead() {
    try {
      await markAllRead();
      await q.refetch();
      toast.success("ทำเครื่องหมายอ่านทั้งหมดแล้ว");
    } catch {
      toast.error("ทำเครื่องหมายอ่านทั้งหมดไม่สำเร็จ");
    }
  }

  async function handleOpenNotification(n: NotificationItem) {
    if (n.readAt) return;
    try {
      await markNotificationRead(n.id);
      await Promise.all([refresh(), q.refetch()]);
    } catch {
      toast.error("อัปเดตสถานะการอ่านไม่สำเร็จ");
    }
  }

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-2xl border border-border bg-bg-surface p-4 sm:p-5">
        <div className="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full bg-accent/10 blur-3xl" />
        <div className="relative flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent ring-1 ring-accent/20"><Bell className="h-5 w-5" /></div>
            <div className="min-w-0">
              <h1 className="font-display text-xl font-semibold text-text">การแจ้งเตือน</h1>
              <p className="mt-0.5 text-xs text-text-muted">ติดตามความเคลื่อนไหวที่เกี่ยวข้องกับคุณ</p>
            </div>
          </div>
          <Link to="/feed" className="shrink-0 rounded-lg border border-border px-3 py-2 text-xs font-medium text-text-muted transition-colors hover:border-accent/40 hover:text-text">ฟีดที่ติดตาม</Link>
        </div>
        <div className="relative mt-4 flex items-end justify-between gap-3 border-t border-border/70 pt-3">
          <div>
            <p className="text-xs text-text-muted">ยังไม่ได้อ่าน</p>
            <p className="mt-0.5 font-display text-2xl font-semibold tabular-nums text-text">
              {q.status === "success" ? unreadCount : "—"}<span className="ml-1.5 text-xs font-normal text-text-faint">รายการ</span>
            </p>
          </div>
          {q.status === "success" && unreadCount > 0 && (
            <button type="button" onClick={() => void handleMarkAllRead()} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-accent transition-colors hover:bg-accent/10">
              <CheckCheck className="h-4 w-4" />อ่านทั้งหมด
            </button>
          )}
        </div>
      </section>

      {q.status === "loading" && <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[76px]" />)}</div>}
      {q.status === "error" && <ErrorState message={q.message} onRetry={q.refetch} />}

      {q.status === "success" && q.data.length > 0 && (
        <>
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="กรองการแจ้งเตือน">
            {FILTERS.map((item) => {
              const active = filter === item.id;
              const count = item.id === "unread" ? unreadCount : item.id === "all" ? q.data.length : q.data.filter((n) => n.type === item.id).length;
              return (
                <button key={item.id} type="button" aria-pressed={active} onClick={() => setFilter(item.id)}
                  className={cn("inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                    active ? "border-accent/50 bg-accent/10 text-accent" : "border-border bg-bg-surface text-text-muted hover:border-accent/30 hover:text-text")}>
                  {item.label}<span className={cn("tabular-nums", active ? "text-accent/80" : "text-text-faint")}>{count}</span>
                </button>
              );
            })}
          </div>
          {visibleItems.length === 0 ? (
            <EmptyState icon={filter === "unread" ? CheckCheck : Bell}
              title={filter === "unread" ? "ไม่มีรายการที่ยังไม่อ่าน" : "ไม่พบการแจ้งเตือนประเภทนี้"}
              description={filter === "unread" ? "คุณอ่านการแจ้งเตือนครบแล้ว" : "ลองเลือกตัวกรองประเภทอื่น"} />
          ) : (
            <ul className="space-y-2">
              {visibleItems.map((n) => {
                const { icon: Icon, text, tone, label } = META[n.type];
                const who = n.actorName?.trim() || n.actorHandle;
                const unread = !n.readAt;
                return (
                  <li key={n.id}>
                    <Link to={hrefFor(n)} onClick={() => void handleOpenNotification(n)}
                      className={cn("group flex items-center gap-3 rounded-xl border p-3 transition-all duration-150 hover:border-accent/40 hover:bg-bg-elevated/60 sm:gap-3.5 sm:p-4",
                        unread ? "border-accent/25 bg-accent/[0.035]" : "border-border bg-bg-surface")}>
                      <span className={cn("relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1", tone)}>
                        <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
                        {unread && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-bg-surface bg-accent" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-sm leading-5">
                          <span className="inline-flex min-w-0 items-center gap-1 align-middle">
                            <span className={cn("truncate font-semibold", unread ? "text-text" : "text-text/85")}>{who}</span>
                            <VerifiedBadge category={n.actorVerifiedCategory} />
                          </span>
                          <span className="text-text-muted">{text}</span>
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-text-faint">
                          <span>{timeAgo(n.createdAt)}</span><span aria-hidden="true">·</span><span>{label}</span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        {unread && <span className="hidden text-[10px] font-medium text-accent sm:inline">ใหม่</span>}
                        <span className="h-1.5 w-1.5 rounded-full bg-text-faint/30 opacity-0 transition-opacity group-hover:opacity-100" />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {q.status === "success" && q.data.length === 0 && (
        <EmptyState icon={Bell} title="ยังไม่มีการแจ้งเตือน" description="เมื่อมีคนแท็ก ตอบกลับ ถูกใจ หรือติดตามคุณ การแจ้งเตือนจะแสดงที่นี่" />
      )}
    </div>
  );
}
