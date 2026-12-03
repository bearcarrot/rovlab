import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { isCacheBypassed } from "@/lib/ttlCache";
import { serverNowWithAge } from "@/lib/cacheAge";
import { queueEdgePurge } from "@/services/edgeCache";
import type { Announcement, Status } from "@/features/announcements/types";
import { ERROR_TH, type SaveInput } from "@/features/announcements/form";
import { checkImageFile, objectNameFromUrl } from "@/features/announcements/upload";
import { removeAnnouncementFile, uploadAnnouncementFile } from "@/lib/r2Upload";
import { t } from "../i18n/t.ts";

// Announcements (spec: docs/superpowers/specs/2026-10-16-announcements-design.md).
// READS go through the table API with an explicit column list (created_by has no client grant, so select("*") would fail).
// WRITES (admin) go through SECURITY DEFINER RPCs that check is_admin() on the server. Dismissals are written by an RPC only.

export const ANNOUNCEMENT_COLUMNS =
  "id,title,content,media_type,media_url,link_url,link_label,status,priority,is_dismissible,starts_at,ends_at,created_at,updated_at";

export class AnnouncementError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "AnnouncementError";
    this.code = code;
  }
}

// PostgREST puts the RAISE ... DETAIL value of our RPC errors in `details` (e.g. "FORBIDDEN", "INVALID_TRANSITION").
function toError(error: { message?: string; details?: string | null }, fallback: string): AnnouncementError {
  const code = typeof error.details === "string" && /^[A-Z_]+$/.test(error.details) ? error.details : "UNKNOWN";
  return new AnnouncementError(code, ERROR_TH[code] ?? (error.message || fallback));
}

function ensureConfigured(): void {
  if (!isSupabaseConfigured) throw new Error("Supabase not configured");
}

// ---------------- public ----------------

// The edge snapshot also carries the maintenance row (rpc get_maintenance, read by services/maintenance.ts), so a visit costs one
// request for both. undefined = not in this response (direct read, or an older edge copy); null = the edge could not read it.
type MaintenanceSnapshotRow = Record<string, unknown>;

type PublicAnnouncementSnapshot = {
  items: Announcement[];
  schedule: { serverNow: string; nextChange: string | null };
  maintenance?: MaintenanceSnapshotRow | null;
};

let publicSnapshotRequest: Promise<PublicAnnouncementSnapshot> | null = null;

// A finished edge snapshot is reused for a few seconds, so the maintenance gate and the announcement bar share one request even when
// they ask a moment apart. Its server clocks are moved forward by the time since it arrived.
const REUSE_MS = 15_000;
let lastEdgeSnapshot: { at: number; value: PublicAnnouncementSnapshot } | null = null;

function withAge(snapshot: PublicAnnouncementSnapshot, ageSeconds: string | null): PublicAnnouncementSnapshot {
  const m = snapshot.maintenance;
  return {
    items: snapshot.items,
    schedule: { serverNow: serverNowWithAge(snapshot.schedule.serverNow, ageSeconds), nextChange: snapshot.schedule.nextChange ?? null },
    maintenance: m && typeof m.server_now === "string" ? { ...m, server_now: serverNowWithAge(m.server_now, ageSeconds) } : m,
  };
}

async function fetchPublicSnapshotDirect(): Promise<PublicAnnouncementSnapshot> {
  ensureConfigured();
  const [itemsResult, scheduleResult] = await Promise.all([
    supabase.from("announcements").select(ANNOUNCEMENT_COLUMNS).order("created_at", { ascending: false }).limit(50),
    supabase.rpc("get_announcement_schedule"),
  ]);
  if (itemsResult.error) throw toError(itemsResult.error, t("โหลดประกาศไม่สำเร็จ"));
  if (scheduleResult.error) throw toError(scheduleResult.error, t("โหลดเวลาประกาศไม่สำเร็จ"));
  const row = (Array.isArray(scheduleResult.data) ? scheduleResult.data[0] : scheduleResult.data) as
    | { server_now?: string; next_change?: string | null }
    | null
    | undefined;
  if (!row || typeof row.server_now !== "string") throw new Error("invalid schedule response");
  return {
    items: (itemsResult.data ?? []) as unknown as Announcement[],
    schedule: { serverNow: row.server_now, nextChange: row.next_change ?? null },
  };
}

