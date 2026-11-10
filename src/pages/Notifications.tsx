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
  mention: { icon: AtSign, text: "แท็กคุณในความคิดเห็น", label: "การแท็ก", tone: "bg-sky-500 text-white" },
  reply: { icon: MessageCircle, text: "ตอบกลับความคิดเห็นของคุณ", label: "ความคิดเห็น", tone: "bg-cyan-500 text-white" },
  like: { icon: ThumbsUp, text: "ถูกใจความคิดเห็นของคุณ", label: "การถูกใจ", tone: "bg-rose-500 text-white" },
  follow: { icon: UserPlus, text: "เริ่มติดตามคุณ", label: "ผู้ติดตาม", tone: "bg-emerald-500 text-white" },
};

const FILTERS: { id: FilterKey; label: string }[] = [
  { id: "all", label: "กิจกรรมทั้งหมด" },
  { id: "like", label: "ถูกใจ" },
  { id: "reply", label: "ความคิดเห็น" },
  { id: "mention", label: "การกล่าวถึง" },
  { id: "follow", label: "ผู้ติดตาม" },
  { id: "unread", label: "ยังไม่อ่าน" },
];

function hrefFor(n: NotificationItem): string {
  if (n.type === "follow") return `/players/${n.actorId}`;
  if (n.heroSlug && n.commentId) return `/heroes/${n.heroSlug}?c=${n.commentId}`;
  return "/";
}

function getInitials(name: string): string {
  const clean = name.trim().replace(/^@/, "");
  return clean.slice(0, 1).toUpperCase() || "?";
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

  const newItems = visibleItems.filter((item) => !item.readAt);
  const previousItems = visibleItems.filter((item) => !!item.readAt);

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

  function renderItem(n: NotificationItem) {
    const { icon: Icon, text, tone } = META[n.type];
    const who = n.actorName?.trim() || n.actorHandle;
    const unread = !n.readAt;
    return (
      <li key={n.id}>
        <Link
          to={hrefFor(n)}
          onClick={() => void handleOpenNotification(n)}
          className={cn(
            "group flex min-h-[76px] items-center gap-3 px-3 py-3 transition-colors hover:bg-bg-elevated/60 sm:px-4",
            unread && "bg-accent/[0.035]"
          )}
        >
          <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-bg-elevated text-sm font-semibold text-text ring-1 ring-border">
            {getInitials(who)}
            <span className={cn("absolute -bottom-0.5 -right-0.5 flex h-[21px] w-[21px] items-center justify-center rounded-full border-2 border-bg-surface", tone)}>
              <Icon className="h-3 w-3" strokeWidth={2.2} />
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-1.5 text-sm leading-5">
              <span className="inline-flex min-w-0 items-center gap-1">
                <span className={cn("truncate", unread ? "font-semibold text-text" : "font-medium text-text/90")}>{who}</span>
                <VerifiedBadge category={n.actorVerifiedCategory} />
              </span>
              <span className="text-text-muted">{text}</span>
            </span>
            <span className="mt-1 block text-xs text-text-faint">{timeAgo(n.createdAt)}</span>
          </span>
          {unread ? (
            <span className="h-2 w-2 shrink-0 rounded-full bg-accent" aria-label="ยังไม่อ่าน" />
          ) : (
            <span className="h-2 w-2 shrink-0 rounded-full bg-transparent" />
          )}
        </Link>
      </li>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold text-text">การแจ้งเตือน</h1>
          <p className="mt-0.5 text-xs text-text-muted">กิจกรรมที่เกี่ยวข้องกับคุณ</p>
        </div>
        {unreadCount > 0 && q.status === "success" && (
          <button
            type="button"
            onClick={() => void handleMarkAllRead()}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-accent transition-colors hover:bg-accent/10"
          >
            <CheckCheck className="h-4 w-4" />
            อ่านทั้งหมด
          </button>
        )}
      </header>

      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="กรองการแจ้งเตือน">
        {FILTERS.map((item) => {
          const active = filter === item.id;
          const count = item.id === "unread"
            ? unreadCount
            : item.id === "all"
              ? q.data?.length ?? 0
              : q.data?.filter((n) => n.type === item.id).length ?? 0;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(item.id)}
              className={cn(
                "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition-colors",
                active
                  ? "border-text bg-text text-bg"
                  : "border-border bg-bg-surface text-text-muted hover:border-text/30 hover:text-text"
              )}
            >
              {item.label}
              <span className={cn("tabular-nums", active ? "opacity-70" : "text-text-faint")}>{count}</span>
            </button>
          );
        })}
      </div>

      {q.status === "loading" && (
        <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[76px]" />)}</div>
      )}
      {q.status === "error" && <ErrorState message={q.message} onRetry={q.refetch} />}

      {q.status === "success" && q.data.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-border bg-bg-surface">
          {newItems.length > 0 && (
            <section>
              <h2 className="border-b border-border px-4 py-2.5 text-xs font-semibold text-text">ใหม่</h2>
              <ul className="divide-y divide-border/70">{newItems.map(renderItem)}</ul>
            </section>
          )}
          {previousItems.length > 0 && (
            <section>
              <h2 className="border-b border-border px-4 py-2.5 text-xs font-semibold text-text">ก่อนหน้านี้</h2>
              <ul className="divide-y divide-border/70">{previousItems.map(renderItem)}</ul>
            </section>
          )}
          {visibleItems.length === 0 && (
            <EmptyState icon={Bell} title="ไม่พบการแจ้งเตือนประเภทนี้" description="ลองเลือกตัวกรองประเภทอื่น" />
          )}
        </div>
      )}

      {q.status === "success" && q.data.length > 0 && visibleItems.length === 0 && (
        <EmptyState icon={Bell} title="ไม่พบการแจ้งเตือนประเภทนี้" description="ลองเลือกตัวกรองประเภทอื่น" />
      )}
      {q.status === "success" && q.data.length === 0 && (
        <EmptyState icon={Bell} title="ยังไม่มีการแจ้งเตือน" description="เมื่อมีคนแท็ก ตอบกลับ ถูกใจ หรือติดตามคุณ การแจ้งเตือนจะแสดงที่นี่" />
      )}
    </div>
  );
}
