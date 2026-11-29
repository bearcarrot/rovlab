// ช่วยจัดการ return URL (?next=) — รับเฉพาะ path ภายในเว็บ กัน open redirect
export function safeNext(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return null;
  // Browsers drop tab/CR/LF and treat a backslash like "/" while parsing a URL, so "/\t/evil.example" would become "//evil.example".
  // Refuse control characters and backslashes anywhere instead of trying to normalize them.
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) return null;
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


/** A profile is ready only after the user has replaced the placeholder created by the auth trigger. */
export function hasCompletedProfile(profile: { displayName?: string | null } | null, minLength = 2): boolean {
  const name = typeof profile?.displayName === "string" ? profile.displayName.trim() : "";
  if (name.length < minLength || name === "ผู้เล่น") return false; // i18n-ignore: DB placeholder name, not UI text
  // handle_new_user() creates "ผู้เล่น" + four hex chars when no display_name was supplied.
  if (/^ผู้เล่น[0-9a-f]{4}$/i.test(name)) return false;
  return true;
}
