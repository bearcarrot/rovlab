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

test("statistics and Tier List questions select their own context", () => {
  const data: QuickChat[] = [
    { id: "stats-overview", label: "สถิติ", prompt: "สถิติ", context: { metric: "Win Rate", rank: "Commander+", heroes: [{ name: "Butterfly", value: 52.1 }] } },
    { id: "tier-list-analysis", label: "Tier", prompt: "Tier", context: { source: "curated", tiers: [{ tier: "S+", heroes: ["Butterfly"] }] } },
    { id: "how-to-play", label: "เล่น", prompt: "เล่น", context: { abilities: [{ name: "Skill" }], unrelated: "x".repeat(5000) } },
  ];
  const stats = buildFreeformCoachContext(data, "วิเคราะห์สถิติ Win Rate", []);
  assert.equal(stats.focus, "stats");
  assert.equal((stats.page as Record<string, unknown>).metric, "Win Rate");
  assert.ok(JSON.stringify(stats).length <= 5600);
  const tier = buildFreeformCoachContext(data, "ทำไม Butterfly อยู่ Tier S+", []);
  assert.equal(tier.focus, "tier");
  assert.equal((tier.page as Record<string, unknown>).source, "curated");
  assert.deepEqual((tier.page as Record<string, unknown>).tiers, [{ tier: "S+", heroes: ["Butterfly"] }]);
});

test("large relevant arrays retain a bounded prefix and disclose truncation", () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({ name: "Hero " + i, note: "x".repeat(250) }));
  const result = buildFreeformCoachContext([{ id: "combo-analysis", label: "Combo", prompt: "Combo", context: { combos: rows, comboCount: rows.length } }], "วิเคราะห์ Combo", []);
  const page = result.page as Record<string, unknown>;
  assert.ok(Array.isArray(page.combos));
  assert.ok((page.combos as unknown[]).length > 0 && (page.combos as unknown[]).length < rows.length);
  assert.deepEqual(result.truncatedFields, ["combos"]);
  assert.ok(JSON.stringify(result).length <= 5600);
});
