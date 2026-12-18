// Pure helpers for immutable public profile-cover objects stored in R2.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const coverKey = (userId: string, ts: number, ext: "jpg" | "png" | "webp") => `covers/${userId}/${ts}.${ext}`;
export const coverPublicUrl = (base: string, key: string) => `${base.replace(/\/+$/, "")}/${key}`;
export function ownCoverKey(url: string | null | undefined, userId: string, base: string): string | null {
  if (!url || !UUID.test(userId)) return null;
  try {
    const u = new URL(url);
    if (u.origin !== new URL(base).origin) return null;
    const id = userId.toLowerCase();
    const m = new RegExp(`^/covers/${id}/(\\d{10,15})\\.(jpg|png|webp)$`).exec(u.pathname);
    return m ? `covers/${id}/${m[1]}.${m[2]}` : null;
  } catch {
    return null;
  }
}
