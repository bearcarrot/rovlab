import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/features/auth/AuthContext";
import { countUnread, markAllNotificationsRead } from "@/services/community";
import { hasPushDevice } from "@/features/push/support";

interface NotificationsValue {
  unread: number;
  refresh: () => Promise<void>;
  markAllRead: () => Promise<void>;
}

const NotificationsContext = createContext<NotificationsValue>({
  unread: 0,
  refresh: async () => {},
  markAllRead: async () => {},
});

// Re-count while the tab is visible. Replaces a Supabase Realtime subscription, whose
// always-on replication poller was consuming the project's Disk IO budget.
// 15 minutes (was 5): every poll is one API Gateway request, so a tab left open all day
// now generates one third as many scheduled unread-count requests.
const POLL_MS = 900_000;
// Coming back to the tab only re-counts if the last count is older than this (quick tab/app switches cost nothing).
// 5 minutes (was 30 s): on phones every app switch fires visibilitychange, and each re-count is one API Gateway request.
const VISIBLE_MIN_MS = 300_000;

// One unread counter for the whole app (bell badge). Refreshes on mount, every POLL_MS while the
// tab is visible, and when the tab becomes visible again (if the last count is older than VISIBLE_MIN_MS).
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { user, isConfigured } = useAuth();
  const userId = user?.id;
  const [unread, setUnread] = useState(0);
  const lastRefreshAt = useRef(0);

  const refresh = useCallback(async () => {
    if (!userId || !isConfigured) {
      setUnread(0);
      return;
    }
    lastRefreshAt.current = Date.now();
    try {
      setUnread(await countUnread(userId));
    } catch {
      /* keep the previous count */
    }
  }, [userId, isConfigured]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!userId || !isConfigured) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const stop = () => {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    };
    const start = () => {
      stop();
      timer = setInterval(() => void refresh(), POLL_MS);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        if (Date.now() - lastRefreshAt.current >= VISIBLE_MIN_MS) void refresh();
        start();
      } else {
        stop();
      }
    };
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [userId, isConfigured, refresh]);

  // Web Push (docs/WEB_PUSH.md): a push that arrives while a tab is open re-counts the bell right away (public/sw.js
  // posts "rovlab:push"), and after sign-in this browser's subscription is re-sent if it rotated or the language changed.
  // Members who never turned push on here do not load the push module at all.
  useEffect(() => {
    if (!userId || !isConfigured || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      if ((event.data as { type?: unknown } | null)?.type === "rovlab:push") void refresh();
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    navigator.serviceWorker.startMessages?.(); // addEventListener alone does not start delivery in every browser
    if (hasPushDevice()) void import("@/features/push/push").then((m) => m.syncPushSubscription(userId)).catch(() => {});
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [userId, isConfigured, refresh]);

  const markAllRead = useCallback(async () => {
    if (!userId) return;
    await markAllNotificationsRead(userId);
    setUnread(0);
  }, [userId]);

  const value = useMemo(() => ({ unread, refresh, markAllRead }), [unread, refresh, markAllRead]);
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications() {
  return useContext(NotificationsContext);
}
