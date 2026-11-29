import { useEffect, useState } from "react";
import { useIsAdmin } from "@/features/auth/useIsAdmin";
import { getFeedbackCounts } from "@/services/coachFeedback";
import { listAdminRankRequests } from "@/services/verifiedRank";

export const ADMIN_QUEUE_COUNTS_CHANGED = "rovlab:admin-queue-counts-changed";

// Pending Verified Rank count, shared by Sidebar / MobileDrawer / AdminHub: calls within 3 seconds reuse one request,
// so the menu badge costs admins at most one extra RPC per page load or tab return (none extra on /admin).
let rankInflight: { at: number; p: Promise<number> } | null = null;
export function fetchPendingRankCount(force: boolean): Promise<number> {
  const now = Date.now();
  if (!force && rankInflight && now - rankInflight.at < 3000) return rankInflight.p;
  const p = listAdminRankRequests("pending", 0, 1).then((r) => r.total);
  rankInflight = { at: now, p };
  return p;
}

interface AdminQueueCounts {
  coach: number;
  verifiedRank: number;
}

// Load once for AdminHub, then refresh on tab return or after an admin updates a queue.
// Intentionally no interval, Realtime subscription, or background polling.
export function useAdminQueueCounts(): AdminQueueCounts {
  const { isAdmin } = useIsAdmin();
  const [counts, setCounts] = useState<AdminQueueCounts>({ coach: 0, verifiedRank: 0 });

  useEffect(() => {
    if (!isAdmin) {
      setCounts({ coach: 0, verifiedRank: 0 });
      return;
    }

    let alive = true;
    const load = async (force = false) => {
      try {
        const [feedback, verifiedRank] = await Promise.all([getFeedbackCounts(), fetchPendingRankCount(force)]);
        if (alive) {
          setCounts({
            coach: feedback.newReports,
            verifiedRank,
          });
        }
      } catch {
        // Badges are best-effort; the admin pages still expose their own error states.
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    const onChanged = () => void load(true); // after a review: fresh count, never a reused one

    void load();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(ADMIN_QUEUE_COUNTS_CHANGED, onChanged);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(ADMIN_QUEUE_COUNTS_CHANGED, onChanged);
    };
  }, [isAdmin]);

  return counts;
}

// Menu badge (Sidebar / MobileDrawer): pending Verified Rank requests. Admins only; loads on mount, on tab return and when
// an admin reviews a request (ADMIN_QUEUE_COUNTS_CHANGED, forced so the badge drops right away). No polling.
export function useAdminPendingRankCount(): number {
  const { isAdmin } = useIsAdmin();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!isAdmin) {
      setCount(0);
      return;
    }
    let alive = true;
    const load = (force: boolean) => {
      fetchPendingRankCount(force)
        .then((n) => {
          if (alive) setCount(n);
        })
        .catch(() => {
          /* badge is best-effort */
        });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") load(false);
    };
    const onChanged = () => load(true);
    load(false);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(ADMIN_QUEUE_COUNTS_CHANGED, onChanged);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(ADMIN_QUEUE_COUNTS_CHANGED, onChanged);
    };
  }, [isAdmin]);

  return count;
}
