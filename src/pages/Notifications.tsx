import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AtSign, Bell, CheckCheck, MessageCircle, ThumbsUp, UserPlus, Users, type LucideIcon } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useNotifications } from "@/features/notifications/NotificationsContext";
import { SwipeToDeleteRow } from "@/features/notifications/SwipeToDeleteRow";
import { useAsync } from "@/hooks/useAsync";
import { deleteNotification, listNotifications, markNotificationRead } from "@/services/community";
import { EmptyState } from "@/components/layout/EmptyState";
import { ErrorState } from "@/components/layout/ErrorState";
import { Skeleton } from "@/components/layout/Skeleton";
import { UserAvatar } from "@/components/UserAvatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { SupporterBadge } from "@/components/SupporterBadge";
import { RankBadge } from "@/components/RankBadge";
import { useToast } from "@/components/ui/toast";
import { timeAgo } from "@/lib/timeAgo";
import { cn } from "@/lib/utils";
import { profilePathForHandle } from "@/lib/profileUrl";
import type { NotificationItem, NotificationType } from "@/types/community";
import { t } from "@/i18n";

type FilterKey = "all" | "unread" | NotificationType;

const EMPTY_NOTIFICATIONS: NotificationItem[] = [];

// สีป้ายประเภทใช้เฉพาะ token ของธีม (accent / rift / loss / win) ไม่ใช้สีนอกพาเลตต์
const META: Record<NotificationType, { icon: LucideIcon; text: string; tone: string }> = {
  mention: { icon: AtSign, text: "กล่าวถึงคุณในความคิดเห็น", tone: "bg-accent text-accent-fg" },
  contact_reply: { icon: MessageCircle, text: "ตอบกลับข้อความติดต่อของคุณ", tone: "bg-accent text-accent-fg" },
  reply: { icon: MessageCircle, text: "ตอบกลับความคิดเห็นของคุณ", tone: "bg-win text-white" },
  like: { icon: ThumbsUp, text: "ถูกใจความคิดเห็นของคุณ", tone: "bg-loss text-white" },
  follow: { icon: UserPlus, text: "เริ่มติดตามคุณ", tone: "bg-rift text-white" },
};

const FILTERS: { id: FilterKey; label: string }[] = [
  { id: "all", label: "ทั้งหมด" },
  { id: "unread", label: "ยังไม่อ่าน" },
  { id: "like", label: "ถูกใจ" },
  { id: "reply", label: "ความคิดเห็น" },
  { id: "mention", label: "การกล่าวถึง" },
  { id: "follow", label: "ผู้ติดตาม" },
  { id: "contact_reply", label: "ข้อความจาก RoV LAB" },
];

function hrefFor(n: NotificationItem): string {
  if (n.type === "contact_reply") return "/contact";
  if (n.type === "follow") return profilePathForHandle(n.actorHandle) ?? `/players/${n.actorId}`;
  if (n.heroSlug && n.commentId) return `/heroes/${n.heroSlug}?c=${n.commentId}`;
  return "/";
}

function isToday(iso: string): boolean {
  return new Date(iso).toDateString() === new Date().toDateString();
}

