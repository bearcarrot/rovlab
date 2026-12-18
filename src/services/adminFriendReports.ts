import { supabase } from "@/lib/supabase";
import { functionErrorMessage } from "@/lib/functionError";
import { t } from "@/i18n";

export type FriendReportStatus = "new" | "reviewed" | "dismissed" | "actioned";
export type FriendReportFilter = FriendReportStatus | "all";
export type FriendReport = {
  id: string;
  reporter_id: string;
  reporter_name: string;
  reported_user_id: string;
  reported_name: string;
  reason: "spam" | "harassment" | "inappropriate" | "scam" | "other";
  detail: string | null;
  status: FriendReportStatus;
  created_at: string;
};

export async function listFriendReports(status: FriendReportFilter): Promise<FriendReport[]> {
  const { data, error } = await supabase.rpc("admin_list_friend_reports", { p_status: status, p_limit: 100 });
  if (error) throw new Error(error.message);
  return (data ?? []) as FriendReport[];
}

export async function updateFriendReport(id: string, status: Exclude<FriendReportStatus, "new">): Promise<void> {
  const { error } = await supabase.rpc("admin_update_friend_report", { p_id: id, p_status: status });
  if (error) throw new Error(error.message);
}

export async function adminRemoveProfileCover(userId: string): Promise<void> {
  const { error } = await supabase.functions.invoke("avatar", { body: { action: "admin_remove_cover", targetUserId: userId } });
  if (error) throw new Error(await functionErrorMessage(error, t("ถอดภาพปกไม่สำเร็จ")));
}
