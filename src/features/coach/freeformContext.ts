import type { QuickChat } from "./CoachChatContext";

type ConversationMessage = { role: "user" | "coach"; text: string };

const CONTEXT_BUDGET = 5600;

function focusFor(question: string): string {
  const q = question.toLowerCase();
  if (/ดราฟต์|แบน|เลือกฮีโร่|ทีมเรา|ทีมศัตรู|draft|pick|ban/.test(q)) return "draft";
  if (/บิลด์|ไอเทม|รูน|พลังแฝง|build|item|enchant/.test(q)) return "build";
  if (/คอมโบ|combo|ประสานสกิล|ต่อสกิล/.test(q)) return "combo";
  if (/บัฟ|เนิฟ|ปรับสมดุล|รีเวิร์ก|balance|buff|nerf/.test(q)) return "balance";
  if (/แพ้ทาง|ชนะทาง|เคาน์เตอร์|counter|แก้ทาง/.test(q)) return "counter";
  if (/matchup|ดวล|เลนเจอ|สู้กับ/.test(q)) return "matchup";
  return "general";
}

function preferredChat(chats: QuickChat[], focus: string): QuickChat | undefined {
  const patterns: Record<string, (chat: QuickChat) => boolean> = {
    draft: (chat) => chat.id === "draft-eval" || chat.id.startsWith("pick-"),
    build: (chat) => chat.id.startsWith("build-") || chat.id === "item-build",
    combo: (chat) => chat.id === "combo-analysis",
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
  const page: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    const candidate = { ...page, [key]: value };
    if (JSON.stringify({ focus, page: candidate }).length <= CONTEXT_BUDGET) page[key] = value;
  }

  const context: Record<string, unknown> = { focus, page };
  const recent = history.slice(-4).map((message) => ({
    role: message.role,
    text: message.text.slice(0, 500),
  }));
  if (recent.length && JSON.stringify({ ...context, conversation: recent }).length <= CONTEXT_BUDGET) {
    context.conversation = recent;
  }
  return context;
}