// Public snapshot uses the existing Vercel Supabase proxy. Admins/dev bypass shared caching.
function fetchPublicSnapshot(): Promise<PublicAnnouncementSnapshot> {
  if (!import.meta.env.PROD || isCacheBypassed()) return fetchPublicSnapshotDirect();
  if (publicSnapshotRequest) return publicSnapshotRequest;
  const reuse = lastEdgeSnapshot;
  const elapsed = reuse ? Date.now() - reuse.at : -1;
  if (reuse && elapsed >= 0 && elapsed < REUSE_MS) return Promise.resolve(withAge(reuse.value, String(Math.round(elapsed / 1000))));

  const request = fetch("/api/sb?t=announcement_snapshot", {
    method: "GET",
    headers: { Accept: "application/json" },
  }).then(async (response) => {
    if (!response.ok || !(response.headers.get("content-type") ?? "").includes("json")) {
      throw new Error("announcement proxy unavailable");
    }
    const payload = (await response.json()) as PublicAnnouncementSnapshot;
    if (!Array.isArray(payload.items) || typeof payload.schedule?.serverNow !== "string") {
      throw new Error("invalid announcement proxy response");
    }
    // The edge keeps this snapshot up to an hour; serverNow is from when it was fetched, so add the copy's Age back.
    // Otherwise a tab opened from an old copy would run its start/end timers late by that much.
    const maintenance = payload.maintenance === null || (payload.maintenance && typeof payload.maintenance === "object")
      ? payload.maintenance
      : undefined;
    const value = withAge({ items: payload.items, schedule: payload.schedule, maintenance }, response.headers.get("age"));
    lastEdgeSnapshot = { at: Date.now(), value };
    return value;
  }).catch(() => fetchPublicSnapshotDirect());

  publicSnapshotRequest = request;
  const clear = () => {
    if (publicSnapshotRequest === request) publicSnapshotRequest = null;
  };
  void request.then(clear, clear);
  return request;
}

// The maintenance row from the shared public snapshot (server_now already corrected), or null/undefined when it is not there.
// Only for visitors in production; services/maintenance.ts checks that before calling.
export async function fetchSnapshotMaintenance(): Promise<MaintenanceSnapshotRow | null | undefined> {
  return (await fetchPublicSnapshot()).maintenance;
}

export async function fetchActiveAnnouncements(): Promise<Announcement[]> {
  return (await fetchPublicSnapshot()).items;
}

// Server clock + next instant at which the public set changes (timestamps only, no content).
export async function fetchSchedule(): Promise<{ serverNow: string; nextChange: string | null }> {
  return (await fetchPublicSnapshot()).schedule;
}

// Signed-in users only (RLS: own rows).
export async function fetchMyDismissals(): Promise<string[]> {
  ensureConfigured();
  const { data, error } = await supabase.from("announcement_dismissals").select("announcement_id");
  if (error) throw toError(error, t("โหลดประกาศที่ซ่อนไม่สำเร็จ"));
  return ((data ?? []) as unknown as { announcement_id: string }[]).map((r) => r.announcement_id);
}

export async function pushDismissals(ids: string[]): Promise<void> {
  ensureConfigured();
  const { error } = await supabase.rpc("dismiss_announcements", { p_ids: ids });
  if (error) throw toError(error, t("บันทึกการซ่อนประกาศไม่สำเร็จ"));
}

// ---------------- admin ----------------

