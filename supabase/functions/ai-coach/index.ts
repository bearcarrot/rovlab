import { withCors } from "../_shared/cors.ts";
import { readJsonBounded } from "../_shared/request.ts";
import { coachSystemPrompt } from "./prompt.ts";
import { runGeminiLiveDraft } from "./liveDraft.ts";
import { runGeminiLiveCoach } from "./liveCoach.ts";
import { acquireLiveAdmission, liveAdmissionSnapshot } from "./liveAdmission.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { loadProxyRows } from "./proxyData.ts";
import {
  RETRYABLE,
  ResponseCache,
  actionKey,
  attemptPlan,
  cacheKey,
  providerErrorCode,
  safeRouteRequest,
  shouldValidateGroundedNames,
  stopsAll,
  type Tier,
} from "./router.ts";
import {
  buildLatestPatchNotesContext,
  isPatchNotesQuestion,
  unavailablePatchNotesContext,
  type PatchBalanceRecord,
  type PatchHeroRecord,
  type PatchRecord,
} from "./patchNotesContext.ts";
import { buildApprovedFeedbackContext, buildGuideKnowledgeContext, buildItemKnowledgeContext, buildPatchHistoryContext, isGuideQuestion, isItemKnowledgeQuestion, isPatchHistoryQuestion } from "./knowledgeContext.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const PROXY_URL = Deno.env.get("ROVLAB_PROXY_URL")?.trim() || "https://rovlab.app/api/sb";
const proxyRead = <T>(table: string, query: Record<string, string>) => {
  const params = new URLSearchParams(query);
  params.sort();
  return loadProxyRows<T>(PROXY_URL, table, params.toString());
};

type QuotaInfo = { remaining: number | null; limit: number; unlimited: boolean; resetsAt: string | null };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });


// เพดานขนาด context (ตัวอักษรของ JSON) ฝั่ง client เผื่อไว้ที่ 7200 (ดู coachContext.ts)
const CONTEXT_LIMIT = 8000;

// ภาษาไทยกินโทเคนเยอะ และโมเดลแบบ thinking นับโทเคนที่คิดรวมในเพดานนี้ด้วย
// 2048 ทำให้คำตอบยาวๆ ถูกตัดกลางประโยค (finishReason = MAX_TOKENS)
// (ยังไม่ลด: ดู usageMetadata.thoughtsTokenCount ใน log ก่อนค่อยปรับ)
const MAX_OUTPUT_TOKENS = 8192;

// ต่ำลงเพื่อให้ยึดข้อมูลที่ส่งไป (เดิม 0.7)
const TEMPERATURE = 0.3;

