import { runGeminiLiveDraft } from "../supabase/functions/ai-coach/liveDraft.ts";

const inputPath = Deno.args[0] ?? "/tmp/case-base.json";
const apiKey = Deno.env.get("GEMINI_API_KEY");
if (!apiKey) throw new Error("Missing GEMINI_API_KEY");

const model = Deno.env.get("GEMINI_BENCH_MODEL") ?? "gemini-3.8-live";
const fixture = JSON.parse(await Deno.readTextFile(inputPath)) as {
  prompt: string;
  context: Record<string, unknown>;
};
const prompt = fixture.prompt + "\n\nข้อมูลดราฟต์ (JSON):\n" +
  JSON.stringify(fixture.context);

const result = await runGeminiLiveDraft({
  apiKey,
  model,
  prompt,
  context: fixture.context,
});

await Deno.writeTextFile(
  "gemini-live-edge-adapter-result.json",
  JSON.stringify(result, null, 2),
);

const summary = {
  ok: result.ok,
  model,
  elapsedMs: result.elapsedMs,
  functionCallCount: result.functionCallCount,
  missingCallRetryUsed: result.missingCallRetryUsed,
  qualityRetryUsed: result.qualityRetryUsed,
  status: result.ok ? 101 : result.status,
  code: result.ok ? undefined : result.code,
};
console.log(JSON.stringify(summary, null, 2));

if (!result.ok) Deno.exit(2);
