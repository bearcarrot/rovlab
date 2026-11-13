import { useEffect, useState } from "react";
import { useIsAdmin } from "@/features/auth/useIsAdmin";
import { getFeedbackCounts } from "@/services/coachFeedback";
import { listAdminRankRequests } from "@/services/verifiedRank";

export const ADMIN_QUEUE_COUNTS_CHANGED = "rovlab:admin-queue-counts-changed";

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
    const load = async () => {
      try {
        const [feedback, ranks] = await Promise.all([
          getFeedbackCounts(),
          listAdminRankRequests("pending", 0, 1),
        ]);
        if (alive) {
          setCounts({
            coach: feedback.newReports,
            verifiedRank: ranks.total,
          });
        }
      } catch {
        // Badges are best-effort; the admin pages still expose their own error states.
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    const onChanged = () => void load();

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
