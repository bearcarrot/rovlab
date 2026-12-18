import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { functionErrorMessage } from "@/lib/functionError";
import { setMyAvatar } from "@/lib/myAvatarStore";
import { getContactApp, parseContactLinks, validateContactUrl } from "@/features/profile/contactApps";
import { PROFILE_LIMITS } from "@/types/profile";
import type { ContactLink, Profile, PublicProfile } from "@/types/profile";
import { legacyRolesToLanes } from "@/features/profile/legacyLaneMapping";
import { readSupporterFlag } from "@/lib/supporter";
import { t } from "@/i18n";

type ProfileRow = {
  id: string;
  handle?: string | null;
  display_name: string | null;
  avatar_url: string | null;
  cover_url?: string | null;
  preferred_roles: string[] | null; // compatibility only; new clients read/write preferred_lanes
  preferred_lanes?: string[] | null;
  preferred_heroes: string[] | null;
  bio: string | null;
  game_name?: string | null;
  contact?: string | null;
  contact_links?: unknown;
  created_at?: string;
  verified_category?: string | null;
  verified_rank?: string | null;
  rank_code?: string | null;
  verified_rank_expires_at?: string | null;
  is_supporter?: boolean | null; // get_public_profile_v2 only; a profiles row never has it
};

function toProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    handle: row.handle ?? null,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    coverUrl: row.cover_url ?? null,
    preferredLanes: row.preferred_lanes ?? legacyRolesToLanes(row.preferred_roles),
    preferredHeroes: row.preferred_heroes ?? [],
    bio: row.bio,
    gameName: row.game_name ?? null,
    contact: row.contact ?? null,
    contactLinks: parseContactLinks(row.contact_links),
    verifiedCategory: row.verified_category ?? null,
    verifiedRank: row.verified_rank && (!row.verified_rank_expires_at || Date.parse(row.verified_rank_expires_at) > Date.now()) ? row.verified_rank : null,
    rankCode: row.verified_rank && (!row.verified_rank_expires_at || Date.parse(row.verified_rank_expires_at) > Date.now())
      ? row.verified_rank
      : row.rank_code !== row.verified_rank ? row.rank_code ?? null : null,
    isSupporter: readSupporterFlag(row.is_supporter),
  };
}

export async function getProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).single();
  if (error) throw error;
  if (!data) return null;
  return toProfile(data as ProfileRow);
}

export type ProfileFriendPreferences = {
  is_discoverable: boolean;
  preferred_ranks: string[];
  preferred_lanes: string[];
  play_styles: string[];
  play_times: string[];
  voice_preference: "any" | "voice" | "no_voice";
};

// Profile editor shares the same private preferences record used by Find Your Friend.
// Keep these helpers in the profile service so profile i18n remains independent from the friends page pack.
export async function getProfileFriendPreferences(): Promise<ProfileFriendPreferences | null> {
  const { data, error } = await supabase.rpc("get_friend_preferences");
  if (error) throw new Error(error.message);
  return ((data ?? []) as ProfileFriendPreferences[])[0] ?? null;
}

export async function saveProfileFriendPreferences(value: ProfileFriendPreferences): Promise<void> {
  const { error } = await supabase.rpc("set_friend_preferences", {
    p_is_discoverable: value.is_discoverable,
    p_preferred_ranks: value.preferred_ranks,
    p_preferred_lanes: value.preferred_lanes,
    p_play_styles: value.play_styles,
    p_play_times: value.play_times,
    p_voice_preference: value.voice_preference,
  });
  if (error) throw new Error(error.message);
}

export async function updateDisplayName(userId: string, displayName: string) {
  const { error } = await supabase.from("profiles").update({ display_name: displayName }).eq("id", userId);
  if (error) throw error;
}

export interface ProfileEdit {
  displayName: string;
  bio: string;
  gameName: string;
  contactLinks: ContactLink[];
  preferredLanes: string[];
  preferredHeroes: string[]; // hero ids
}