// จำกัดจำนวนครั้งต่อผู้ใช้ต่อวัน (UTC) กัน account เดียวใช้โควต้า Gemini หมด (RPC consume_ai_quota, migration 20261006_ai_coach_daily_quota)
// นี่คือโควต้าของ RoV LAB ต่อผู้ใช้ แยกจากโควต้าของ Gemini (provider) ที่ใช้ code "provider_quota"
const DAILY_LIMIT = 20;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cleanModel = (m: string) => m.trim().replace(/^models\//, "");

// แคชคำตอบ (ต่อ isolate ของ Edge Function, best effort): เฉพาะคำตอบที่ผ่านการตรวจแล้ว; โควต้าต่อผู้ใช้ยังถูกหักก่อนเสมอ
const CACHE_SCHEMA = "v8";
const CACHE_TTL_MS = 10 * 60 * 1000;
type Answer =
  | { ok: true; out: string; cacheable: boolean }
  | { ok: false; status: number; code: string; error: string };
const answers = new ResponseCache<Answer>(CACHE_TTL_MS);

// Flash โดน 429 → ข้าม Flash ชั่วคราว (ต่อ isolate) ไม่เสียเวลายิงซ้ำทุกคำขอ
const FLASH_COOLDOWN_MS = 60_000;
let flashBlockedUntil = 0;

// Gemini Live Free Tier can return quota errors; cool down this isolate to avoid repeated failed WebSocket handshakes.
const LIVE_QUOTA_COOLDOWN_MS = 60_000;
const LIVE_ERROR_COOLDOWN_MS = 2 * 60 * 1000;
let liveBlockedUntil = 0;

// Latest patch snapshot is shared within this Edge isolate to avoid repeating Proxy reads.
const PATCH_NOTES_CACHE_TTL_MS = 5 * 60 * 1000;
let patchNotesCache: { at: number; context: Record<string, unknown> } | null = null;
let extraKnowledgeCache: { at: number; key: string; context: Record<string, unknown> } | null = null;
type ItemCatalogRow = { name?: string | null; name_th?: string | null; stats?: string[] | null; passive?: string | null };
let itemCatalogCache: { at: number; rows: ItemCatalogRow[] } | null = null;
const ITEM_CATALOG_CACHE_TTL_MS = 5 * 60 * 1000;
type HeroCatalogRow = { id?: string; name?: string | null; name_th?: string | null };
let heroCatalogCache: { at: number; rows: HeroCatalogRow[] } | null = null;
const HERO_CATALOG_CACHE_TTL_MS = 10 * 60 * 1000;
type PatchData = { patches: PatchRecord[]; changes: PatchBalanceRecord[]; heroes: PatchHeroRecord[] };
const patchDataCache = new Map<string, { at: number; data: PatchData }>();
const patchDataPending = new Map<string, Promise<PatchData>>();
const PATCH_DATA_CACHE_TTL_MS = 5 * 60 * 1000;
let approvedFeedbackCache: { at: number; rows: Array<{ question?: string | null; admin_note?: string | null }> } | null = null;
const APPROVED_FEEDBACK_CACHE_TTL_MS = 15 * 60 * 1000;


 // Item definitions are global catalog data, not patch-scoped. Cache the bounded
 // catalog read per Edge isolate so repeated item questions do not hit the DB.
async function loadItemCatalog(): Promise<ItemCatalogRow[]> {
  if (itemCatalogCache && Date.now() - itemCatalogCache.at < ITEM_CATALOG_CACHE_TTL_MS) return itemCatalogCache.rows;
  const rows = await proxyRead<ItemCatalogRow>("items", { select: "name,name_th,stats,passive", limit: "500" });
  itemCatalogCache = { at: Date.now(), rows };
  return rows;
}

async function loadHeroCatalog(): Promise<HeroCatalogRow[]> {
  if (heroCatalogCache && Date.now() - heroCatalogCache.at < HERO_CATALOG_CACHE_TTL_MS) return heroCatalogCache.rows;
  const rows = await proxyRead<HeroCatalogRow>("heroes", { select: "id,name,name_th" });
  heroCatalogCache = { at: Date.now(), rows };
  return rows;
}

async function loadPatchData(changeLimit: "250" | "1000"): Promise<PatchData> {
  const cached = patchDataCache.get(changeLimit);
  if (cached && Date.now() - cached.at < PATCH_DATA_CACHE_TTL_MS) return cached.data;
  const pending = patchDataPending.get(changeLimit);
  if (pending) return pending;
  const request = Promise.all([
    proxyRead<PatchRecord>("patches", { select: "code,released_at", order: "released_at.desc", limit: "50" }),
    proxyRead<PatchBalanceRecord>("hero_balance_changes", {
      select: "hero_id,kind,tag,reason,skill_changes,changed_at,patches(code)", order: "changed_at.desc", limit: changeLimit,
    }),
    loadHeroCatalog(),
  ]).then(([patches, changes, heroes]) => {
    const data = { patches, changes, heroes: heroes as PatchHeroRecord[] };
    patchDataCache.set(changeLimit, { at: Date.now(), data });
    return data;
  }).finally(() => { patchDataPending.delete(changeLimit); });
  patchDataPending.set(changeLimit, request);
  return request;
}
 
// Read only the small, admin-approved correction set. The cache is isolate-local;
// no new table, vector service, scheduled job, or per-request DB query is required.
async function loadApprovedFeedback(
  admin: { from: (table: string) => any },
  prompt: string,
): Promise<{ context: Record<string, unknown> | null; source: "hit" | "miss" | "stale" | "error" }> {
  if (approvedFeedbackCache && Date.now() - approvedFeedbackCache.at < APPROVED_FEEDBACK_CACHE_TTL_MS) {
    return { context: buildApprovedFeedbackContext(approvedFeedbackCache.rows, prompt), source: "hit" };
  }
  try {
    const { data, error } = await admin.from("coach_feedback")
      .select("question, admin_note")
      .eq("status", "fixed")
      .eq("rating", "dislike")
      .not("admin_note", "is", null)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    const rows = (data ?? []) as Array<{ question?: string | null; admin_note?: string | null }>;
    approvedFeedbackCache = { at: Date.now(), rows };
    return { context: buildApprovedFeedbackContext(rows, prompt), source: "miss" };
  } catch (error) {
    console.warn("ai-coach approved feedback unavailable", error instanceof Error ? error.message : "unknown");
    if (approvedFeedbackCache) {
      return { context: buildApprovedFeedbackContext(approvedFeedbackCache.rows, prompt), source: "stale" };
    }
    return { context: null, source: "error" };
  }
}


// ตั้ง secret GEMINI_THINKING_LEVEL_LITE / GEMINI_THINKING_LEVEL_FLASH (เช่น "low") เพื่อเปิด thinkingConfig; ไม่ตั้ง = ไม่ส่ง (พฤติกรรมเดิม)
const thinkingFor = (t: Tier) => {
  const lvl = Deno.env.get(t === "lite" ? "GEMINI_THINKING_LEVEL_LITE" : "GEMINI_THINKING_LEVEL_FLASH")?.trim();
  return lvl ? { thinkingConfig: { thinkingLevel: lvl } } : {};
};

function callGemini(model: string, key: string, payload: string) {
  return fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: payload,
      signal: AbortSignal.timeout(45_000),
    },
  );
}

