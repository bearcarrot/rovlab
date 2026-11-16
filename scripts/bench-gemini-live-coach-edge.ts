import { runGeminiLiveCoach } from "../supabase/functions/ai-coach/liveCoach.ts";

const apiKey = Deno.env.get("GEMINI_API_KEY")?.trim();
if (!apiKey) throw new Error("GEMINI_API_KEY is required");
const model = Deno.env.get("GEMINI_BENCH_MODEL")?.trim() || "gemini-3.8-live";

const result = await runGeminiLiveCoach({
  apiKey,
  model,
  systemPrompt: [
    "คุณคือ Coach AI ของ RoV LAB",
    "ตอบภาษาไทยเท่านั้น ใช้ข้อมูลที่ได้รับเท่านั้น ห้ามแต่งชื่อสกิลหรือสถิติ",
    "หากข้อมูลไม่พอให้ระบุข้อจำกัดอย่างตรงไปตรงมา",
  ].join("\n"),
  prompt: [
    "ผู้เล่นใช้ Omen ในเลน Dark Slayer และต้องเจอ Riktor",
    "ข้อมูลที่ยืนยันได้มีเพียงชื่อฮีโร่และเลน ไม่มีรายละเอียดสกิลหรือสถิติ",
    "แนะนำแนวทางรับมือแบบปลอดภัย 2-3 ประโยค ห้ามแต่งชื่อสกิลหรืออ้าง Win Rate",
  ].join("\n"),
});

const artifact = {
  ok: result.ok,
  model,
  text: result.ok ? result.text : undefined,
  usage: result.ok ? result.usage : undefined,
  elapsedMs: result.elapsedMs,
  functionCallCount: result.functionCallCount,
  errorCode: result.ok ? undefined : result.code,
};
await Deno.writeTextFile("gemini-live-coach-adapter-result.json", JSON.stringify(artifact, null, 2));
console.log(JSON.stringify(artifact));
if (!result.ok) throw new Error("Gemini Live Coach smoke failed: " + result.code);
