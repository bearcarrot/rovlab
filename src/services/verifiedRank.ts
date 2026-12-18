import { supabase } from "@/lib/supabase";
import { functionErrorMessage } from "@/lib/functionError";
import { t } from "@/i18n";

export type VerifiedRank = string;
export type RankRequestStatus = "pending" | "approved" | "rejected" | "revoked";

export interface MyRankRequest {
  id: string;
  requestedRank: VerifiedRank;
  status: RankRequestStatus;
  decisionReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface AdminRankRequest extends MyRankRequest {
  userId: string;
  displayName: string | null;
  handle: string | null;
  openid: string;
  aiResult: {
    uid_readable?: boolean;
    detected_uid?: string;
    rank_readable?: boolean;
    detected_rank?: string;
    image_quality?: string;
    uid_match?: boolean;
    rank_match?: boolean;
    recommendation?: "likely_match" | "mismatch" | "manual_review";
    confidence_score?: number;
    confidence_type?: "evidence_consistency_v1";
  } | null;
  aiModel: string | null;
  expiresAt: string | null;
  totalCount: number;
}

export async function getMyRankRequest(): Promise<MyRankRequest | null> {
  const { data, error } = await supabase.rpc("get_my_rank_request");
  if (error) throw new Error(error.message || t("โหลดสถานะคำขอไม่สำเร็จ"));
  const row = data?.[0];
  if (!row) return null;
  return {
    id: row.id,
    requestedRank: row.requested_rank,
    status: row.status,
    decisionReason: row.decision_reason ?? null,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at ?? null,
  };
}

export async function submitRankRequest(input: {
  openid: string;
  rank: VerifiedRank;
  image: string;
}): Promise<{ id: string; status: "pending"; analysis: { recommendation: string; uidReadable: boolean; rankReadable: boolean } }> {
  const { data, error } = await supabase.functions.invoke("rank-verification-submit", {
    body: { openid: input.openid.trim(), rank: input.rank, image: input.image },
  });
  if (error) throw new Error(await functionErrorMessage(error, t("ส่งคำขอยืนยันแรงค์ไม่สำเร็จ")));
  if (!data?.id) throw new Error(t("ระบบไม่ได้รับคำยืนยัน กรุณาลองใหม่"));
  return data;
}

export async function listAdminRankRequests(status: RankRequestStatus | "all" = "pending", offset = 0, limit = 20) {
  const { data, error } = await supabase.rpc("admin_list_rank_requests", {
    p_status: status === "all" ? null : status,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw new Error(error.message || t("โหลดคำขอยืนยันแรงค์ไม่สำเร็จ"));
  const rows = (data ?? []).map((r: any): AdminRankRequest => ({
    id: r.id,
    userId: r.user_id,
    displayName: r.display_name ?? null,
    handle: r.handle ?? null,
    openid: r.openid,
    requestedRank: r.requested_rank,
    status: r.status,
    decisionReason: r.decision_reason ?? null,
    createdAt: r.created_at,
    reviewedAt: r.reviewed_at ?? null,
    aiResult: r.ai_result ?? null,
    aiModel: r.ai_model ?? null,
    expiresAt: r.expires_at ?? null,
    totalCount: Number(r.total_count ?? 0),
  }));
  return { rows, total: rows[0]?.totalCount ?? 0 };
}

export async function reviewRankRequest(input: {
  id: string;
  decision: "approve" | "reject";
  reason?: string;
  expiresAt?: string;
}): Promise<void> {
  const { error } = await supabase.rpc("admin_review_rank_request", {
    p_id: input.id,
    p_decision: input.decision,
    p_reason: input.reason?.trim() || null,
    p_expires_at: input.expiresAt ?? null,
  });
  if (error) throw new Error(error.message || t("บันทึกผลตรวจสอบไม่สำเร็จ"));
}

export async function revokeVerifiedRank(userId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc("admin_revoke_rank", { p_user: userId, p_reason: reason.trim() });
  if (error) throw new Error(error.message || t("ถอดป้ายไม่สำเร็จ"));
}

export async function setVerifiedRankExpiry(userId: string, expiresAt: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc("admin_set_rank_expiry", {
    p_user: userId,
    p_expires_at: expiresAt,
    p_reason: reason.trim(),
  });
  if (error) throw new Error(error.message || t("แก้วันหมดอายุไม่สำเร็จ"));
}

// Evidence is streamed by an admin-only Edge Function. Never create a public or long-lived object URL.
export async function getRankEvidenceObjectUrl(requestId: string): Promise<string> {
  const baseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, "");
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (!baseUrl || !anonKey) throw new Error(t("Supabase ยังไม่พร้อมใช้งาน"));
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error(t("กรุณาเข้าสู่ระบบใหม่"));
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/functions/v1/rank-verification-evidence?id=${encodeURIComponent(requestId)}`, {
      method: "GET",
      headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
  } catch {
    throw new Error(t("เชื่อมต่อบริการโหลดหลักฐานไม่สำเร็จ"));
  }
  if (!response.ok) {
    throw new Error(response.status === 403 ? t("ไม่มีสิทธิ์ดูหลักฐาน") : t("โหลดหลักฐานไม่สำเร็จ"));
  }
  const contentType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
  if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) {
    throw new Error(t("ไฟล์หลักฐานไม่ใช่รูปภาพ"));
  }
  const blob = await response.blob();
  if (blob.size === 0) throw new Error(t("ไฟล์หลักฐานว่างเปล่า"));
  return URL.createObjectURL(blob);
}
