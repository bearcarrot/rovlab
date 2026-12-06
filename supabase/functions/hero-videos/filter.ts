// กรองผลค้นหา YouTube ให้เหลือเฉพาะวิดีโอที่ยืนยันได้ว่าเกี่ยวกับฮีโร่ตัวนี้ + เป็น RoV + เป็นภาษาไทย + ไม่ใช่เนื้อหาสกินเถื่อน/โปรแกรมโกง
// ไม่มี import ภายนอก เพื่อให้ทดสอบด้วย node ได้ (tests/videos/filter.test.ts) และใช้ใน Deno edge function ได้

export interface YtSearchItem {
  id?: { videoId?: string };
  snippet?: {
    title?: string;
    description?: string;
    channelTitle?: string;
    channelId?: string;
    publishedAt?: string;
    liveBroadcastContent?: string;
    thumbnails?: Record<string, { url?: string }>;
  };
}

export interface HeroVideo {
  id: string;
  title: string;
  channel: string;
  channelId: string;
  publishedAt: string; // เวลาที่ YouTube รายงานว่าวิดีโอเผยแพร่ (ไม่ใช่เวลาที่เราตรวจ)
  thumbnail: string;
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'" };

// YouTube ส่ง title เป็น HTML entity (เช่น &#39; &amp;)
export const decodeEntities = (s: string) =>
  s.replace(/&(?:amp|lt|gt|quot|apos|#39);/g, (m) => ENTITIES[m] ?? m).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isLatin = (s: string) => /^[\x20-\x7E]+$/.test(s);
// ’ ‘ ` → ' เพื่อให้ "Kil'Groth" จับได้ทั้งแบบพิมพ์ตรงและโค้งงอ
const norm = (s: string) => s.toLowerCase().replace(/[’‘`]/g, "'");

const ROV_MARKER = /(?<![a-z0-9])(rov|aov|arena of valor)(?![a-z0-9])/i;

/** ชื่อฮีโร่ปรากฏเป็นคำเต็มใน title (อังกฤษ = ขอบเขตคำ, ไทย = มีข้อความนั้น); ชื่อสั้นกว่า 3 ตัวไม่ใช้ (กำกวมเกินไป) */
export function titleMentionsHero(title: string, names: string[]): boolean {
  const t = norm(title);
  return names.some((raw) => {
    const n = norm(raw.trim());
    if (n.length < 3) return false;
    return isLatin(n) ? new RegExp(`(?<![a-z0-9])${escapeRe(n)}(?![a-z0-9])`).test(t) : t.includes(n);
  });
}

// ---------------------------------------------------------------------------
// ภาษาไทย: ตัดสินจาก metadata ที่ search.list ส่งมาอยู่แล้ว (title / description / channelTitle) เท่านั้น
// ไม่ฟังเสียง ไม่เรียก API/AI เพิ่ม และไม่ใช้ relevanceLanguage/regionCode เป็นหลักฐาน — ยืนยันไม่ได้ = ไม่แสดง
// ---------------------------------------------------------------------------

const THAI_LETTERS = /[\u0E01-\u0E3A\u0E40-\u0E4E]/g; // พยัญชนะ สระ วรรณยุกต์ (ไม่นับเลขไทยและ ฿)
const LATIN_LETTERS = /[a-z]/gi;
// อักษรที่ไม่ใช่ไทย/ละติน และตัวอักษรเวียดนามเฉพาะ — ถ้า title เป็นแบบนี้โดยไม่มีไทยใน title ถือว่าเป็นภาษาอื่น
const FOREIGN_SCRIPT =
  /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\u0400-\u04ff\u0600-\u06ff]|[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;

const countMatches = (s: string, re: RegExp) => (s.match(re) ?? []).length;
const countThai = (s: string) => countMatches(s, THAI_LETTERS);
const stripUrls = (s: string) => s.replace(/(?:https?:\/\/|www\.)\S+/gi, " ");

/** ตัดชื่อฮีโร่ (อังกฤษ/ไทย) ออกก่อนนับหลักฐานภาษา — ชื่อฮีโร่อย่างเดียวไม่ใช่หลักฐานว่าคลิปเป็นภาษาไทย */
function withoutHeroNames(text: string, names: string[]): string {
  let t = norm(text);
  for (const raw of names) {
    const n = norm(raw.trim());
    if (n.length < 3) continue;
    t = isLatin(n) ? t.replace(new RegExp(`(?<![a-z0-9])${escapeRe(n)}(?![a-z0-9])`, "g"), " ") : t.split(n).join(" ");
  }
  return t;
}

/**
 * มีหลักฐานว่าเป็นคลิปภาษาไทยหรือไม่ (ผ่านอย่างใดอย่างหนึ่ง):
 *  1) title มีอักษรไทยอย่างน้อย 3 ตัว (นอกเหนือจากชื่อฮีโร่)
 *  2) title ไม่ใช่อักษรต่างชาติ และ description เป็นไทยชัดเจน (>= 20 ตัว และ >= 30% ของตัวอักษรหลัง ตัด URL/ชื่อฮีโร่)
 *  3) ชื่อช่องมีอักษรไทย (>= 2 ตัว) และ description มีอักษรไทย >= 10 ตัว
 * ข้อจำกัด: description จาก search.list ถูกตัดสั้นโดย YouTube (~160 ตัวอักษร) และเป็นการตรวจจากข้อความ ไม่ใช่เสียง
 */
export function hasThaiEvidence(
  sn: { title?: string; description?: string; channelTitle?: string },
  heroNames: string[],
): boolean {
  const title = withoutHeroNames(sn.title ?? "", heroNames);
  if (countThai(title) >= 3) return true;
  if (FOREIGN_SCRIPT.test(title)) return false;
  const desc = withoutHeroNames(stripUrls(sn.description ?? ""), heroNames);
  const descThai = countThai(desc);
  const descLetters = descThai + countMatches(desc, LATIN_LETTERS);
  if (descThai >= 20 && descThai / descLetters >= 0.3) return true;
  return countThai(sn.channelTitle ?? "") >= 2 && descThai >= 10;
}

// ---------------------------------------------------------------------------
// คำต้องห้าม: สกินเถื่อน / โปรแกรมโกง (ไทย + อังกฤษ) ตรวจจาก title และ description
// ---------------------------------------------------------------------------

const SEP = String.raw`[\s._\-·•]*`; // ยอมให้คั่นด้วยเว้นวรรค . _ - หรือไม่คั่น ("mid-skin", "midskin", "Mid_Skin")
const WB_L = String.raw`(?<![a-z0-9])`;
const WB_R = String.raw`(?![a-z0-9])`;

// อังกฤษใช้ขอบเขตคำ จึงไม่จับ "description", "javascript", "Hackett", "hackathon"
const LATIN_BANNED = new RegExp(
  `${WB_L}(?:${[
    `(?:mid|mod)${SEP}skins?`,
    `skin${SEP}(?:hacks?|mods?|changers?|injectors?)`,
    `(?:map|auto|wall)${SEP}hacks?`,
    `hack(?:s|ed|er|ers|ing)?`,
    `cheat(?:s|ed|er|ers|ing)?`,
    `scripts?`,
    `aimbot`,
    `mod${SEP}(?:menu|apk)`,
    `modded`,
    `injector`,
  ].join("|")})${WB_R}`,
  "i",
);

// ความหมายปกติที่ไม่เกี่ยวกับการโกง
const LATIN_EXEMPT = new RegExp(`${WB_L}(?:cheat${SEP}sheets?|life${SEP}hacks?|growth${SEP}hacks?)${WB_R}`, "gi");

// ไทยตรวจบนข้อความที่ตัดช่องว่าง/ตัวคั่น/zero-width ออกแล้ว (คนพิมพ์ "มิด สกิน" ก็จับได้)
const THAI_BANNED =
  /สกินเถื่อน|(?:มิด|มอด|ม็อด)สกิน|สกิน(?:ม็?อด|แฮ็?ก)|โปรแกรมเปลี่ยนสกิน|โปรแกรมโกง|โปรแกรมช่วยเล่น|โปรโกง|โกงเกม|แฮ็?ก|สคริป[ตท]?์?/;

const compactThai = (s: string) => s.normalize("NFKC").replace(/[\s\u200b-\u200d\u2060\ufeff._\-·•|/\\]+/g, "");

/** มีคำต้องห้ามในข้อความหรือไม่ (ไม่สนตัวพิมพ์ใหญ่/เล็ก, full-width, ตัวคั่นต่างๆ) */
export function hasBannedTerm(text: string): boolean {
  const latin = text.normalize("NFKC").toLowerCase().replace(LATIN_EXEMPT, " ");
  return LATIN_BANNED.test(latin) || THAI_BANNED.test(compactThai(text));
}

// ---------------------------------------------------------------------------
// วิดีโอ "Mod Skill / สกิลมอด" (คลิปสกิลม็อดจากชุมชน ไม่ใช่สกิลในเกม): ตัดทิ้งตาม title เท่านั้น (#539)
// search.list ไม่ส่ง category/tag มาให้ (ต้องเรียก videos.list เพิ่ม = โควต้าเพิ่ม) title จึงเป็นฟิลด์จริงเดียวที่ใช้ได้
// ตั้งใจให้แคบ: ต้องมีทั้ง "mod" และ "skill" ติดกัน (อังกฤษ: mod skill / modskill / mod-skills, ไทย: สกิลมอด / มอดสกิล / สกิลม็อด)
// ห้ามจับ "มอด" เดี่ยวๆ: ตัวอย่างจริง "ความอดทน" ประกอบเป็น "มอด" เมื่อตัดช่องว่างออก
// ข้อความเดียวกันนี้อยู่ใน src/lib/modSkillVideo.ts (ใช้กรองฝั่ง client ให้มีผลทันทีกับแคชเดิม) มีเทสต์เช็คว่าตรงกัน
// ---------------------------------------------------------------------------

const MOD_SKILL_LATIN = new RegExp(`${WB_L}mod${SEP}skills?${WB_R}`, "i");
const MOD_SKILL_THAI = /สกิลม็?อด|ม็?อดสกิล/;

/** title เป็นคลิป Mod Skill / สกิลมอด หรือไม่ */
export function isModSkillTitle(title: string): boolean {
  return MOD_SKILL_LATIN.test(title.normalize("NFKC").toLowerCase()) || MOD_SKILL_THAI.test(compactThai(title));
}

// description ที่พูดถึงโปรแกรมโกงในเชิงเตือน/ป้องกัน ไม่ควรถูกตัดโดยไม่จำเป็น (ใช้กับ description เท่านั้น; คำต้องห้ามใน title ตัดทันทีเสมอ)
const PROTECTIVE = /ระวัง|ป้องกัน|กันโกง|เตือน|ไม่สนับสนุน|ไม่ควรใช้|ห้ามใช้|รายงานผู้เล่น|รีพอร์ต|anti[\s-]*cheat|beware|warning|fair[\s-]*play|report(?:ing)?\b/i;
// ถ้ามีสัญญาณโฆษณา/แจกโปรแกรม ถือว่าไม่ใช่การเตือน แม้จะมีคำเตือนปนอยู่
const PROMOTIONAL = /undetected|bypass|anti[\s-]*ban|download|ดาวน์โหลด|โหลดฟรี|แจกฟรี|ไม่โดนแบน|ไม่โดนจับ/i;

/** description มีคำต้องห้ามและไม่ใช่บริบทเตือน/ป้องกัน */
export function descriptionIsBanned(title: string, description: string): boolean {
  if (!hasBannedTerm(description)) return false;
  const ctx = `${title}\n${description}`;
  return !(PROTECTIVE.test(ctx) && !PROMOTIONAL.test(ctx));
}

/**
 * ใช้ซ้ำกับแถวแคชเดิม (มีแค่ title/channel ไม่มี description): ตัดคลิปที่ title มีคำต้องห้ามหรือ title ไม่มีหลักฐานภาษาไทย
 * เรียกเฉพาะตอนจะเก็บของเก่าไว้แทนผลใหม่ที่ว่าง เพื่อไม่ให้คลิปที่ไม่ผ่านกติกาใหม่ค้างในแคชต่อไป
 */
export function sanitizeCached(videos: HeroVideo[], heroNames: string[]): HeroVideo[] {
  return videos.filter(
    (v) => !hasBannedTerm(v.title) && !isModSkillTitle(v.title) && countThai(withoutHeroNames(v.title, heroNames)) >= 3,
  );
}

/**
 * เก็บเฉพาะวิดีโอที่: มี id, ไม่ใช่ไลฟ์ที่ยังไม่เริ่ม, title ระบุชื่อฮีโร่, title/คำอธิบายระบุว่าเป็น RoV/AoV,
 * title ไม่มีคำต้องห้ามและไม่ใช่คลิป Mod Skill, มีหลักฐานว่าเป็นภาษาไทย (hasThaiEvidence), และ description ไม่มีคำต้องห้าม (ยกเว้นบริบทเตือน)
 * ตัดซ้ำตาม id เรียงใหม่สุดก่อนตามเวลาเผยแพร่จริงจาก YouTube แล้วตัดเหลือ limit
 * ไม่มีชื่อฮีโร่ที่ใช้ตรวจได้เลย = ไม่คืนอะไร (ยืนยันความเกี่ยวข้องไม่ได้)
 */
export function pickVideos(items: YtSearchItem[], heroNames: string[], limit = 6): HeroVideo[] {
  const seen = new Set<string>();
  const out: HeroVideo[] = [];
  for (const it of items) {
    const id = it.id?.videoId;
    const sn = it.snippet;
    if (!id || !sn || seen.has(id)) continue;
    if (sn.liveBroadcastContent === "upcoming") continue;
    const title = decodeEntities(sn.title ?? "").trim();
    const publishedAt = sn.publishedAt ?? "";
    if (!title || Number.isNaN(Date.parse(publishedAt))) continue;
    if (!titleMentionsHero(title, heroNames)) continue;
    const description = decodeEntities(sn.description ?? "");
    if (!ROV_MARKER.test(`${title}\n${description}`)) continue;
    if (hasBannedTerm(title)) continue;
    if (isModSkillTitle(title)) continue;
    const channel = decodeEntities(sn.channelTitle ?? "").trim();
    if (!hasThaiEvidence({ title, description, channelTitle: channel }, heroNames)) continue;
    if (descriptionIsBanned(title, description)) continue;
    const th = sn.thumbnails;
    const thumbnail = th?.medium?.url ?? th?.high?.url ?? th?.default?.url ?? "";
    if (!thumbnail.startsWith("https://")) continue;
    seen.add(id);
    out.push({
      id,
      title,
      channel,
      channelId: sn.channelId ?? "",
      publishedAt,
      thumbnail,
    });
  }
  out.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  return out.slice(0, limit);
}

// ---- อายุแคช (YouTube quota) ----
// search.list ครั้งละ 100 units, โควต้าฟรี 10,000 units/วัน = รีเฟรชได้ ~100 ครั้ง/วัน
// ฮีโร่ ~130 ตัว รีเฟรชตัวละครั้งต่อรอบ TTL: 24 ชม. = 13,000 units/วัน (เกินโควต้า), 36 ชม. ≈ 8,700, 48 ชม. = 6,500
// จึงไม่ยอมให้ตั้งต่ำกว่า MIN_TTL_HOURS แม้ secret YOUTUBE_CACHE_TTL_HOURS จะตั้งไว้ต่ำกว่า (เพิ่มฮีโร่เยอะขึ้น = ขยับค่านี้ขึ้น)
export const DEFAULT_TTL_HOURS = 48;
export const MIN_TTL_HOURS = 36;

export function cacheTtlHours(raw: string | undefined | null): number {
  const h = Number(raw);
  return Number.isFinite(h) && h > 0 ? Math.max(h, MIN_TTL_HOURS) : DEFAULT_TTL_HOURS;
}
