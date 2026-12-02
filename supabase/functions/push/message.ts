// Notification text for one device, from what push_claim_job() returns (migration 20261202130000).
// The service worker (public/sw.js) shows { title, body, url, tag } and only opens same-origin paths.

export type NotificationPayload = {
  type: "reply" | "mention";
  actor: string | null;
  excerpt: string | null;
  hero: string | null;
  comment: string | null;
};
export type AnnouncementPayload = { id: string; title: string; excerpt: string | null; priority: string };
export type Claim =
  | { kind: "notification"; payload: NotificationPayload | null; targets: unknown[]; more: boolean }
  | { kind: "announcement"; payload: AnnouncementPayload | null; targets: unknown[]; more: boolean };

export type PushMessage = { title: string; body: string; url: string; tag: string };

const TEXT = {
  th: {
    reply: (who: string) => `${who} ตอบกลับคอมเมนต์ของคุณ`,
    mention: (who: string) => `${who} กล่าวถึงคุณในคอมเมนต์`,
    someone: "มีคน",
    announcement: "ประกาศจาก RoV LAB",
  },
  en: {
    reply: (who: string) => `${who} replied to your comment`,
    mention: (who: string) => `${who} mentioned you in a comment`,
    someone: "Someone",
    announcement: "RoV LAB announcement",
  },
};

const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const graphemes = new Intl.Segmenter("th", { granularity: "grapheme" });

// Cuts on grapheme boundaries, so a Thai vowel/tone mark or an emoji is never split from its base character.
export function clip(value: string | null | undefined, max: number): string {
  const s = (value ?? "").replace(/\s+/g, " ").trim();
  const parts = Array.from(graphemes.segment(s), (g) => g.segment);
  return parts.length > max ? parts.slice(0, max - 1).join("").trimEnd() + "…" : s;
}

export function buildMessage(claim: Claim, lang: string): PushMessage | null {
  const t = lang === "en" ? TEXT.en : TEXT.th;
  if (claim.kind === "notification") {
    const p = claim.payload;
    if (!p || (p.type !== "reply" && p.type !== "mention")) return null;
    const who = clip(p.actor, 40) || t.someone;
    const deepLink = p.hero && p.comment && SLUG.test(p.hero) && UUID.test(p.comment);
    return {
      title: t[p.type](who),
      body: clip(p.excerpt, 140),
      url: deepLink ? `/heroes/${p.hero}?c=${p.comment}` : "/notifications",
      tag: p.comment && UUID.test(p.comment) ? `comment-${p.comment}` : "rovlab-notification",
    };
  }
  const a = claim.payload;
  if (!a) return null;
  return {
    title: clip(a.title, 100) || t.announcement,
    body: clip(a.excerpt, 140) || t.announcement,
    url: "/",
    tag: UUID.test(a.id) ? `announcement-${a.id}` : "rovlab-announcement",
  };
}
