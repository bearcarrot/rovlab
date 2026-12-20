import { supabase } from "@/lib/supabase";
import type { ContactLink } from "@/types/profile";
import { parseContactLinks } from "@/features/profile/contactApps";
import { t } from "@/i18n";

export type FriendPreferences = {
  user_id: string;
  is_discoverable: boolean;
  preferred_ranks: string[];
  preferred_lanes: string[];
  play_styles: string[];
  play_times: string[];
  voice_preference: "any" | "voice" | "no_voice";
  updated_at: string;
};

export type FriendCandidate = {
  user_id: string;
  handle: string | null;
  display_name: string;
  avatar_url: string | null;
  cover_url: string | null;
  bio: string | null;
  preferred_lanes: string[];
  preferred_heroes: string[];
  rank_code: string | null;
  verified_rank: string | null;
  verified_rank_expires_at: string | null;
  play_styles: string[];
  play_times: string[];
  voice_preference: "any" | "voice" | "no_voice";
  compatibility_score: number;
};

export type FriendMatch = {
  match_id: string;
  matched_at: string;
  user_id: string;
  handle: string | null;
  display_name: string;
  avatar_url: string | null;
  cover_url: string | null;
  rank_code: string | null;
  verified_rank: string | null;
  preferred_lanes: string[];
  preferred_heroes: string[];
  game_name: string | null;
  contact_links: ContactLink[];
  play_styles: string[];
  play_times: string[];
  voice_preference: "any" | "voice" | "no_voice";
};

const RPC_MESSAGES: Record<string, string> = {
  LOGIN_REQUIRED: "กรุณาเข้าสู่ระบบก่อนใช้งาน",
  PROFILE_UNAVAILABLE: "บัญชีนี้ไม่พร้อมใช้งาน",
  PROFILE_INCOMPLETE: "กรุณาตั้งชื่อโปรไฟล์ก่อนเปิดการค้นหา",
  DISCOVERY_DISABLED: "เปิดการค้นหาในตั้งค่าก่อน",
  INVALID_PREFERENCES: "ค่าการตั้งค่าไม่ถูกต้อง",
  SWIPE_RATE_LIMITED: "วันนี้คุณเลือกผู้เล่นครบจำนวนแล้ว ลองใหม่ภายหลัง",
  TARGET_UNAVAILABLE: "ผู้เล่นนี้ไม่พร้อมให้จับคู่แล้ว",
  ALREADY_SWIPED: "คุณเคยเลือกผู้เล่นนี้แล้ว",
  REPORT_RATE_LIMITED: "ส่งรายงานบ่อยเกินไป ลองใหม่ภายหลัง",
  ALREADY_REPORTED: "คุณรายงานผู้เล่นนี้แล้ว",
  MATCH_NOT_FOUND: "ยกเลิก Match ไม่สำเร็จ",
  INVALID_TARGET: "บล็อกผู้เล่นไม่สำเร็จ",
  TARGET_NOT_FOUND: "ไม่พบผู้เล่นที่ต้องการรายงาน",
  INVALID_REPORT: "ข้อมูลรายงานไม่ถูกต้อง",
};

function fail(error: { message: string } | null, fallback: string): void {
  if (!error) return;
  throw new Error(RPC_MESSAGES[error.message] ? t(RPC_MESSAGES[error.message]) : t(fallback));
}

export async function getFriendPreferences(): Promise<FriendPreferences | null> {
  const { data, error } = await supabase.rpc("get_friend_preferences");
  fail(error, "โหลดการตั้งค่าหาเพื่อนไม่สำเร็จ");
  return ((data ?? []) as FriendPreferences[])[0] ?? null;
}

export async function saveFriendPreferences(value: Omit<FriendPreferences, "user_id" | "updated_at">): Promise<void> {
  const { error } = await supabase.rpc("set_friend_preferences", {
    p_is_discoverable: value.is_discoverable,
    p_preferred_ranks: value.preferred_ranks,
    p_preferred_lanes: value.preferred_lanes,
    p_play_styles: value.play_styles,
    p_play_times: value.play_times,
    p_voice_preference: value.voice_preference,
  });
  fail(error, "บันทึกการตั้งค่าไม่สำเร็จ");
}

export async function getFriendCandidates(cursor?: Pick<FriendCandidate, "compatibility_score" | "user_id">): Promise<FriendCandidate[]> {
  const { data, error } = await supabase.rpc("get_friend_candidates", {
    p_limit: 10,
    p_after_score: cursor?.compatibility_score ?? null,
    p_after_id: cursor?.user_id ?? null,
  });
  fail(error, "โหลดรายชื่อผู้เล่นไม่สำเร็จ");
  return (data ?? []) as FriendCandidate[];
}

export async function submitFriendSwipe(targetId: string, action: "like" | "pass"): Promise<{ matched: boolean; matchId: string | null }> {
  const { data, error } = await supabase.rpc("submit_friend_swipe", { p_target_id: targetId, p_action: action });
  fail(error, "บันทึกการเลือกไม่สำเร็จ");
  const row = ((data ?? []) as { matched: boolean; match_id: string | null }[])[0];
  return { matched: Boolean(row?.matched), matchId: row?.match_id ?? null };
}

export async function getFriendMatches(): Promise<FriendMatch[]> {
  const { data, error } = await supabase.rpc("get_friend_matches");
  fail(error, "โหลดรายการ Match ไม่สำเร็จ");
  return ((data ?? []) as Array<Omit<FriendMatch, "contact_links"> & { contact_links: unknown }>).map((row) => ({
    ...row,
    contact_links: parseContactLinks(row.contact_links),
  }));
}

export async function unmatchFriend(matchId: string): Promise<void> {
  const { error } = await supabase.rpc("unmatch_friend", { p_match_id: matchId });
  fail(error, "ยกเลิก Match ไม่สำเร็จ");
}

export async function blockFriend(targetId: string): Promise<void> {
  const { error } = await supabase.rpc("block_friend", { p_target_id: targetId });
  fail(error, "บล็อกผู้เล่นไม่สำเร็จ");
}

export async function reportFriend(targetId: string, reason: "spam" | "harassment" | "inappropriate" | "scam" | "other", detail?: string): Promise<void> {
  const { error } = await supabase.rpc("report_friend", {
    p_target_id: targetId,
    p_reason: reason,
    p_detail: detail?.trim() || null,
  });
  fail(error, "ส่งรายงานไม่สำเร็จ");
}
