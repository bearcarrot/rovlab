import { t } from "../../i18n/t.ts";
// Admin badge counts (pure part, no runtime imports so tests can load it). Fetching lives in useAdminMenuCounts.ts.
// Source: RPC admin_menu_counts() (supabase/migrations/20261129100000_admin_menu_counts.sql), one request for all four.

// Admin pages fire this after changing a queue (contact status, rank review, Coach AI review, community report).
export const ADMIN_COUNTS_CHANGED = "rovlab:admin-counts-changed";

export interface AdminMenuCounts {
  contact: number; // contact messages still "new"
  verifiedRank: number; // Verified Rank requests pending
  coach: number; // Coach AI dislikes still "new"
  communityReports: number; // Community content reports still "new"
}

export const NO_ADMIN_COUNTS: AdminMenuCounts = { contact: 0, verifiedRank: 0, coach: 0, communityReports: 0 };

const count = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

export function parseAdminMenuCounts(data: unknown): AdminMenuCounts {
  if (!data || typeof data !== "object") return NO_ADMIN_COUNTS;
  const d = data as Record<string, unknown>;
  return {
    contact: count(d.contact),
    verifiedRank: count(d.verified_rank),
    coach: count(d.coach),
    communityReports: count(d.community_reports),
  };
}

export function adminMenuTotal(c: AdminMenuCounts): number {
  return c.contact + c.verifiedRank + c.coach + c.communityReports;
}

/** Screen-reader text for the menu badge: only the queues that have something. */
export function adminCountParts(c: AdminMenuCounts): string[] {
  const parts: [number, string][] = [
    [c.contact, t("ข้อความติดต่อใหม่")],
    [c.verifiedRank, t("คำขอ Verified Rank รอตรวจ")],
    [c.coach, t("รีวิว Coach AI รอตรวจ")],
    [c.communityReports, t("รายงาน Community ใหม่")],
  ];
  return parts.filter(([n]) => n > 0).map(([n, label]) => t("{label} {n} รายการ", { label, n }));
}

/** PostgREST "function not found": the migration is not applied yet (frontend deployed first). */
export function isMissingFunction(error: unknown): boolean {
  return !!error && typeof error === "object" && (error as { code?: unknown }).code === "PGRST202";
}
