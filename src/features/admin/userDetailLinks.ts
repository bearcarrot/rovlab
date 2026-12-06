import type { ContactLink } from "@/types/profile";
import { profilePathForHandle } from "../../lib/profileUrl.ts";
import { uuidToShortId } from "../share/shareId.ts";
import { parseContactLinks, validateContactUrl } from "../profile/contactApps.ts";

// Link building for Admin → User Detail (#540). Pure and free of UI imports so tests can run it with plain node.
// Rule: a URL is only produced for a target a normal visitor can open (public and not hidden) and for which a detail
// route exists. Anything else returns null and the UI shows plain text, so private/hidden content never leaks via a link.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

/** Same canonical URL the profile menu uses: /@handle, or /players/:id when the user has no (valid) handle. */
export function adminProfilePath(user: { id: string; handle: string | null }): string {
  return profilePathForHandle(user.handle) ?? `/players/${user.id}`;
}

type RawContact = { app: string; url: string };

/**
 * Split stored contact links into ones that may be shown as icons (known app, https, official host, normalized by the
 * same validator as Public Profile) and the rest. The rest are shown as inert text so an admin can still see and
 * moderate a bad value, but nothing unverified becomes clickable.
 */
export function splitContactLinks(raw: readonly RawContact[]): { openable: ContactLink[]; unverified: RawContact[] } {
  const openable: ContactLink[] = [];
  const unverified: RawContact[] = [];
  for (const l of raw) {
    const parsed = parseContactLinks([l])[0];
    const checked = parsed ? validateContactUrl(parsed.app, parsed.url) : null;
    if (parsed && checked?.ok) openable.push({ app: parsed.app, url: checked.url });
    else unverified.push({ app: l.app, url: l.url });
  }
  return { openable, unverified };
}

export type RecentContentRef = { kind: "combo" | "build" | "draft" | "tier_list"; id: string; isPublic: boolean; hidden: boolean };

/** Detail route of a published item. Combo has no detail page; private or hidden items are never linked. */
export function recentContentPath(c: RecentContentRef): string | null {
  if (!c.isPublic || c.hidden) return null;
  switch (c.kind) {
    case "build":
      return UUID_RE.test(c.id) ? `/build/view/${c.id}` : null;
    case "draft":
      return UUID_RE.test(c.id) ? `/draft/${uuidToShortId(c.id)}` : null;
    case "tier_list":
      return UUID_RE.test(c.id) ? `/tier-list/${c.id}` : null;
    default:
      return null;
  }
}

/** Hero Detail with the comment focused (same ?c=<id> deep link Web Push uses). Hidden comments or comments without a hero stay text. */
export function recentCommentPath(c: { id: string; heroSlug: string | null; hidden: boolean }): string | null {
  if (c.hidden || !c.heroSlug || !SLUG_RE.test(c.heroSlug) || !UUID_RE.test(c.id)) return null;
  return `/heroes/${c.heroSlug}?c=${c.id}`;
}
