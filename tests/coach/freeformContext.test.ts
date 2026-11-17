import assert from "node:assert/strict";
import test from "node:test";
import { buildFreeformCoachContext } from "../../src/features/coach/freeformContext.ts";
import type { QuickChat } from "../../src/features/coach/CoachChatContext.ts";

const chats: QuickChat[] = [
  { id: "how-to-play", label: "เล่นยังไง", prompt: "เล่นยังไง", context: { hero: "Butterfly", abilities: [{ name: "Full skill data" }], counteredBy: ["Zill"] } },
  { id: "build-why", label: "บิลด์", prompt: "บิลด์", context: { hero: "Butterfly", build: { items: ["Item A"] }, abilities: [{ name: "Skill names" }] } },
  { id: "combo-analysis", label: "Combo", prompt: "Combo", context: { combos: [{ name: "Dive combo" }] } },
];

test("freeform context merges hero, build and combo data instead of choosing one Quick Chat", () => {
  const result = buildFreeformCoachContext(chats, "วิเคราะห์คอมโบและบิลด์ของ Butterfly", []);
  const page = result.page as Record<string, unknown>;
  assert.equal(page.hero, "Butterfly");
  assert.deepEqual(page.build, { items: ["Item A"] });
  assert.deepEqual(page.combos, [{ name: "Dive combo" }]);
  assert.deepEqual(page.counteredBy, ["Zill"]);
  assert.deepEqual(page.abilities, [{ name: "Full skill data" }]);
});

test("freeform context prioritizes the requested topic and keeps bounded follow-up history", () => {
  const history = Array.from({ length: 6 }, (_, i) => ({ role: i % 2 ? "coach" as const : "user" as const, text: `turn-${i}` }));
  const result = buildFreeformCoachContext(chats, "อธิบายบิลด์นี้", history);
  assert.equal(result.focus, "build");
  assert.deepEqual(result.conversation, history.slice(-4));
  assert.ok(JSON.stringify(result).length <= 5600);
});

test("large page context is bounded without slicing malformed JSON", () => {
  const huge: QuickChat[] = [{ id: "large", label: "large", prompt: "large", context: { huge: "x".repeat(7000), hero: "Butterfly" } }];
  const result = buildFreeformCoachContext(huge, "ถามทั่วไป", []);
  assert.ok(JSON.stringify(result).length <= 5600);
  assert.equal((result.page as Record<string, unknown>).hero, "Butterfly");
});