// ---- ตรวจว่า AI ไม่อ้างฮีโร่ที่ไม่อยู่ในข้อมูลที่ส่งไป ----
// ดึงรายชื่อฮีโร่ผ่าน Cloudflare Proxy (cache 10 นาที) ถ้าดึงไม่ได้ให้ข้ามการตรวจ (fail open)
let nameCache: { at: number; names: string[] } | null = null;
const NAME_TTL_MS = 10 * 60 * 1000;

// deno-lint-ignore no-explicit-any
async function loadHeroNames(): Promise<string[]> {
  if (nameCache && Date.now() - nameCache.at < NAME_TTL_MS) return nameCache.names;
  try {
    const data = await loadHeroCatalog();
    const set = new Set<string>();
    for (const r of data) {
      for (const n of [r.name, r.name_th]) if (typeof n === "string" && n.trim()) set.add(n.trim());
    }
    nameCache = { at: Date.now(), names: [...set] };
    return nameCache.names;
  } catch {
    return nameCache?.names ?? [];
  }
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isLatin = (s: string) => /^[\x20-\x7E]+$/.test(s);

// คืนชื่อฮีโร่ที่ปรากฏในคำตอบ แต่ไม่ได้อยู่ในข้อมูลที่ส่งให้ AI (haystack)
function findUnknownHeroes(answer: string, names: string[], haystack: string): string[] {
  const found: string[] = [];
  for (const name of names) {
    if (name.length < 3 || haystack.includes(name)) continue;
    const hit = isLatin(name)
      ? new RegExp(`(?<![A-Za-z0-9])${escapeRe(name)}(?![A-Za-z0-9])`).test(answer)
      : name.length >= 4 && answer.includes(name);
    if (hit) found.push(name);
  }
  return found;
}

// ---- ตรวจว่า AI ไม่อ้างชื่อไอเทมที่ไม่อยู่ในข้อมูลที่ส่งไป (ใช้เฉพาะเมื่อ context มี build.items) ----
// Derive names from the same global item catalog used by knowledge retrieval; never issue a second URL shape.

async function loadItemNames(): Promise<string[]> {
  try {
    const data = await loadItemCatalog();
    const set = new Set<string>();
    for (const r of data) {
      for (const n of [r.name, r.name_th]) {
        if (typeof n !== "string") continue;
        const t = n.trim();
        if (t.length >= (isLatin(t) ? 5 : 6)) set.add(t);
      }
    }
    return [...set];
  } catch {
    return itemCatalogCache?.rows.flatMap((r) => [r.name, r.name_th])
      .filter((n): n is string => typeof n === "string" && n.trim().length >= (isLatin(n.trim()) ? 5 : 6)) ?? [];
  }
}

// คืนชื่อไอเทมที่ปรากฏในคำตอบ แต่ไม่ได้อยู่ในข้อมูลที่ส่งให้ AI (haystack)
function findUnknownItems(answer: string, names: string[], haystack: string): string[] {
  const hay = haystack.toLowerCase();
  const ans = answer.toLowerCase();
  const found: string[] = [];
  for (const name of names) {
    const n = name.toLowerCase();
    if (hay.includes(n)) continue;
    const hit = isLatin(name) ? new RegExp(`(?<![a-z0-9])${escapeRe(n)}(?![a-z0-9])`).test(ans) : ans.includes(n);
    if (hit) found.push(name);
  }
  return found;
}

type GeminiResult =
  | { ok: true; out: string; used: string; usedTier: Tier | "live" }
  | { ok: false; status: number; code: string; error: string };

const fail = (status: number, code: string, error: string): Answer => ({ ok: false, status, code, error });

const ms = (t0: number) => Math.round(performance.now() - t0);

Deno.serve(withCors(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  // log ต่อคำขอ: ไม่มี key/token/ข้อมูลส่วนตัว/เนื้อหา prompt-context (ไม่ log user id ด้วย)
  const T0 = performance.now();
  // deno-lint-ignore no-explicit-any
  const log: Record<string, any> = { evt: "ai-coach", id: crypto.randomUUID(), calls: [] };
  // Request-local quota state: isolates may handle concurrent requests, so never store this at module scope.
  let quotaInfo: QuotaInfo | null = null;
  const done = async (res: Response, outcome: string) => {
    log.outcome = outcome;
    log.status = res.status;
    log.geminiCalls = log.calls.length;
    log.totalMs = ms(T0);
    console.log(JSON.stringify(log));
    if (quotaInfo && res.headers.get("Content-Type")?.includes("application/json")) {
      const body = await res.clone().json().catch(() => null);
      if (body !== null && typeof body === "object" && !Array.isArray(body)) {
        return json({ ...(body as Record<string, unknown>), quota: quotaInfo }, res.status);
      }
    }
    return res;
  };

  // Require a real signed-in user (the anon key alone is not enough)
  const sb = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } },
  );
  let t = performance.now();
  const { data: { user } } = await sb.auth.getUser();
  log.authMs = ms(t);
  if (!user) return done(json({ error: "unauthorized" }, 401), "unauthorized");
  if (!user.email_confirmed_at) {
    return done(json({ error: "กรุณายืนยันอีเมลก่อนใช้ AI Coach" }, 403), "email_unconfirmed");
  }

  try {
    // อ่านเฉพาะ prompt/context/action/lang: field "model" หรือ flag ความซับซ้อนจาก client ถูกมองข้ามเสมอ
    const parsed = await readJsonBounded(req, 128_000);
    if (!parsed.ok) return done(json({ error: parsed.reason === "too_large" ? "request too large" : "invalid request" }, parsed.reason === "too_large" ? 413 : 400), parsed.reason);
    if (!parsed.value || typeof parsed.value !== "object" || Array.isArray(parsed.value)) return done(json({ error: "invalid request" }, 400), "invalid_request");
    const { prompt, context, action, lang } = parsed.value as { prompt?: unknown; context?: unknown; action?: unknown; lang?: unknown };
    if (context !== undefined && JSON.stringify(context).length > 60_000) return done(json({ error: "context too large" }, 413), "context_too_large");
    // ภาษาคำตอบตาม UI ของผู้เล่น: ค่าอื่นทั้งหมดถือเป็นไทย (prompt ต่างกัน = cache key ต่างกันเอง)
    const system = coachSystemPrompt(lang === "en" ? "en" : "th");
    if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 2000) {
      return done(json({ error: "invalid prompt" }, 400), "invalid_prompt");
    }
    // trim: secrets pasted with stray spaces/newlines are a common cause of 400/403
    const key = Deno.env.get("GEMINI_API_KEY")?.trim();
    const primaryRaw = Deno.env.get("GEMINI_MODEL");
    if (!key) return done(json({ error: "AI not configured" }, 500), "not_configured");
    // GEMINI_MODEL = โมเดลหลัก (Flash สำหรับงานซับซ้อน); GEMINI_FALLBACK_MODEL = Lite (ค่าเริ่มต้นของงานทั่วไป + สำรองของ Flash)
    const flashModel = primaryRaw ? cleanModel(primaryRaw) : null;
    const liteModel = cleanModel(Deno.env.get("GEMINI_FALLBACK_MODEL") ?? "gemini-3.5-flash-lite");
    if (!flashModel) console.warn("ai-coach GEMINI_MODEL not set: complex actions will use lite");

    // Per-user daily quota (service role; the RPC is not callable by clients) — ยังหักก่อนเสมอ แม้เป็น cache hit
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    t = performance.now();
    // The same atomic RPC consumes quota and returns the remaining count; no second DB read is needed.
    const { data: quota, error: quotaErr } = await admin.rpc("consume_ai_quota", {
      p_user: user.id,
      p_limit: DAILY_LIMIT,
    });
    log.quotaMs = ms(t);
    if (quotaErr) {
      console.error("ai-coach quota error", quotaErr.message);
      return done(json({ error: "ระบบขัดข้องชั่วคราว ลองใหม่อีกครั้ง", code: "quota_check_failed" }, 500), "quota_check_failed");
    }
    quotaInfo = {
      remaining: typeof quota?.remaining === "number" ? quota.remaining : null,
      limit: DAILY_LIMIT,
      unlimited: quota?.unlimited === true,
      resetsAt: typeof quota?.resets_at === "string" ? quota.resets_at : null,
    };
    if (quota?.allowed !== true) {
      return done(
        json({ error: `ใช้ AI Coach ครบ ${DAILY_LIMIT} ครั้งต่อวันแล้ว ลองใหม่พรุ่งนี้`, code: "user_quota" }, 429),
        "user_quota",
      );
    }

    // โหลด Patch Notes ล่าสุดเฉพาะคำถามที่เกี่ยวข้อง ไม่เพิ่ม DB read ให้คำถาม Coach ทั่วไป
    let patchNotesContext: Record<string, unknown> | null = null;
    if (isPatchNotesQuestion(prompt) && !isPatchHistoryQuestion(prompt)) {
      t = performance.now();
      if (patchNotesCache && Date.now() - patchNotesCache.at < PATCH_NOTES_CACHE_TTL_MS) {
        patchNotesContext = patchNotesCache.context;
        log.patchNotesCache = "hit";
      } else {
        try {
          const { patches, changes, heroes } = await loadPatchData("250");
          patchNotesContext = buildLatestPatchNotesContext(patches, changes, heroes);
          patchNotesCache = { at: Date.now(), context: patchNotesContext };
          log.patchNotesCache = "miss";
        } catch (error) {
          patchNotesContext = unavailablePatchNotesContext();
          log.patchNotesCache = "error";
          console.warn("ai-coach patch notes context unavailable", error instanceof Error ? error.message : "unknown");
        }
      }
      log.patchNotes = patchNotesContext.status ?? "loaded";
      log.patchNotesMs = ms(t);
    }

    // Fetch extra knowledge only for relevant questions; no additional reads for ordinary chat.
    let extraKnowledge: Record<string, unknown> | null = null;
    const wantsHistory = isPatchHistoryQuestion(prompt);
    const wantsGuides = isGuideQuestion(prompt);
    const wantsItems = isItemKnowledgeQuestion(prompt);
    const knowledgeKey = [wantsHistory ? `history:${prompt.match(/\d{1,2}\.\d{1,2}/)?.[0] ?? "recent"}` : "", wantsGuides ? "guides" : "", wantsItems ? `items:${prompt.toLocaleLowerCase().trim()}` : ""].filter(Boolean).join("|");
    if (wantsHistory || wantsGuides || wantsItems) {
      if (extraKnowledgeCache && extraKnowledgeCache.key === knowledgeKey && Date.now() - extraKnowledgeCache.at < PATCH_NOTES_CACHE_TTL_MS) {
        extraKnowledge = extraKnowledgeCache.context;
        log.extraKnowledgeCache = "hit";
      } else try {
        const jobs: PromiseLike<any>[] = [];
        if (wantsHistory) jobs.push(loadPatchData("1000"));
        if (wantsGuides) jobs.push(proxyRead<{title?:string|null;excerpt?:string|null;content?:string|null;published_at?:string|null;patches?:{code:string}|{code:string}[]|null}>("guides", {
          select: "title,excerpt,content,published_at,patches(code)", status: "eq.published",
          order: "published_at.desc", limit: "3",
        }));
        if (wantsItems) jobs.push(loadItemCatalog());
        const results = await Promise.all(jobs);
        let cursor = 0;
        const sections: Record<string, unknown>[] = [];
        if (wantsHistory) {
          const { patches, changes, heroes } = results[cursor++] as PatchData;
          sections.push(buildPatchHistoryContext(patches, changes, heroes, prompt));
        }
        if (wantsGuides) {
          const guides = results[cursor++] as Array<{title?:string|null;excerpt?:string|null;content?:string|null;published_at?:string|null;patches?:{code:string}|{code:string}[]|null}>;
          sections.push(buildGuideKnowledgeContext(guides));
        }
        if (wantsItems) {
          const items = results[cursor++];
          sections.push(buildItemKnowledgeContext(items, prompt));
        }
        extraKnowledge = { sections };
        extraKnowledgeCache = { at: Date.now(), key: knowledgeKey, context: extraKnowledge };
        log.extraKnowledgeCache = "miss";
      } catch (error) {
        extraKnowledge = { status: "unavailable", message: "ข้อมูลเสริมจาก RoV LAB โหลดไม่สำเร็จ ห้ามเดาแทน" };
        console.warn("ai-coach extra knowledge unavailable", error instanceof Error ? error.message : "unknown");
      }
    }

    // Approved feedback is a low-cost retrieval memory: one bounded read per 15-minute isolate cache.
    // Only fixed, disliked reports with an admin note are eligible; no raw user feedback is sent to Gemini.
    t = performance.now();
    const feedbackLoaded = await loadApprovedFeedback(admin, prompt);
    const feedbackContext = feedbackLoaded.context;
    log.approvedFeedback = feedbackLoaded.source;
    log.approvedFeedbackStatus = feedbackContext?.status ?? "unavailable";
    log.approvedFeedbackMs = ms(t);

    // ให้ข้อมูล Patch Notes มาก่อนบริบทหน้า และจำกัด context รวมไม่ให้เกินเพดานเดิม
    const patchContextText = patchNotesContext
      ? `Patch Notes ล่าสุดจากฐานข้อมูล RoV LAB:\n${JSON.stringify(patchNotesContext)}`
      : "";
    const feedbackContextText = feedbackContext?.status === "available"
      ? `คำแก้ไข Coach AI ที่ Admin ตรวจสอบและอนุมัติแล้ว:\n${JSON.stringify(feedbackContext)}`
      : "";
    const extraKnowledgeTextRaw = extraKnowledge ? `ข้อมูลเสริมจาก RoV LAB:\n${JSON.stringify(extraKnowledge)}` : "";
    const extraBudget = Math.max(0, 5_600 - patchContextText.length - feedbackContextText.length);
    const extraKnowledgeText = extraKnowledgeTextRaw.length > extraBudget
      ? `${extraKnowledgeTextRaw.slice(0, extraBudget)}\n[ข้อมูลเสริมถูกตัดตามเพดาน context; อย่าสรุปส่วนที่ขาด]`
      : extraKnowledgeTextRaw;
    const groundedContextText = [patchContextText, feedbackContextText, extraKnowledgeText].filter(Boolean).join("\n\n");
    let pageContextText = context ? JSON.stringify(context) : "";
    const pageBudget = Math.max(0, CONTEXT_LIMIT - groundedContextText.length - (groundedContextText ? 160 : 0));
    if (pageContextText.length > pageBudget) {
      console.warn("ai-coach page context truncated for patch notes", pageContextText.length, pageBudget);
      pageContextText = pageContextText.slice(0, pageBudget) + "\n[หมายเหตุ: บริบทหน้าปัจจุบันถูกตัดเพื่อเก็บข้อมูล RoV LAB]";
    }
    const ctxText = [
      groundedContextText,
      pageContextText ? `บริบทจากหน้าปัจจุบัน:\n${pageContextText}` : "",
    ].filter(Boolean).join("\n\n");
    const text = ctxText ? `${prompt}\n\nข้อมูล:\n${ctxText}` : prompt;

    // Client action/context may be forged: safeRouteRequest keeps Flash and the special Draft model disabled until the Edge Function verifies the context server-side.
    let route = safeRouteRequest(action, context);
    if (route.tier === "flash" && !flashModel) route = { tier: "lite", reason: "flash_not_configured" };
    const liveModel = cleanModel(Deno.env.get("GEMINI_LIVE_COACH_MODEL") ?? Deno.env.get("GEMINI_LIVE_DRAFT_MODEL") ?? "gemini-3.8-live");
    // Live-first by default; explicitly set GEMINI_LIVE_COACH_ENABLED=false to disable during an incident.
    const useLiveCoach = Deno.env.get("GEMINI_LIVE_COACH_ENABLED")?.trim().toLowerCase() !== "false";
    const isDraftAction = route.tier === "flash" && actionKey(action) === "draft-eval";
    Object.assign(log, { action: actionKey(action), tier: route.tier, route: route.reason, liveCoach: useLiveCoach });

    // เรียก Gemini ตามแผนที่จำกัดจำนวนครั้ง: Flash 1 ครั้ง (ไม่ retry/ไม่หน่วงเวลา) → Lite (retry 1 ครั้งเมื่อ 5xx)
    // 429 ไปโมเดลถัดไปทันที; 400/403 หยุด (key/request มีปัญหา)
    async function run(userText: string): Promise<GeminiResult> {
      const plan = attemptPlan(route.tier, flashModel, liteModel);
      let status = 0;
      for (const [i, step] of plan.entries()) {
        const isLast = i === plan.length - 1;
        if (step.tier === "flash" && !isLast && Date.now() < flashBlockedUntil) {
          log.fallback = "flash_cooldown";
          continue;
        }
        const payload = JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: userText }] }],
          generationConfig: { temperature: TEMPERATURE, maxOutputTokens: MAX_OUTPUT_TOKENS, ...thinkingFor(step.tier) },
        });
        for (let attempt = 0; attempt <= step.retries; attempt++) {
          const g0 = performance.now();
          const res = await callGemini(step.model, key!, payload);
          status = res.status;
          const entry: Record<string, unknown> = { model: step.model, attempt: attempt + 1, status, ms: ms(g0) };
          log.calls.push(entry);
          if (res.ok) {
            const data = await res.json();
            entry.usage = data.usageMetadata; // โทเคน + thoughtsTokenCount (ตัวเลขล้วน)
            const out = (data.candidates?.[0]?.content?.parts ?? [])
              .map((p: { text?: string }) => p.text ?? "")
              .join("");
            if (!out) {
              const reason = data.candidates?.[0]?.finishReason ?? data.promptFeedback?.blockReason ?? "unknown";
              console.error("Gemini empty output", reason);
              return { ok: false, status: 502, code: "empty_output", error: `AI ไม่ตอบ (${reason})` };
            }
            // ถ้ายังถูกตัดอยู่ จะเห็นใน log ของ function (จะได้รู้ว่าต้องปรับเพดาน/prompt ต่อ)
            const finish = data.candidates?.[0]?.finishReason;
            if (finish && finish !== "STOP") console.warn("ai-coach finishReason", finish, step.model, data.usageMetadata);
            if (step.tier !== route.tier) log.fallback = log.fallback ?? `${route.tier}_unavailable`;
            return { ok: true, out, used: step.model, usedTier: step.tier };
          }
          const raw = await res.text();
          console.error("Gemini error", status, step.model, raw.slice(0, 500));
          if (RETRYABLE.has(status) && attempt < step.retries) {
            await sleep(800);
            continue;
          }
          break;
        }
        if (step.tier === "flash" && status === 429) flashBlockedUntil = Date.now() + FLASH_COOLDOWN_MS;
        if (stopsAll(status)) break;
        if (!isLast) log.fallback = `${step.tier}_status_${status}`;
      }
      const code = providerErrorCode(status);
      if (status === 429) return { ok: false, status: 429, code, error: "โควต้า AI เต็ม ลองใหม่ภายหลัง" };
      if (RETRYABLE.has(status)) {
        return { ok: false, status: 503, code, error: "Gemini กำลังมีคนใช้เยอะ ลองใหม่อีกครั้งในสักครู่" };
      }
      // รายละเอียด (โมเดล/ข้อความจาก Google) อยู่ใน log เท่านั้น ไม่ส่งให้ client
      return { ok: false, status: 502, code, error: `AI ขัดข้องชั่วคราว (${status})` };
    }

    // pipeline ทั้งชุด (เรียก + ตรวจชื่อ + retry) อยู่ใน compute เดียว → ผ่านแคช/รวมคำขอซ้ำที่เกิดพร้อมกันได้
    async function compute(): Promise<Answer> {
      // โหลดรายชื่อฮีโร่/ไอเทม (แคช 10 นาที) ขนานกับการเรียก Gemini แทนรอต่อท้าย
      const validateNames = shouldValidateGroundedNames(action);
      const hasBuild = validateNames && Array.isArray(context?.build?.items);
      // Freeform questions can use general RoV knowledge; skip strict page-only name validation
      // and its supporting catalog reads. Structured Quick Chats remain fully grounded.
      const namesP = validateNames
        ? Promise.all([loadHeroNames(), hasBuild ? loadItemNames() : Promise.resolve<string[]>([])])
        : Promise.resolve([[], []] as [string[], string[]]);
      let r: GeminiResult;
      if (useLiveCoach && Date.now() < liveBlockedUntil) {
        log.liveFallback = "provider_cooldown";
        r = await run(text);
      } else if (useLiveCoach) {
        const release = acquireLiveAdmission(text);
        if (!release) {
          log.liveFallback = "local_admission_limit";
          log.liveAdmission = liveAdmissionSnapshot();
          r = await run(text);
        } else {
          try {
            const live = isDraftAction
              ? await runGeminiLiveDraft({
                  apiKey: key!,
                  model: liveModel,
                  prompt: text,
                  context: context && typeof context === "object" ? context : {},
                })
              : await runGeminiLiveCoach({
                  apiKey: key!,
                  model: liveModel,
                  prompt: text,
                  systemPrompt: system,
                  lang: lang === "en" ? "en" : "th",
                });
            log.calls.push({
              model: liveModel,
              protocol: "live_websocket",
              status: live.ok ? 101 : live.status,
              ms: live.elapsedMs,
              usage: live.ok ? live.usage : undefined,
              functionCallCount: live.functionCallCount,
              errorCode: live.ok ? undefined : live.code,
              ...(isDraftAction && "missingCallRetryUsed" in live ? {
                missingCallRetryUsed: live.missingCallRetryUsed,
                qualityRetryUsed: live.qualityRetryUsed,
              } : {}),
            });
            if (live.ok) {
              r = { ok: true, out: live.text, used: liveModel, usedTier: "live" };
            } else {
              log.liveFallback = live.code;
              liveBlockedUntil = Date.now() + (live.status === 429 ? LIVE_QUOTA_COOLDOWN_MS : LIVE_ERROR_COOLDOWN_MS);
              r = await run(text);
            }
          } finally {
            release();
          }
        }
      } else {
        r = await run(text);
      }
      if (!r.ok) return fail(r.status, r.code, r.error);
      let out = r.out;
      let usedTier = r.usedTier;
      t = performance.now();
      const [names, itemNames] = await namesP;
      log.namesWaitMs = ms(t);
      const v0 = performance.now();

      // Strict name validation remains enabled for structured Quick Chats only.
      if (validateNames) {
        let unknown = findUnknownHeroes(out, names, text);
        if (unknown.length > 0) {
          console.warn("ai-coach mentioned heroes not in context", unknown);
          log.validation = "hero_retry";
          r = await run(
            `${text}\n\nหมายเหตุ: คำตอบก่อนหน้าพูดถึงฮีโร่ที่ไม่อยู่ในข้อมูล (${unknown.join(", ")}) ` +
              `ห้ามพูดถึงฮีโร่เหล่านี้ ให้ใช้เฉพาะฮีโร่ที่อยู่ในข้อมูลที่ให้`,
          );
          if (!r.ok) return fail(r.status, r.code, r.error);
          out = r.out;
          usedTier = r.usedTier;
          unknown = findUnknownHeroes(out, names, text);
          if (unknown.length > 0) {
            console.warn("ai-coach still mentioned unknown heroes", unknown);
            log.validation = "hero_failed";
            return fail(502, "validation_failed", "AI ตอบอ้างถึงฮีโร่ที่ไม่อยู่ในข้อมูล ลองถามใหม่อีกครั้ง");
          }
        }
      }

      // บิลด์แนะนำ: ถ้าคำตอบอ้างไอเทมที่ไม่อยู่ใน build ที่ส่งไป ลองใหม่ 1 ครั้ง ถ้ายังมั่วอีกให้ปฏิเสธ (เหมือนการตรวจชื่อฮีโร่)
      if (hasBuild) {
        let badItems = findUnknownItems(out, itemNames, text);
        if (badItems.length > 0) {
          console.warn("ai-coach mentioned items not in context", badItems);
          log.validation = "item_retry";
          r = await run(
            `${text}\n\nหมายเหตุ: คำตอบก่อนหน้าพูดถึงไอเทมที่ไม่อยู่ใน build (${badItems.join(", ")}) ` +
              `ห้ามระบุชื่อไอเทมเหล่านี้ ให้ใช้เฉพาะไอเทมใน build.items หรือเสนอเป็นประเภทไอเทมแทน`,
          );
          if (!r.ok) return fail(r.status, r.code, r.error);
          out = r.out;
          usedTier = r.usedTier;
          badItems = findUnknownItems(out, itemNames, text);
          if (badItems.length > 0) {
            console.warn("ai-coach still mentioned unknown items", badItems);
            log.validation = "item_failed";
            return fail(502, "validation_failed", "AI ตอบอ้างถึงไอเทมที่ไม่อยู่ในบิลด์ ลองถามใหม่อีกครั้ง");
          }
        }
      }
      log.validationMs = ms(v0);
      // ไม่แคชคำตอบที่มาจากโมเดลสำรอง (กันคำตอบจาก Lite ค้างแทน Flash)
      return { ok: true, out, cacheable: usedTier === route.tier || usedTier === "live" };
    }

    // key รวม: schema + system prompt (เปลี่ยน prompt = key เปลี่ยนเอง) + tier + prompt + context ทั้งหมด (ข้อมูลฮีโร่/สกิล/บิลด์/แพตช์อยู่ใน context)
    const k = await cacheKey([CACHE_SCHEMA, system, route.tier, useLiveCoach ? liveModel : "legacy", text]);
    const { result, source } = await answers.getOrCompute(k, compute);
    log.cache = source; // hit = ไม่เรียก Gemini; joined = รวมกับคำขอเหมือนกันที่กำลังเรียกอยู่

    if (!result.ok) return done(json({ error: result.error, code: result.code }, result.status), result.code);
    return done(json({ text: result.out }), "ok");
  } catch (e) {
    console.error("ai-coach exception", e);
    return done(json({ error: "bad request" }, 400), "exception");
  }
}, ["POST"]));
