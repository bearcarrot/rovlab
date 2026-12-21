import { withCors } from "../_shared/cors.ts";
import { readJsonBounded } from "../_shared/request.ts";
import { buildMessage, type Claim } from "./message.ts";
import { generateVapidKeys, safeEqual, sendWebPush, vapidAuthorizer, type PushOutcome, type PushTarget, type VapidKeys } from "./webpush.ts";

// Web Push sender (docs/WEB_PUSH.md, migration 20261202130000_web_push.sql).
//   GET  -> { publicKey } (VAPID applicationServerKey; made once and kept in Vault on first use)
//   POST -> { job } from push_enqueue() via pg_net, with header x-push-secret (Vault: push_webhook_secret)
// Deploy with verify_jwt = false: pg_net sends the shared secret, not a JWT, and the public key is public by design.
// No secrets to set by hand: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by the platform; VAPID_SUBJECT is
// optional (default https://rovlab.app).

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SUBJECT = Deno.env.get("VAPID_SUBJECT") || "https://rovlab.app";
const CONCURRENCY = 10;
const MAX_PAGES = 40; // 40 x 500 devices per job

type EdgeRuntimeGlobal = typeof globalThis & { EdgeRuntime?: { waitUntil(promise: Promise<unknown>): void } };

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`rpc ${fn} ${res.status}`);
  return (await res.json()) as T;
}

// Per-instance memo: Vault is read once per cold start, not per push.
let keysMemo: Promise<VapidKeys> | null = null;
function vapidKeys(): Promise<VapidKeys> {
  keysMemo ??= (async () => {
    const stored = await rpc<VapidKeys | null>("push_vapid_keys");
    if (stored?.public && stored.private) return stored;
    const fresh = await generateVapidKeys();
    return await rpc<VapidKeys>("push_vapid_init", { p_public: fresh.public, p_private: fresh.private });
  })().catch((error) => {
    keysMemo = null;
    throw error;
  });
  return keysMemo;
}

let secretMemo: string | null = null;
async function webhookSecret(): Promise<string | null> {
  secretMemo ??= await rpc<string | null>("push_webhook_secret");
  return secretMemo;
}

async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await fn(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
}

async function runJob(job: number) {
  const authorize = vapidAuthorizer(await vapidKeys(), SUBJECT);
  const totals = { ok: 0, gone: 0, failed: 0 };
  let after: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const claim: (Claim & { targets: PushTarget[] }) | null = await rpc("push_claim_job", { p_job: job, p_after: after });
    if (!claim) break; // unknown job, or another invocation already claimed it
    const result: Record<PushOutcome, string[]> = { ok: [], gone: [], failed: [] };
    await pool(claim.targets, CONCURRENCY, async (target) => {
      const message = buildMessage(claim, target.lang);
      if (!message) return;
      result[await sendWebPush(target, JSON.stringify(message), authorize, { ttl: 24 * 3600, urgency: "normal" })].push(target.id);
    });
    const done = !claim.more || claim.targets.length === 0 || page === MAX_PAGES - 1;
    await rpc("push_finish_job", { p_job: job, p_ok: result.ok, p_gone: result.gone, p_failed: result.failed, p_done: done });
    totals.ok += result.ok.length;
    totals.gone += result.gone.length;
    totals.failed += result.failed.length;
    if (done) break;
    after = claim.targets[claim.targets.length - 1].id;
  }
  return totals;
}

Deno.serve(withCors(async (req) => {
  if (req.method === "GET") {
    try {
      const keys = await vapidKeys();
      return json({ publicKey: keys.public }, 200, { "Cache-Control": "public, max-age=3600" });
    } catch (error) {
      console.error("push: VAPID keys unavailable", error);
      return json({ error: "UNAVAILABLE" }, 503);
    }
  }

  let expected: string | null;
  try {
    expected = await webhookSecret();
  } catch (error) {
    console.error("push: webhook secret unavailable", error);
    return json({ error: "UNAVAILABLE" }, 503);
  }
  const given = req.headers.get("x-push-secret") ?? "";
  if (!expected || !given || !safeEqual(given, expected)) return json({ error: "FORBIDDEN" }, 403);

  const parsed = await readJsonBounded(req, 4_096);
  if (!parsed.ok) return json({ error: parsed.reason === "too_large" ? "PAYLOAD_TOO_LARGE" : "BAD_REQUEST" }, parsed.reason === "too_large" ? 413 : 400);
  const job = parsed.value && typeof parsed.value === "object" && !Array.isArray(parsed.value)
    ? (parsed.value as { job?: unknown }).job
    : undefined;
  if (typeof job !== "number" || !Number.isSafeInteger(job) || job <= 0) return json({ error: "BAD_REQUEST" }, 400);

  const work = runJob(job).then(
    (totals) => console.log("push: job", job, totals),
    (error) => console.error("push: job failed", job, error),
  );
  const runtime = (globalThis as EdgeRuntimeGlobal).EdgeRuntime;
  if (runtime?.waitUntil) {
    runtime.waitUntil(work); // answer pg_net right away; a large announcement keeps sending in the background
    return json({ accepted: true }, 202);
  }
  await work;
  return json({ accepted: true });
}, ["GET", "POST"]));
