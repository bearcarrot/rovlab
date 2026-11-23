// ช่วยจัดการ return URL (?next=) — รับเฉพาะ path ภายในเว็บ กัน open redirect
export function safeNext(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return null;
  if (/^\/(login|register|forgot-password|reset-password)(\/|\?|$)/.test(raw)) return null;
  return raw;
}

// URL ที่ Supabase จะพากลับมาหลังยืนยันอีเมล / Google OAuth
export function authCallbackUrl(next?: string | null): string {
  const n = safeNext(next);
  return `${window.location.origin}/login${n ? `?next=${encodeURIComponent(n)}` : ""}`;
}

export function withNext(path: string, next: string | null): string {
  return next ? `${path}?next=${encodeURIComponent(next)}` : path;
}


/** A profile is ready for normal navigation only after its display name passes the existing form rule. */
export function hasCompletedProfile(profile: { displayName?: string | null } | null, minLength = 2): boolean {
  return typeof profile?.displayName === "string" && profile.displayName.trim().length >= minLength;
}
