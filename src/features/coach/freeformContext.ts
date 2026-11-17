import type { QuickChat } from "./CoachChatContext";

type ConversationMessage = { role: "user" | "coach"; text: string };

const CONTEXT_BUDGET = 5600;

function focusFor(question: string): string {
  const q = question.toLowerCase();
  if (/สถิติ|อัตราชนะ|win\s?rate|pick\s?rate|ban\s?rate|winrate|pickrate|banrate|อันดับฮีโร่/.test(q)) return "stats";
  if (/tier\s?list|tierlist|จัดอันดับ|ระดับความแข็ง|แรงก์ของฮีโร่|tier\b/i.test(q)) return "tier";
  if (/คอมโบ|combo|ประสานสกิล|ต่อสกิล/.test(q)) return "combo";
  if (/ดราฟต์|แบน|เลือกฮีโร่|ทีมเรา|ทีมศัตรู|draft|pick|ban/.test(q)) return "draft";
  if (/บิลด์|ไอเทม|รูน|พลังแฝง|build|item|enchant/.test(q)) return "build";
  if (/บัฟ|เนิฟ|ปรับสมดุล|รีเวิร์ก|balance|buff|nerf/.test(q)) return "balance";
  if (/แพ้ทาง|ชนะทาง|เคาน์เตอร์|counter|แก้ทาง/.test(q)) return "counter";
  if (/matchup|ดวล|เลนเจอ|สู้กับ/.test(q)) return "matchup";
  return "general";
}

function preferredChat(chats: QuickChat[], focus: string): QuickChat | undefined {
  const patterns: Record<string, (chat: QuickChat) => boolean> = {
    draft: (chat) => chat.id === "draft-eval" || chat.id.startsWith("pick-"),
    build: (chat) => chat.id.startsWith("build-") || chat.id === "item-build",
    combo: (chat) => chat.id === "combo-analysis" || chat.id === "hero-combos",
    stats: (chat) => chat.id === "stats-overview",
    tier: (chat) => chat.id === "tier-list-analysis",
    balance: (chat) => chat.context !== undefined,
    counter: (chat) => ["how-to-face", "pros-cons"].includes(chat.id),
    matchup: (chat) => chat.id === "matchup-plan",
    general: () => false,
  };
  return chats.find(patterns[focus] ?? (() => false));
}

function mergeContexts(chats: QuickChat[], preferred: QuickChat | undefined): Record<string, unknown> {
  const ordered = preferred
    ? [preferred, ...chats.filter((chat) => chat !== preferred)]
    : chats;
  const merged: Record<string, unknown> = {};
  for (const chat of ordered) {
    if (!chat.context || typeof chat.context !== "object" || Array.isArray(chat.context)) continue;
    for (const [key, value] of Object.entries(chat.context as Record<string, unknown>)) {
      if (!(key in merged)) {
        merged[key] = value;
        continue;
      }
      // Keep the richer version when two Quick Chats expose the same field
      // (e.g. full hero abilities vs. the compact build-only skill names).
      const current = JSON.stringify(merged[key] ?? null);
      const candidate = JSON.stringify(value ?? null);
      if (candidate.length > current.length) merged[key] = value;
    }
  }
  return merged;
}

/** Assemble a bounded, merged page snapshot for any freeform Coach question. */
export function buildFreeformCoachContext(
  chats: QuickChat[],
  question: string,
  history: ConversationMessage[],
): Record<string, unknown> {
  const focus = focusFor(question);
  const preferred = preferredChat(chats, focus);
  const source = mergeContexts(chats, preferred);
  const priorities: Record<string, string[]> = {
    combo: ["comboDataStatus", "combos", "comboCount", "hero", "heroes", "abilities", "role", "lane"],
    stats: ["metric", "metricLabel", "rank", "patch", "filters", "totalMatches", "includedCount", "heroes"],
    tier: ["source", "tierList", "tiers", "rank", "patch", "filters", "name", "description"],
    counter: ["enemy", "counteredBy", "countersAgainst", "abilities", "stats"],
    matchup: ["me", "enemy", "matchup"],
    build: ["build", "items", "runes", "enchantments", "hero", "abilities"],
    draft: ["draft", "team", "enemies", "combos", "counters", "recommendations"],
  };
  const priority = priorities[focus] ?? [];
  const entries = Object.entries(source).sort(([a], [b]) => {
    const ai = priority.indexOf(a), bi = priority.indexOf(b);
    return (ai < 0 ? Number.MAX_SAFE_INTEGER : ai) - (bi < 0 ? Number.MAX_SAFE_INTEGER : bi);
  });
  const page: Record<string, unknown> = {};
  const omittedFields: string[] = [], truncatedFields: string[] = [];
  for (const [key, value] of entries) {
    const fits = (candidateValue: unknown) => JSON.stringify({ focus, page: { ...page, [key]: candidateValue } }).length <= CONTEXT_BUDGET;
    if (fits(value)) { page[key] = value; continue; }
    if (Array.isArray(value) && value.length > 0) {
      let low = 0, high = value.length;
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (fits(value.slice(0, mid))) low = mid; else high = mid - 1;
      }
      if (low > 0) { page[key] = value.slice(0, low); truncatedFields.push(key); continue; }
    }
    omittedFields.push(key);
  }
  const context: Record<string, unknown> = { focus, page };
  if (truncatedFields.length) context.truncatedFields = truncatedFields;
  if (omittedFields.length) context.omittedFields = omittedFields;
  const recent = history.slice(-4).map((message) => ({
    role: message.role,
    text: message.text.slice(0, 500),
  }));
  if (recent.length && JSON.stringify({ ...context, conversation: recent }).length <= CONTEXT_BUDGET) {
    context.conversation = recent;
  }
  return context;
}
