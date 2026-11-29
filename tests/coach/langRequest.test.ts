import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

// The Edge Function runs on Deno, so these checks read its source instead of importing it.
const index = readFileSync(new URL("../../supabase/functions/ai-coach/index.ts", import.meta.url), "utf8");
const ai = readFileSync(new URL("../../src/services/ai.ts", import.meta.url), "utf8");

test("ai-coach reads lang from the request and normalises it", () => {
  assert.match(index, /const \{ prompt, context, action, lang \} = await req\.json\(\);/);
  assert.match(index, /lang === "en" \? "en" : "th"/);
  assert.match(index, /coachSystemPrompt\(/);
});

test("ai-coach uses the per-request prompt for both models and the cache key", () => {
  assert.doesNotMatch(index, /const SYSTEM = /, "the module-level SYSTEM constant is gone");
  assert.doesNotMatch(index, /\bSYSTEM\b/);
  assert.match(index, /systemInstruction: \{ parts: \[\{ text: system \}\] \}/);
  assert.match(index, /runGeminiLiveCoach\(\{[^}]*systemPrompt: system,[\s\S]*?lang: lang === "en" \? "en" : "th"/);
  assert.match(index, /cacheKey\(\[CACHE_SCHEMA, system, /);
});

test("the client sends the player's language", () => {
  assert.match(ai, /import \{ lang \} from "@\/i18n";/);
  assert.match(ai, /body: \{ prompt, context, action, lang \}/);
});