// Admins also see drafts/archived through the admin RLS policy.
export async function listAllAnnouncements(): Promise<Announcement[]> {
  ensureConfigured();
  const { data, error } = await supabase
    .from("announcements")
    .select(ANNOUNCEMENT_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw toError(error, t("โหลดรายการประกาศไม่สำเร็จ"));
  return (data ?? []) as unknown as Announcement[];
}

export async function saveAnnouncement(id: string | null, input: SaveInput): Promise<string> {
  ensureConfigured();
  const { data, error } = await supabase.rpc("admin_save_announcement", {
    p_id: id,
    p_title: input.title,
    p_content: input.content,
    p_media_type: input.mediaType,
    p_media_url: input.mediaUrl,
    p_link_url: input.linkUrl,
    p_link_label: input.linkLabel,
    p_priority: input.priority,
    p_is_dismissible: input.isDismissible,
    p_starts_at: input.startsAt,
    p_ends_at: input.endsAt,
  });
  if (error) throw toError(error, t("บันทึกประกาศไม่สำเร็จ"));
  queueEdgePurge(["announcements"]);
  return data as unknown as string;
}

export async function setAnnouncementStatus(id: string, status: Status): Promise<void> {
  ensureConfigured();
  const { error } = await supabase.rpc("admin_set_announcement_status", { p_id: id, p_status: status });
  if (error) throw toError(error, t("เปลี่ยนสถานะไม่สำเร็จ"));
  queueEdgePurge(["announcements"]);
}

// Web Push to every device that has announcements on (migration 20261202130000_web_push.sql). The server refuses an
// announcement that is not live, a second push of the same one, and more than 3 per 24 hours (message in the error).
export async function pushAnnouncement(id: string): Promise<{ devices: number }> {
  ensureConfigured();
  const { data, error } = await supabase.rpc("admin_push_announcement", { p_id: id });
  if (error) throw toError(error, t("ส่งแจ้งเตือนไม่สำเร็จ"));
  return { devices: Number((data as { devices?: unknown } | null)?.devices) || 0 };
}

// Returns the deleted row's media_url so the caller can clean up storage (see features/announcements/cleanup.ts).
export async function deleteAnnouncement(id: string): Promise<string | null> {
  ensureConfigured();
  const { data, error } = await supabase.rpc("admin_delete_announcement", { p_id: id });
  if (error) throw toError(error, t("ลบประกาศไม่สำเร็จ"));
  queueEdgePurge(["announcements"]);
  return (data ?? null) as unknown as string | null;
}

// ---------------- admin: image storage (Cloudflare R2 via /api/upload, see docs/r2-uploads.md) ----------------

// Validates on the client (type, 2 MB, magic bytes) for fast feedback; the server re-validates, authorises (is_admin),
// builds the key announcements/<uuid>.<ext> and returns the public https://assets.rovlab.app/... URL.
export async function uploadAnnouncementImage(file: File): Promise<string> {
  ensureConfigured();
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const problem = checkImageFile({ type: file.type, size: file.size }, head);
  if (problem !== null) throw new AnnouncementError("UPLOAD_INVALID", problem);
  try {
    return await uploadAnnouncementFile(file);
  } catch {
    throw new AnnouncementError("UPLOAD_FAILED", t("อัปโหลดรูปไม่สำเร็จ"));
  }
}

// Only objects that follow our own naming scheme on our own R2 domain are ever removed (the server re-checks). true = an object was removed.
// Legacy Supabase Storage URLs never match, so they are left untouched.
export async function removeAnnouncementImage(url: string): Promise<boolean> {
  ensureConfigured();
  if (objectNameFromUrl(url) === null) return false;
  return removeAnnouncementFile(url).catch(() => false);
}

// How many other announcements still use this image (admin RLS sees every row).
export async function countMediaReferences(url: string, excludeId: string | null): Promise<number> {
  ensureConfigured();
  let query = supabase.from("announcements").select("id", { count: "exact", head: true }).eq("media_url", url);
  if (excludeId !== null) query = query.neq("id", excludeId);
  const { count, error } = await query;
  if (error) throw toError(error, t("ตรวจสอบการใช้รูปไม่สำเร็จ"));
  return count ?? 0;
}
