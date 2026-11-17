const HANDLE_RE = /^[A-Za-z0-9_]{3,20}$/;

/** Accept both "handle" and "@handle" input while keeping one canonical URL. */
export function normalizeProfileHandle(value: string | null | undefined): string | null {
  const handle = value?.startsWith("@") ? value.slice(1) : value ?? "";
  return HANDLE_RE.test(handle) ? handle : null;
}

/** Canonical public profile URL, matching the familiar TikTok-style @handle format. */
export function profilePathForHandle(value: string | null | undefined): string | null {
  const handle = normalizeProfileHandle(value);
  return handle ? `/@${handle}` : null;
}