export function Notifications() {
  const { user } = useAuth();
  const { refresh, markAllRead } = useNotifications();
  const toast = useToast();
  const [filter, setFilter] = useState<FilterKey>("all");
  const [openId, setOpenId] = useState<string | null>(null); // แถวที่ปัดเปิดปุ่มลบอยู่ (เปิดได้ทีละแถว)
  const [deletedIds, setDeletedIds] = useState<ReadonlySet<string>>(() => new Set());
  const q = useAsync(() => (user ? listNotifications() : Promise.resolve<NotificationItem[]>([])), [user?.id]);

  // ซ่อนแถวที่ลบแล้วทันที (ไม่ต้อง refetch ทั้งรายการ ประหยัด request)
  const notificationData = q.status === "success" ? q.data : EMPTY_NOTIFICATIONS;
  const items = useMemo(() => notificationData.filter((item) => !deletedIds.has(item.id)), [notificationData, deletedIds]);
  const unreadCount = useMemo(() => items.filter((item) => !item.readAt).length, [items]);
  const visibleItems = useMemo(() => {
    if (filter === "unread") return items.filter((item) => !item.readAt);
    if (filter === "all") return items;
    return items.filter((item) => item.type === filter);
  }, [filter, items]);

  // แบ่งกลุ่มแบบ Facebook: ใหม่ (ยังไม่อ่าน) → วันนี้ → ก่อนหน้านี้
  const sections = useMemo(
    () => [
      { title: t("ใหม่"), items: visibleItems.filter((item) => !item.readAt) },
      { title: t("วันนี้"), items: visibleItems.filter((item) => !!item.readAt && isToday(item.createdAt)) },
      { title: t("ก่อนหน้านี้"), items: visibleItems.filter((item) => !!item.readAt && !isToday(item.createdAt)) },
    ],
    [visibleItems]
  );

  async function handleMarkAllRead() {
    try {
      await markAllRead();
      await q.refetch();
      toast.success(t("ทำเครื่องหมายอ่านทั้งหมดแล้ว"));
    } catch {
      toast.error(t("ทำเครื่องหมายอ่านทั้งหมดไม่สำเร็จ"));
    }
  }

  async function handleOpenNotification(n: NotificationItem) {
    if (n.readAt) return;
    try {
      await markNotificationRead(n.id);
      await Promise.all([refresh(), q.refetch()]);
    } catch {
      toast.error(t("อัปเดตสถานะการอ่านไม่สำเร็จ"));
    }
  }

  async function handleDelete(n: NotificationItem) {
    setOpenId(null);
    setDeletedIds((prev) => new Set(prev).add(n.id));
    try {
      await deleteNotification(n.id);
    } catch {
      // ลบไม่สำเร็จ → คืนแถวกลับมา
      setDeletedIds((prev) => {
        const next = new Set(prev);
        next.delete(n.id);
        return next;
      });
      toast.error(t("ลบการแจ้งเตือนไม่สำเร็จ"));
      return;
    }
    if (!n.readAt) void refresh(); // อัปเดตตัวเลขบนกระดิ่ง
  }

  function renderItem(n: NotificationItem) {
    const { icon: Icon, text, tone } = META[n.type];
    const who = n.type === "contact_reply" ? "RoV LAB" : n.actorName?.trim() || n.actorHandle;
    const unread = !n.readAt;
    return (
      <li key={n.id} className="overflow-hidden rounded-xl border border-border/50 bg-bg-surface/40">
        <SwipeToDeleteRow
          open={openId === n.id}
          onOpenChange={(o) => setOpenId(o ? n.id : null)}
          onDelete={() => void handleDelete(n)}
          label={t("ลบ")}
        >
          <Link
            to={hrefFor(n)}
            draggable={false}
            onClick={() => void handleOpenNotification(n)}
            className={cn(
              "flex min-h-[72px] items-center gap-3 py-3 pl-3 pr-12 transition-colors sm:pl-4 sm:pr-14",
              "hover:bg-bg-raised/60 active:bg-bg-raised focus-visible:bg-bg-raised/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60",
              unread && "bg-accent/[0.06]"
            )}
          >
            <span className="relative shrink-0">
              {n.type === "contact_reply" ? (
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-bg-raised ring-1 ring-border">
                  <img src="https://assets.rovlab.app/v1/logo-64.webp" alt="RoV LAB" className="h-9 w-9 object-contain" />
                </span>
              ) : (
                <UserAvatar name={who} url={n.actorAvatarUrl} className="h-12 w-12 text-base ring-1 ring-border" />
              )}
              <span
                className={cn(
                  "absolute -bottom-0.5 -right-0.5 flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-bg-surface",
                  tone
                )}
              >
                <Icon className="h-3 w-3" strokeWidth={2.4} />
              </span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm leading-5">
                <span className="inline-flex max-w-full items-center gap-1 align-middle">
                  <span className={cn("truncate", unread ? "font-semibold text-text" : "font-medium text-text/90")}>{who}</span>
                  <VerifiedBadge category={n.actorVerifiedCategory} />
                  {n.actorIsSupporter && <SupporterBadge interactive={false} />}
                  <RankBadge rank={n.actorVerifiedRank || n.actorRankCode} className="h-4 w-4" />
                </span>{" "}
                <span className={unread ? "text-text/90" : "text-text-muted"}>{t(text)}</span>
              </span>
              {n.type === "contact_reply" && n.message && (
                <span className="mt-1 line-clamp-3 whitespace-pre-wrap break-words text-xs leading-5 text-text-muted">{n.message}</span>
              )}
              <span className={cn("mt-0.5 block text-xs", unread ? "font-medium text-accent" : "text-text-faint")}>
                {timeAgo(n.createdAt)}
              </span>
            </span>
            {unread ? (
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent">
                <span className="sr-only">{t("ยังไม่อ่าน")}</span>
              </span>
            ) : (
              <span className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
            )}
          </Link>
        </SwipeToDeleteRow>
      </li>
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 sm:space-y-5">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="font-display text-xl font-semibold sm:text-2xl">{t("การแจ้งเตือน")}</h1>
        <div className="flex flex-wrap items-center gap-1 text-xs font-medium">
          <Link
            to="/feed"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-text-muted transition-colors hover:bg-bg-raised hover:text-text"
          >
            <Users className="h-4 w-4" />
            {t("ฟีดจากผู้เล่นที่ติดตาม")}</Link>
          {unreadCount > 0 && q.status === "success" && (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-accent transition-colors hover:bg-accent/10"
            >
              <CheckCheck className="h-4 w-4" />
              {t("อ่านทั้งหมด")}</button>
          )}
        </div>
      </header>

      <div
        className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="group"
        aria-label={t("กรองการแจ้งเตือน")}
      >
        {FILTERS.map((item) => {
          const active = filter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setFilter(item.id);
                setOpenId(null);
              }}
              className={cn(
                "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition-colors",
                active
                  ? "border-accent/60 bg-accent/15 text-accent"
                  : "border-border bg-bg-surface text-text-muted hover:border-accent/30 hover:text-text"
              )}
            >
              {t(item.label)}
              {item.id === "unread" && unreadCount > 0 && (
                <span className="min-w-[18px] rounded-full bg-accent px-1.5 text-center text-[11px] font-semibold leading-[18px] tabular-nums text-accent-fg">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {q.status === "loading" && (
        <div className="divide-y divide-border/70">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex min-h-[72px] items-center gap-3 px-3 py-3 sm:px-4">
              <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-3/4" />
                <Skeleton className="h-3 w-1/4" />
              </div>
            </div>
          ))}
        </div>
      )}
      {q.status === "error" && <ErrorState message={q.message} onRetry={q.refetch} />}

      {q.status === "success" && visibleItems.length > 0 && (
        <div className="space-y-5">
          {sections.map(
            (s) =>
              s.items.length > 0 && (
                <section key={s.title}>
                  <h2 className="pb-1 font-display text-sm font-semibold text-text">{t(s.title)}</h2>
                  <ul className="space-y-2.5">{s.items.map(renderItem)}</ul>
                </section>
              )
          )}
        </div>
      )}

      {q.status === "success" && items.length > 0 && visibleItems.length === 0 && (
        <EmptyState
          icon={Bell}
          title={filter === "unread" ? t("อ่านครบทุกรายการแล้ว") : t("ไม่พบการแจ้งเตือนประเภทนี้")}
          description={filter === "unread" ? t("ไม่มีการแจ้งเตือนที่ยังไม่อ่าน") : t("ลองเลือกตัวกรองประเภทอื่น")}
        />
      )}
      {q.status === "success" && items.length === 0 && (
        <EmptyState icon={Bell} title={t("ยังไม่มีการแจ้งเตือน")} description={t("เมื่อมีคนแท็ก ตอบกลับ ถูกใจ หรือติดตามคุณ การแจ้งเตือนจะแสดงที่นี่")} />
      )}
    </div>
  );
}