// avatar_url is intentionally not editable here: it can only be changed through the moderated `avatar` Edge Function.
// verified_category / account_status are never sent from the client: only admin RPCs can change them.
export async function updateProfile(userId: string, edit: ProfileEdit): Promise<void> {
  const displayName = edit.displayName.trim();
  if (displayName.length < PROFILE_LIMITS.displayNameMin || displayName.length > PROFILE_LIMITS.displayNameMax) {
    throw new Error(t("ชื่อที่แสดงต้องยาว {displayNameMin}–{displayNameMax} ตัวอักษร", { displayNameMin: PROFILE_LIMITS.displayNameMin, displayNameMax: PROFILE_LIMITS.displayNameMax }));
  }
  if (edit.bio.trim().length > PROFILE_LIMITS.bio) throw new Error(t("แนะนำตัวได้ไม่เกิน {bio} ตัวอักษร", { bio: PROFILE_LIMITS.bio }));
  if (edit.gameName.trim().length > PROFILE_LIMITS.gameName) throw new Error(t("ชื่อในเกมได้ไม่เกิน {gameName} ตัวอักษร", { gameName: PROFILE_LIMITS.gameName }));
  const heroes = Array.from(new Set(edit.preferredHeroes));
  if (heroes.length > PROFILE_LIMITS.favoriteHeroes) throw new Error(t("เลือกฮีโร่ที่ถนัดได้สูงสุด {favoriteHeroes} ตัว", { favoriteHeroes: PROFILE_LIMITS.favoriteHeroes }));
  const lanes = Array.from(new Set(edit.preferredLanes));
  const allowedLanes = new Set(["slayer", "jungle", "mid", "abyssal", "roaming"]);
  if (lanes.length > 5 || lanes.some((lane) => !allowedLanes.has(lane))) throw new Error(t("พบ Lane ที่ไม่ถูกต้อง"));

  // Official-URL check again before saving (the database CHECK is the final gate).
  const seen = new Set<string>();
  const links: ContactLink[] = [];
  for (const l of edit.contactLinks) {
    const r = validateContactUrl(l.app, l.url);
    if (!r.ok) throw new Error(`${getContactApp(l.app).label}: ${r.error}`);
    if (seen.has(l.app)) throw new Error(t("เพิ่มแอปเดียวกันซ้ำไม่ได้"));
    seen.add(l.app);
    links.push({ app: l.app, url: r.url });
  }

  const { error } = await supabase
    .from("profiles")
    .update({
      display_name: displayName,
      bio: edit.bio.trim() || null,
      game_name: edit.gameName.trim() || null,
      contact_links: links,
      preferred_lanes: lanes,
      preferred_heroes: heroes,
    })
    .eq("id", userId);
  if (error) throw new Error(error.message);
}

// Uploads a (client-resized) JPEG as base64. The Edge Function moderates it before storing; rejected images throw.
export async function uploadAvatar(base64: string): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke("avatar", { body: { action: "upload", image: base64 } });
  if (error) throw new Error(await functionErrorMessage(error, t("อัปโหลดรูปไม่สำเร็จ")));
  const url = (data?.avatarUrl as string | null) ?? null;
  setMyAvatar(url); // keep the header photo in sync
  return url;
}

export async function removeAvatar(): Promise<void> {
  const { error } = await supabase.functions.invoke("avatar", { body: { action: "remove" } });
  if (error) throw new Error(await functionErrorMessage(error, t("ลบรูปไม่สำเร็จ")));
  setMyAvatar(null);
}

// Public profile RPCs intentionally omit gameName/contactLinks for every viewer.
// Those private fields are available only through the active mutual-match RPC.
export async function getPublicProfile(id: string): Promise<PublicProfile | null> {
  if (!isSupabaseConfigured) return null;
  const { data, error } = await supabase.rpc("get_public_profile_v2", { p_id: id });
  if (error) throw new Error(error.message);
  const row = ((data ?? []) as ProfileRow[])[0];
  if (!row) return null;
  return { ...toProfile(row), createdAt: row.created_at ?? "" };
}

// Own profile page: a profiles row cannot see the private supporters table. The badge is decorative,
// so any failure simply means "no badge".
export async function getMySupporterStatus(): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const { data, error } = await supabase.rpc("get_my_supporter_status");
  if (error) return false;
  return readSupporterFlag(data);
}

/** Upload a client-cropped JPEG cover; moderation and R2 writes stay server-side. */
export async function uploadCover(base64: string): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke("avatar", { body: { action: "cover_upload", image: base64 } });
  if (error) throw new Error(await functionErrorMessage(error, t("อัปโหลดภาพปกไม่สำเร็จ")));
  return (data?.coverUrl as string | null) ?? null;
}

export async function removeCover(): Promise<void> {
  const { error } = await supabase.functions.invoke("avatar", { body: { action: "cover_remove" } });
  if (error) throw new Error(await functionErrorMessage(error, t("ลบภาพปกไม่สำเร็จ")));
}
