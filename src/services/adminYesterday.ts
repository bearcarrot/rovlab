import { supabase } from "@/lib/supabase";
import { t } from "@/i18n";

// Admin Dashboard: yesterday (Asia/Bangkok 00:00:00-23:59:59). One read-only RPC, checks is_admin() on the server.
// See supabase/migrations/20261122_admin_dashboard_yesterday.sql for the exact definition and data sources.

export interface YesterdayStats {
  day: string; // YYYY-MM-DD (Bangkok)
  newUsers: number; // accounts created that day
  aiCoach: number; // successful Coach AI answers (event ai_coach_used)
  aiCoachUsers: number; // distinct users behind them
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export async function getYesterdayStats(): Promise<YesterdayStats> {
  // RPC ใหม่ยังไม่อยู่ใน generated types จึงเรียกผ่าน cast เหมือน getDashboardExtras
  const { data, error } = await (
    supabase as unknown as { rpc: (f: string) => PromiseLike<{ data: unknown; error: { message: string } | null }> }
  ).rpc("admin_dashboard_yesterday");
  if (error) throw new Error(error.message || t("โหลดสถิติเมื่อวานไม่สำเร็จ"));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = (data ?? {}) as any;
  return { day: String(d.day ?? ""), newUsers: num(d.new_users), aiCoach: num(d.ai_coach), aiCoachUsers: num(d.ai_coach_users) };
}
