#!/usr/bin/env node
/**
 * Read-only Gemini Draft benchmark.
 *
 * Input JSON: { "prompt": "...", "context": { ... } }
 * Required env: GEMINI_API_KEY
 * Optional env: GEMINI_BENCH_MODEL (defaults to gemini-3.5-flash-lite)
 *
 * This script calls Google Gemini directly. It does not call Supabase, modify
 * app configuration, or deploy anything.
 */

import { readFile } from "node:fs/promises";

const MODEL = process.env.GEMINI_BENCH_MODEL || "gemini-3.5-flash-lite";
const API_KEY = process.env.GEMINI_API_KEY;

function argValue(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const inputPath = argValue("--input");
if (!API_KEY) {
  console.error("Missing GEMINI_API_KEY environment variable.");
  process.exit(1);
}
if (!inputPath) {
  console.error("Usage: GEMINI_API_KEY=... node scripts/bench-gemini-draft.mjs --input ./draft-case.json");
  process.exit(1);
}

const source = JSON.parse(await readFile(inputPath, "utf8"));
if (typeof source.prompt !== "string" || !source.prompt.trim() || !source.context || typeof source.context !== "object") {
  console.error('Input must contain a non-empty "prompt" and an object "context".');
  process.exit(1);
}

const responseSchema = {
  type: "OBJECT",
  properties: {
    advantage: { type: "STRING", enum: ["our_team", "enemy_team", "even", "insufficient_data"] },
    confidence: { type: "STRING", enum: ["high", "medium", "low"] },
    verdict_reason: { type: "ARRAY", items: { type: "STRING" } },
    strengths: { type: "ARRAY", items: { type: "STRING" } },
    risks: { type: "ARRAY", items: { type: "STRING" } },
    combos: { type: "ARRAY", items: { type: "STRING" } },
    counterplay: { type: "ARRAY", items: { type: "STRING" } },
    game_plan: {
      type: "OBJECT",
      properties: {
        early: { type: "STRING" },
        mid: { type: "STRING" },
        late: { type: "STRING" },
      },
      required: ["early", "mid", "late"],
    },
    data_gaps: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: [
    "advantage", "confidence", "verdict_reason", "strengths", "risks",
    "combos", "counterplay", "game_plan", "data_gaps",
  ],
};

const systemInstruction = [
  "คุณเป็นโค้ช RoV (Arena of Valor) วิเคราะห์ดราฟต์เป็นภาษาไทย",
  "ยึดข้อมูลใน context เท่านั้น ห้ามแต่งสกิล กลไก สถิติ หรือ matchup ที่ไม่มีข้อมูล",
  "แยกข้อเท็จจริงจากการประเมินเชิงกลยุทธ์ หากข้อมูลไม่พอให้ระบุใน data_gaps และเลือก insufficient_data ได้",
  "ห้ามบังคับเลือกทีมที่ได้เปรียบเมื่อหลักฐานไม่พอ และห้ามฟันธงผลแพ้ชนะ",
  "คำแนะนำต้องทำตามได้จริงและเชื่อมกับฮีโร่/สกิลที่มีข้อมูลรองรับ",
  "ส่งออกตาม JSON Schema เท่านั้น ห้ามใส่ Markdown หรือข้อความนอก JSON.",
].join("\n");

const payload = {
  systemInstruction: { parts: [{ text: systemInstruction }] },
  contents: [{
    role: "user",
    parts: [{ text: source.prompt + "\n\nข้อมูลดราฟต์ (JSON):\n" + JSON.stringify(source.context) }],
  }],
  generationConfig: {
    temperature: 0.2,
    maxOutputTokens: 4096,
    responseMimeType: "application/json",
    responseSchema,
  },
};

const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`;
const started = performance.now();
const response = await fetch(url, {
  method: "POST",
  headers: { "Content-Type": "application/json", "x-goog-api-key": API_KEY },
  body: JSON.stringify(payload),
});
const elapsedMs = Math.round(performance.now() - started);
const raw = await response.text();

if (!response.ok) {
  console.error(JSON.stringify({
    ok: false,
    model: MODEL,
    status: response.status,
    elapsedMs,
    error: raw.slice(0, 1200),
  }, null, 2));
  process.exit(1);
}

let data;
try {
  data = JSON.parse(raw);
} catch {
  console.error("Gemini returned a non-JSON HTTP response.");
  process.exit(1);
}

const candidate = data.candidates?.[0];
const text = (candidate?.content?.parts ?? []).map((part) => part.text ?? "").join("");
let parsed;
let parseError = null;
try {
  parsed = JSON.parse(text);
} catch (error) {
  parseError = String(error);
}

const required = [
  "advantage", "confidence", "verdict_reason", "strengths", "risks",
  "combos", "counterplay", "game_plan", "data_gaps",
];
const missingFields = parsed && typeof parsed === "object"
  ? required.filter((key) => !(key in parsed))
  : required;

const result = {
  ok: Boolean(parsed && missingFields.length === 0),
  model: MODEL,
  elapsedMs,
  finishReason: candidate?.finishReason ?? null,
  usage: data.usageMetadata ?? null,
  jsonParsed: Boolean(parsed),
  missingFields,
  parseError,
  response: parsed ?? text,
};

console.log(JSON.stringify(result, null, 2));
if (!result.ok) process.exitCode = 2;
