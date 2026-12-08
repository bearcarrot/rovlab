// Notification text for one device, from what push_claim_job() returns (migrations 20261202130000, 20261207100000).
// The service worker (public/sw.js) shows { title, body, url, tag } and only opens same-origin paths.

export type NotificationPayload = {
  type: "reply" | "mention";
  actor: string | null;
  excerpt: string | null;
  hero: string | null;
  comment: string | null;
};
export type AnnouncementPayload = { id: string; title: string; excerpt: string | null; priority: string };
// Admin Alerts (#542): event + pending count (+ hero slug and comment id for a comment report). No names, emails or message text.
export type AdminAlertEvent = "comment_report" | "content_report" | "rank_request" | "contact_message";
export type AdminAlertPayload = { event: AdminAlertEvent; pending?: number | null; hero?: string | null; comment?: string | null };
export type AdminAlertKind = "admin_comment_report" | "admin_content_report" | "admin_rank_request" | "admin_contact";
export type Claim =
  | { kind: "notification"; payload: NotificationPayload | null; targets: unknown[]; more: boolean }
  | { kind: "announcement"; payload: AnnouncementPayload | null; targets: unknown[]; more: boolean }
  | { kind: AdminAlertKind; payload: AdminAlertPayload | null; targets: unknown[]; more: boolean };

export type PushMessage = { title: string; body: string; url: string; tag: string };

const TEXT = {
  th: {
    reply: (who: string) => `${who} ตอบกลับคอมเมนต์ของคุณ`,
    mention: (who: string) => `${who} กล่าวถึงคุณในคอมเมนต์`,
    someone: "มีคน",
    announcement: "ประกาศจาก RoV LAB",
    admin: {
      comment_report: { title: "มีรายงานคอมเมนต์ใหม่", body: "แตะเพื่อตรวจสอบคอมเมนต์ที่ถูกรายงาน" },
      content_report: { title: "มีรายงาน Community ใหม่", body: "รอตรวจสอบ" },
      rank_request: { title: "มีคำขอ Verified Rank รอตรวจ", body: "รอตรวจสอบ" },
      contact_message: { title: "มีข้อความติดต่อใหม่", body: "รอตรวจสอบ" },
      pending: (n: number) => `รอตรวจสอบ ${n} รายการ`,
    },
  },
  en: {
    reply: (who: string) => `${who} replied to your comment`,
    mention: (who: string) => `${who} mentioned you in a comment`,
    someone: "Someone",
    announcement: "RoV LAB announcement",
    admin: {
      comment_report: { title: "New comment report", body: "Tap to review the reported comment" },
      content_report: { title: "New Community report", body: "Waiting for review" },
      rank_request: { title: "Verified Rank request waiting", body: "Waiting for review" },
      contact_message: { title: "New contact message", body: "Waiting for review" },
      pending: (n: number) => `${n} waiting for review`,
    },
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

// Where an admin alert opens. All are same-origin paths; /admin re-checks the role (RLS and RPCs re-check it again).
// ?tab= is read once by AdminHub and removed. A comment report opens the comment itself, where the admin can hide it.
const ADMIN_TAB: Record<Exclude<AdminAlertEvent, "comment_report">, string> = {
  content_report: "/admin?tab=reports",
  rank_request: "/admin?tab=rank",
  contact_message: "/admin?tab=contact",
};

function buildAdminMessage(p: AdminAlertPayload | null, t: typeof TEXT.th): PushMessage | null {
  if (!p || !(p.event in t.admin)) return null;
  const text = t.admin[p.event];
  if (p.event === "comment_report") {
    const deepLink = p.hero && p.comment && SLUG.test(p.hero) && UUID.test(p.comment);
    return {
      title: text.title,
      body: text.body,
      url: deepLink ? `/heroes/${p.hero}?c=${p.comment}` : "/admin",
      tag: p.comment && UUID.test(p.comment) ? `admin-comment-${p.comment}` : "admin-comment_report",
    };
  }
  const pending = Number.isSafeInteger(p.pending) && (p.pending as number) > 0 ? (p.pending as number) : 0;
  return {
    title: text.title,
    body: pending > 0 ? t.admin.pending(pending) : text.body,
    url: ADMIN_TAB[p.event],
    tag: `admin-${p.event}`, // one notification per kind: a newer one replaces the older instead of stacking
  };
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
  if (claim.kind !== "announcement") return buildAdminMessage(claim.payload, t);
  const a = claim.payload;
  if (!a) return null;
  return {
    title: clip(a.title, 100) || t.announcement,
    body: clip(a.excerpt, 140) || t.announcement,
    url: "/",
    tag: UUID.test(a.id) ? `announcement-${a.id}` : "rovlab-announcement",
  };
}
