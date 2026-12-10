export type EmojiKey = "fire" | "laugh" | "clap";

export const EMOJIS: { key: EmojiKey; icon: string; label: string }[] = [
  { key: "fire", icon: "🔥", label: "ไฟลุก" },
  { key: "laugh", icon: "😂", label: "ขำ" },
  { key: "clap", icon: "👏", label: "ปรบมือ" },
];

export type ReportReason = "spam" | "abuse" | "hate" | "sexual" | "other";

export const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: "spam", label: "สแปม / โฆษณา" },
  { value: "abuse", label: "คำหยาบ / ด่าทอ" },
  { value: "hate", label: "เหยียด / ยุยงเกลียดชัง" },
  { value: "sexual", label: "เนื้อหาไม่เหมาะสมทางเพศ" },
  { value: "other", label: "อื่น ๆ" },
];

export type CommentSort = "top" | "new";

export interface CommentRow {
  id: string;
  parentId: string | null;
  userId: string;
  authorName: string | null;
  handle: string;
  avatarUrl: string | null;
  isAdmin: boolean;
  authorRole: "member" | "moderator" | "admin" | "super_admin";
  verifiedCategory?: string | null; // Verified Creator category (independent of isAdmin)
  rankCode?: string | null;
  isSupporter?: boolean; // donor badge (is_supporter)
  replyToName: string | null;
  replyToHandle: string | null;
  body: string;
  createdAt: string;
  editedAt: string | null;
  pinned: boolean;
  hidden: boolean;
  likeCount: number;
  dislikeCount: number;
  replyCount: number;
  emojiCounts: Partial<Record<EmojiKey, number>>;
  myValue: 1 | -1 | null;
  myEmojis: EmojiKey[];
}

export type NotificationType = "mention" | "reply" | "like" | "follow" | "contact_reply";

export interface NotificationItem {
  id: string;
  type: NotificationType;
  actorId: string;
  actorName: string | null;
  actorHandle: string;
  actorVerifiedCategory?: string | null;
  /** null/undefined until the list_notifications RPC returns actor_avatar_url (migration 20261110) */
  actorAvatarUrl?: string | null;
  actorVerifiedRank?: string | null;
  actorRankCode?: string | null;
  actorIsSupporter?: boolean; // donor badge (actor_is_supporter)
  commentId: string | null;
  heroSlug: string | null;
  createdAt: string;
  readAt: string | null;
  message?: string | null;
}

export interface HandleSuggestion {
  id: string;
  handle: string;
  displayName: string | null;
  avatarUrl: string | null;
  verifiedCategory?: string | null;
  rankCode?: string | null;
}

export interface FeedItem {
  id: string;
  heroSlug: string;
  body: string;
  createdAt: string;
  parentId: string | null;
  userId: string;
  authorName: string | null;
  handle: string;
  avatarUrl: string | null;
  verifiedCategory?: string | null;
  rankCode?: string | null;
  isSupporter?: boolean; // donor badge (is_supporter)
}
