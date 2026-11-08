import type { PublicAuthor } from "@/services/publicAuthors";

export type GuideDifficulty = "easy" | "medium" | "hard";

export interface GuideCategory {
  slug: string;
  nameTh: string;
}

export interface GuideSummary {
  id: string;
  slug: string;
  title: string;
  categorySlug: string; // "" = ยังไม่ได้จัดหมวด
  difficulty: GuideDifficulty | null; // null = แอดมินยังไม่ระบุ
  readingMinutes: number;
  excerpt: string;
  sortId?: number; // ลำดับที่แอดมินตั้ง (เล็ก = ก่อน) ไม่มี/0 = เรียงตามระดับความยาก
  source?: "official" | "community";
  authorId?: string | null;
  author?: PublicAuthor | null;
  coverUrl?: string | null;
  patchCode?: string | null;
  publishedAt?: string | null;
}

export interface GuideDetail extends GuideSummary {
  content: string[]; // paragraphs
  heroRefs: string[]; // hero slugs
  heroNames?: Record<string, string>; // slug → ชื่อฮีโร่ (ข้อมูลจริงจาก DB)
  itemRefs?: string[]; // item UUIDs
  itemNames?: string[]; // resolved item names
  isMock: boolean;
}
