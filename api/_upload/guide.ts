// Upload logic for /api/guide-upload (Community Guide cover images on R2). Pure + dependency-injected so tests run without R2 or
// Supabase (tests/uploads/guide.test.ts). api/guide-upload.ts only wires env, Supabase Auth and R2.
//
// Security model: a signed-in member (Supabase Auth with the caller's JWT), the image type sniffed from its bytes, the object key
// built here (never taken from the client), and a daily quota (rpc consume_guide_upload_quota, migration 20261202120000) checked
// with the caller's own JWT right before the R2 write, so one account (or a batch of free accounts) cannot fill the R2 Free tier.

export const MAX_GUIDE_COVER_BYTES = 2 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AuthResult = { id: string } | "anon" | "error";
// Mirrors the RPC's answers; "error" = the RPC could not be reached or answered something else.
export type QuotaResult = "ok" | "user_limit" | "global_limit" | "suspended" | "unauthenticated" | "error";

export type GuideUploadDeps = {
  publicBase: string; // https://assets.rovlab.app
  authUser(token: string): Promise<AuthResult>;
  consumeQuota(token: string): Promise<QuotaResult>;
  put(key: string, body: Uint8Array, contentType: string): Promise<boolean>;
  uuid(): string;
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export function imageType(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => bytes[i] === v)) return { mime: "image/png", ext: "png" };
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null;
}

const QUOTA_REPLY: Record<Exclude<QuotaResult, "ok">, [number, string, string]> = {
  user_limit: [429, "USER_LIMIT", "อัปโหลดรูปปกครบจำนวนของวันนี้แล้ว ลองใหม่พรุ่งนี้"],
  global_limit: [429, "GLOBAL_LIMIT", "ระบบรับรูปปกครบจำนวนของวันนี้แล้ว ลองใหม่พรุ่งนี้"],
  suspended: [403, "ACCOUNT_SUSPENDED", "บัญชีของคุณถูกระงับ ไม่สามารถอัปโหลดรูปได้"],
  unauthenticated: [401, "UNAUTHENTICATED", "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่"],
  error: [503, "QUOTA_UNAVAILABLE", "ตรวจสอบโควต้าไม่สำเร็จ กรุณาลองใหม่"],
};

async function readRequestBytesBounded(request: Request, maxBytes: number): Promise<Uint8Array | null> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) { await reader.cancel(); return null; }
      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

export async function handleGuideUpload(request: Request, d: GuideUploadDeps): Promise<Response> {
  if (request.method !== "POST") return json(405, { error: "METHOD_NOT_ALLOWED", message: "Method not allowed" });

  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return json(401, { error: "UNAUTHENTICATED", message: "กรุณาเข้าสู่ระบบใหม่" });

  const who = await d.authUser(token).catch((): AuthResult => "error");
  if (who === "error") return json(503, { error: "AUTH_UNAVAILABLE", message: "ตรวจสอบบัญชีไม่สำเร็จ กรุณาลองใหม่" });
  if (who === "anon" || !UUID.test(who.id)) return json(401, { error: "UNAUTHENTICATED", message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" });

  const bytes = await readRequestBytesBounded(request, MAX_GUIDE_COVER_BYTES);
  if (!bytes) return json(413, { error: "TOO_LARGE", message: "รูปภาพต้องมีขนาดไม่เกิน 2 MB" });
  if (!bytes.length) return json(400, { error: "EMPTY", message: "กรุณาเลือกไฟล์รูปภาพ" });

  const actual = imageType(bytes);
  const claimed = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!actual || actual.mime !== claimed) {
    return json(415, { error: "BAD_IMAGE", message: "รองรับเฉพาะไฟล์ JPEG, PNG หรือ WebP ที่ถูกต้อง" });
  }

  // Counted only for a valid image that is about to be written: a rejected file costs the member nothing.
  const quota = await d.consumeQuota(token).catch((): QuotaResult => "error");
  if (quota !== "ok") {
    const [status, error, message] = QUOTA_REPLY[quota] ?? QUOTA_REPLY.error;
    return json(status, { error, message });
  }

  const key = `guides/community/${who.id}/${d.uuid()}.${actual.ext}`;
  const uploaded = await d.put(key, bytes, actual.mime).catch(() => false);
  if (!uploaded) return json(502, { error: "UPLOAD_FAILED", message: "อัปโหลดรูปไม่สำเร็จ กรุณาลองใหม่" });
  return json(200, { url: `${d.publicBase.replace(/\/+$/, "")}/${key}` });
}
