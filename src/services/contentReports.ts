import { supabase } from "@/lib/supabase";
import { t } from "@/i18n";
export type ContentReportKind="draft"|"tier_list"|"combo"|"build"|"macro"|"guide";
export type ContentReportReason="spam"|"abuse"|"hate"|"misleading"|"other";
export type ContentReportStatus="new"|"reviewed"|"dismissed"|"actioned";
export interface ContentReport{id:string;kind:ContentReportKind;contentId:string;title:string;ownerId:string|null;reason:ContentReportReason;detail:string|null;status:ContentReportStatus;createdAt:string;reporterName:string|null;}
export async function submitContentReport(input:{kind:ContentReportKind;contentId:string;reason:ContentReportReason;detail:string}):Promise<void>{const {error}=await supabase.rpc("submit_community_content_report",{p_kind:input.kind,p_content_id:input.contentId,p_reason:input.reason,p_detail:input.detail.trim().slice(0,500)||null});if(error){const m=error.message||"";if(m.includes("ALREADY_REPORTED"))throw new Error(t("คุณเคยรายงานเนื้อหานี้แล้ว"));if(m.includes("RATE_LIMITED"))throw new Error(t("ส่งรายงานบ่อยเกินไป กรุณาลองใหม่ภายหลัง"));if(m.includes("NOT_REPORTABLE"))throw new Error(t("ไม่สามารถรายงานเนื้อหานี้ได้"));if(m.includes("LOGIN_REQUIRED"))throw new Error(t("เข้าสู่ระบบก่อนแจ้งรายงาน"));throw new Error(m||t("ส่งรายงานไม่สำเร็จ"));}}
export async function listContentReports(status: ContentReportStatus | "all" = "new"): Promise<ContentReport[]> {
  const { data, error } = await supabase.rpc("admin_list_community_content_reports", { p_status: status, p_limit: 100 });
  if (error) throw new Error(error.message || t("โหลดรายงานไม่สำเร็จ"));
  const rows = (data ?? []) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id), kind: r.content_kind as ContentReportKind, contentId: String(r.content_id),
    title: String(r.content_title ?? t("เนื้อหาถูกลบ")), ownerId: (r.owner_id as string | null) ?? null,
    reason: r.reason as ContentReportReason, detail: (r.detail as string | null) ?? null,
    status: r.status as ContentReportStatus, createdAt: String(r.created_at),
    reporterName: (r.reporter_name as string | null) ?? null,
  }));
}
export async function updateContentReport(id:string,status:ContentReportStatus):Promise<void>{const {error}=await supabase.rpc("admin_update_community_content_report",{p_id:id,p_status:status});if(error)throw new Error(error.message||t("อัปเดตรายงานไม่สำเร็จ"));}
