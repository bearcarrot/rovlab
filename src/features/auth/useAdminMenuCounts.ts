import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useIsAdmin } from "@/features/auth/useIsAdmin";
import { getContactCounts } from "@/services/contact";
import { getFeedbackCounts } from "@/services/coachFeedback";
import { listAdminRankRequests } from "@/services/verifiedRank";
import {
  ADMIN_COUNTS_CHANGED,
  NO_ADMIN_COUNTS,
  isMissingFunction,
  parseAdminMenuCounts,
  type AdminMenuCounts,
} from "./adminMenuCounts";
import { t } from "@/i18n";

// Admin badge counts for the "แอดมิน" menu item (Sidebar + MobileDrawer) and the AdminHub tabs.
// One RPC for all four queues; Sidebar, drawer and AdminHub calls within 3 seconds share it.
// Loads on mount, when the tab becomes visible again, and (fresh) after an admin changes a queue. No polling, no Realtime.

let inflight: { at: number; p: Promise<AdminMenuCounts> } | null = null;

// Before 20261129100000_admin_menu_counts.sql is applied: the per-page RPCs the badges used before (no community count).
async function legacyCounts(): Promise<AdminMenuCounts> {
  const [contact, ranks, coach] = await Promise.all([getContactCounts(), listAdminRankRequests("pending", 0, 1), getFeedbackCounts()]);
  return { contact: contact.newCount, verifiedRank: ranks.total, coach: coach.newReports, communityReports: 0 };
}

async function load(): Promise<AdminMenuCounts> {
  const { data, error } = await supabase.rpc("admin_menu_counts");
  if (error) {
    if (isMissingFunction(error)) return legacyCounts();
    throw new Error(error.message || t("โหลดจำนวนรายการรอตรวจไม่สำเร็จ"));
  }
  return parseAdminMenuCounts(data);
}

export function fetchAdminMenuCounts(force: boolean): Promise<AdminMenuCounts> {
  const now = Date.now();
  if (!force && inflight && now - inflight.at < 3000) return inflight.p;
  const p = load();
  inflight = { at: now, p };
  return p;
}

export function useAdminMenuCounts(): AdminMenuCounts {
  const { isAdmin } = useIsAdmin();
  const [counts, setCounts] = useState<AdminMenuCounts>(NO_ADMIN_COUNTS);

  useEffect(() => {
    if (!isAdmin) {
      setCounts(NO_ADMIN_COUNTS);
      return;
    }
    let alive = true;
    const load = (force: boolean) => {
      fetchAdminMenuCounts(force)
        .then((c) => {
          if (alive) setCounts(c);
        })
        .catch(() => {
          /* badges are best-effort; the admin pages show their own errors */
        });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") load(false);
    };
    const onChanged = () => load(true);
    load(false);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(ADMIN_COUNTS_CHANGED, onChanged);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(ADMIN_COUNTS_CHANGED, onChanged);
    };
  }, [isAdmin]);

  return counts;
}
