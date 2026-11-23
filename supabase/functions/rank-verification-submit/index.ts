import { withCors } from "../_shared/cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { r2Fetch } from "../_shared/r2.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

const MAX_BYTES = 1_500_000;
const PROMPT_VERSION = "rank-uid-shadow-v3";
type Rank = string;

function sniffImage(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => bytes[i] === v)) return { mime: "image/png", ext: "png" };
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null;
}

function decodeImage(value: string): Uint8Array | null {
  const b64 = value.replace(/^data:image\/(?:jpeg|png|webp);base64,/i, "").replace(/\s/g, "");
  if (!b64 || b64.length > Math.ceil(MAX_BYTES * 4 / 3) + 8) return null;
  try {
    const raw = atob(b64);
    if (!raw.length || raw.length > MAX_BYTES) return null;
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

type Analysis = {
  uid_readable: boolean;
  detected_uid: string;
  rank_readable: boolean;
  detected_rank: string;
  image_quality: "clear" | "blurry" | "cropped" | "unknown";
};

async function analyzeEvidence(bytes: Uint8Array, mime: string, openid: string, requestedRank: Rank, rankCatalog: { rank_code: string; name: string; aliases: string[] | null }[], apiKey: string, model: string) {
  const started = Date.now();
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const b64 = btoa(binary);
  const rankCodes = rankCatalog.map((item) => item.rank_code);
  const rankGuide = rankCatalog.map((item) => ({ code: item.rank_code, title: item.name, aliases: item.aliases ?? [] }));
  const prompt =
    "You are an OCR assistant for a RoV LAB rank-verification queue. This is an image submitted as a screenshot of an Arena of Valor (RoV) in-game profile. " +
    "Read the UID printed near the bottom of the screenshot exactly as visible, preserving every leading zero and character. Do not convert it to a number. " +
    "Read the actual rank title shown in the profile, not a medal icon, season badge, or decorative label. " +
    "Map a clearly readable rank title to exactly one matching code in this catalog: " + JSON.stringify(rankGuide) + ". Use aliases only to recognize the title; return its code. Otherwise use unknown. " +
    "Do not infer missing characters, do not repair uncertain OCR, and do not claim that the screenshot is authentic or unedited. " +
    "If UID or rank is obscured, cropped, too small, or uncertain, mark its readable flag false. " +
    "Return only the required JSON fields. Do not infer missing data from context.";
  const schema = {
    type: "OBJECT",
    properties: {
      uid_readable: { type: "BOOLEAN" },
      detected_uid: { type: "STRING" },
      rank_readable: { type: "BOOLEAN" },
      detected_rank: { type: "STRING", enum: [...rankCodes, "unknown"] },
      image_quality: { type: "STRING", enum: ["clear", "blurry", "cropped", "unknown"] },
    },
    required: ["uid_readable", "detected_uid", "rank_readable", "detected_rank", "image_quality"],
  };
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const requestBody = JSON.stringify({
    contents: [{ role: "user", parts: [{ text: prompt }, { inlineData: { mimeType: mime, data: b64 } }] }],
    generationConfig: { temperature: 0, maxOutputTokens: 512, responseMimeType: "application/json", responseSchema: schema },
  });
  const requestInit: RequestInit = {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: requestBody,
  };

  // Retry transient Gemini capacity/rate-limit/server failures once only.
  // Do not retry authentication, permission, validation, or other client errors.
  let response = await fetch(endpoint, requestInit);
  if ([429, 500, 502, 503, 504].includes(response.status)) {
    const retryAfter = Number(response.headers.get("retry-after") ?? 0);
    const delayMs = Math.min(1500, Math.max(350, retryAfter * 1000 || 0) + Math.floor(Math.random() * 250));
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    response = await fetch(endpoint, requestInit);
  }
  if (!response.ok) {
    const code = await response.json().then((v) => v?.error?.status, () => undefined);
    console.error("rank-verification gemini failed", response.status, typeof code === "string" ? code.slice(0, 40) : "");
    return { analysis: null, ms: Date.now() - started, status: response.status };
  }

  const data = await response.json();
  const candidate = data.candidates?.[0];
  const text = (candidate?.content?.parts ?? []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? "").join("");
  try {
    const raw = JSON.parse(text);
    const detectedUid = typeof raw.detected_uid === "string" ? raw.detected_uid.trim().slice(0, 128) : "";
    const uidReadable = raw.uid_readable === true && detectedUid.length > 0;
    const detectedRank = typeof raw.detected_rank === "string" && rankCodes.includes(raw.detected_rank) ? raw.detected_rank : "unknown";
    const rankReadable = raw.rank_readable === true && detectedRank !== "unknown";
    const uidMatch = uidReadable && detectedUid === openid; // string comparison: preserve leading zeroes
    const rankMatch = rankReadable && detectedRank === requestedRank;
    const recommendation = uidReadable && !uidMatch || rankReadable && !rankMatch
      ? "mismatch"
      : uidMatch && rankMatch
        ? "likely_match"
        : "manual_review";
    const imageQuality = ["clear", "blurry", "cropped"].includes(raw.image_quality) ? raw.image_quality : "unknown";
    // Deterministic evidence-consistency score, NOT a calibrated probability or authenticity check.
    // Exact UID and rank matches are weighted; image quality only affects review prioritization.
    const confidenceScore = (uidMatch ? 50 : 0) + (rankMatch ? 35 : 0) +
      (imageQuality === "clear" ? 15 : imageQuality === "blurry" ? 5 : 0);
    const analysis = {
      uid_readable: uidReadable,
      detected_uid: detectedUid,
      rank_readable: rankReadable,
      detected_rank: detectedRank,
      image_quality: imageQuality,
      uid_match: uidMatch,
      rank_match: rankMatch,
      confidence_score: confidenceScore,
      confidence_type: "evidence_consistency_v1",
      recommendation,
    };
    return { analysis, ms: Date.now() - started, status: 200 };
  } catch {
    console.error("rank-verification gemini invalid-json", Date.now() - started);
    return { analysis: null, ms: Date.now() - started, status: 502 };
  }
}

Deno.serve(withCors(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);

  const declaredLength = Number(req.headers.get("content-length") ?? 0);
  if (declaredLength > 2_100_000) return json({ error: "TOO_LARGE", message: "รูปมีขนาดใหญ่เกินไป" }, 413);

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = /^Bearer\s+(\S+)$/i.exec(authHeader)?.[1];
  if (!token) return json({ error: "UNAUTHENTICATED", message: "กรุณาเข้าสู่ระบบก่อน" }, 401);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const apiKey = Deno.env.get("GEMINI_API_KEY")?.trim() ?? "";
  const model = (Deno.env.get("GEMINI_RANK_MODEL") ?? "gemini-3.1-flash-lite").trim().replace(/^models\//, "");
  const accountId = Deno.env.get("R2_ACCOUNT_ID") ?? "";
  const accessKeyId = Deno.env.get("R2_ACCESS_KEY_ID") ?? "";
  const secretAccessKey = Deno.env.get("R2_SECRET_ACCESS_KEY") ?? "";
  const bucket = Deno.env.get("R2_RANK_EVIDENCE_BUCKET") ?? "";

  if (!url || !anon || !service || !apiKey || !model || !accountId || !accessKeyId || !secretAccessKey || !bucket) {
    return json({ error: "NOT_CONFIGURED", message: "ระบบยืนยันแรงค์ยังไม่พร้อมใช้งาน" }, 503);
  }

  const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  const user = authData?.user;
  if (authError || !user) return json({ error: "UNAUTHENTICATED", message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" }, 401);

  let body: { openid?: unknown; rank?: unknown; image?: unknown };
  try {
    const reader = req.body?.getReader();
    if (!reader) return json({ error: "BAD_REQUEST", message: "ข้อมูลคำขอไม่ถูกต้อง" }, 400);
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.length;
      if (total > 2_100_000) {
        await reader.cancel();
        return json({ error: "TOO_LARGE", message: "รูปมีขนาดใหญ่เกินไป" }, 413);
      }
      chunks.push(part.value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return json({ error: "BAD_REQUEST", message: "ข้อมูลคำขอไม่ถูกต้อง" }, 400);
  }

  const openid = typeof body.openid === "string" ? body.openid.trim() : "";
  const rank = body.rank;
  if (!openid || openid.length > 128) return json({ error: "BAD_OPENID", message: "กรุณากรอก OpenID (ไม่เกิน 128 ตัวอักษร)" }, 400);
  if (typeof rank !== "string" || !/^[a-z][a-z0-9_]{1,63}$/.test(rank)) return json({ error: "BAD_RANK", message: "แรงค์ที่เลือกไม่ถูกต้อง" }, 400);
  const { data: rankCatalog, error: rankCatalogError } = await userClient
    .from("rank_assets")
    .select("rank_code,name,aliases,sort_order")
    .eq("is_active", true)
    .order("sort_order");
  const requestedRankAsset = rankCatalog?.find((item: { rank_code: string }) => item.rank_code === rank);
  if (rankCatalogError || !requestedRankAsset) {
    return json({ error: "BAD_RANK", message: "แรงค์นี้ไม่ได้เปิดให้ยืนยันแล้ว" }, 400);
  }
  // Only high ranks (our configured sort_order >= 10) require evidence and admin review.
  if (Number(requestedRankAsset.sort_order) < 10) {
    return json({ error: "RANK_VERIFICATION_NOT_REQUIRED", message: "แรงค์นี้ไม่จำเป็นต้องส่งยืนยัน เปิดยืนยันเฉพาะแรงค์ลำดับ 10 ขึ้นไป" }, 400);
  }
  if (typeof body.image !== "string") return json({ error: "BAD_IMAGE", message: "กรุณาแนบภาพโปรไฟล์ในเกม" }, 400);

  const bytes = decodeImage(body.image);
  if (!bytes) return json({ error: "BAD_IMAGE", message: "รูปต้องเป็น JPEG, PNG หรือ WebP ขนาดไม่เกิน 1.5 MB" }, 415);
  const image = sniffImage(bytes);
  if (!image) return json({ error: "BAD_IMAGE", message: "รองรับเฉพาะ JPEG, PNG หรือ WebP" }, 415);

  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: pending, error: pendingError } = await admin
    .from("rank_verification_requests")
    .select("id")
    .eq("user_id", user.id)
    .eq("status", "pending")
    .limit(1);
  if (pendingError) {
    console.error("rank-verification pending check failed", pendingError.code);
    return json({ error: "DATABASE_UNAVAILABLE", message: "ตรวจสอบคำขอเดิมไม่สำเร็จ" }, 503);
  }
  if (pending?.length) return json({ error: "PENDING_EXISTS", message: "คุณมีคำขอที่รอการตรวจสอบอยู่แล้ว" }, 409);

  const { data: quota, error: quotaError } = await admin.rpc("consume_rank_verification_quota", {
    p_user: user.id,
    p_user_limit: Number(Deno.env.get("RANK_VERIFY_USER_DAILY_LIMIT") ?? 2),
    p_global_limit: Number(Deno.env.get("RANK_VERIFY_GLOBAL_DAILY_LIMIT") ?? 100),
    p_cooldown_seconds: Number(Deno.env.get("RANK_VERIFY_COOLDOWN_SECONDS") ?? 30),
  });
  if (quotaError || !quota) {
    console.error("rank-verification quota failed", quotaError?.code);
    return json({ error: "QUOTA_UNAVAILABLE", message: "ตรวจสอบโควต้าไม่สำเร็จ" }, 503);
  }
  if (quota.status === "cooldown") return json({ error: "COOLDOWN", message: "ส่งคำขอถี่เกินไป กรุณารอสักครู่" }, 429);
  if (quota.status === "user_limit") return json({ error: "USER_LIMIT", message: "คุณส่งคำขอครบโควต้าวันนี้แล้ว" }, 429);
  if (quota.status === "global_limit") return json({ error: "GLOBAL_LIMIT", message: "โควต้าตรวจสอบของระบบวันนี้เต็มแล้ว ลองใหม่ภายหลัง" }, 429);
  if (quota.status !== "ok") return json({ error: "QUOTA_UNAVAILABLE", message: "ตรวจสอบโควต้าไม่สำเร็จ" }, 503);

  const evidenceKey = `rank-verification/${user.id}/${crypto.randomUUID()}.${image.ext}`;
  const r2 = { accountId, accessKeyId, secretAccessKey, bucket };
  try {
    const upload = await r2Fetch(r2, "PUT", evidenceKey, {
      body: bytes,
      headers: { "content-type": image.mime, "cache-control": "private, no-store", "if-none-match": "*" },
    });
    if (!upload.ok) {
      const errorText = await upload.text().catch(() => "");
      const errorCode = new RegExp("<Code>([^<]{1,100})</Code>", "i").exec(errorText)?.[1] ?? "unknown";
      const errorMessage = new RegExp("<Message>([^<]{1,240})</Message>", "i").exec(errorText)?.[1] ?? "";
      await admin.rpc("refund_rank_verification_quota", { p_user: user.id });
      console.error("rank-verification evidence upload failed", upload.status, errorCode, errorMessage);
      return json({ error: "EVIDENCE_UPLOAD_FAILED", message: "อัปโหลดหลักฐานไม่สำเร็จ" }, 502);
    }
  } catch (error) {
    await admin.rpc("refund_rank_verification_quota", { p_user: user.id });
    console.error("rank-verification evidence upload exception", error instanceof Error ? error.name : "unknown");
    return json({ error: "EVIDENCE_UPLOAD_FAILED", message: "อัปโหลดหลักฐานไม่สำเร็จ" }, 502);
  }

  const ai = await analyzeEvidence(bytes, image.mime, openid, rank as Rank, rankCatalog, apiKey, model);

  const { data: inserted, error: insertError } = await admin
    .from("rank_verification_requests")
    .insert({
      user_id: user.id,
      openid,
      requested_rank: rank,
      evidence_key: evidenceKey,
      status: "pending",
      ai_result: ai.analysis,
      ai_model: ai.analysis ? model : null,
      ai_prompt_version: PROMPT_VERSION,
    })
    .select("id")
    .single();

  if (insertError || !inserted?.id) {
    await r2Fetch(r2, "DELETE", evidenceKey).catch(() => null);
    await admin.rpc("refund_rank_verification_quota", { p_user: user.id });
    if (insertError?.code === "23505") return json({ error: "PENDING_EXISTS", message: "คุณมีคำขอที่รอการตรวจสอบอยู่แล้ว" }, 409);
    console.error("rank-verification request insert failed", insertError?.code);
    return json({ error: "SUBMIT_FAILED", message: "บันทึกคำขอไม่สำเร็จ กรุณาลองใหม่" }, 503);
  }

  return json({
    id: inserted.id,
    status: "pending",
    analysis: ai.analysis ? {
      recommendation: ai.analysis.recommendation,
      uidReadable: ai.analysis.uid_readable,
      rankReadable: ai.analysis.rank_readable,
    } : { recommendation: "manual_review", uidReadable: false, rankReadable: false },
  }, 201);
}, ["POST"]));
