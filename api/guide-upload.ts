// Member cover-image upload for Community Guides.
// Uses the existing R2 credentials; Supabase Auth is checked with the caller's JWT.
// No Supabase Storage, service-role key, client-supplied object key, or database write.

import { r2Fetch } from "../supabase/functions/_shared/r2";

export const config = { runtime: "edge" };

type Env = Record<string, string | undefined>;
const readEnv = (): Env => (globalThis as { process?: { env?: Env } }).process?.env ?? {};
const MAX_BYTES = 2 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

function imageType(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => bytes[i] === v)) return { mime: "image/png", ext: "png" };
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null;
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "POST") return json(405, { error: "METHOD_NOT_ALLOWED", message: "Method not allowed" });

  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return json(401, { error: "UNAUTHENTICATED", message: "กรุณาเข้าสู่ระบบใหม่" });

  const env = readEnv();
  const sbUrl = (env.VITE_SUPABASE_URL || env.SUPABASE_URL || "").replace(/\/+$/, "");
  const anon = env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || "";
  const account = env.R2_ACCOUNT_ID || "";
  const keyId = env.R2_ACCESS_KEY_ID || "";
  const secret = env.R2_SECRET_ACCESS_KEY || "";
  const bucket = env.R2_BUCKET_NAME || "";
  const publicBase = (env.R2_PUBLIC_BASE_URL || "").replace(/\/+$/, "");
  if (!sbUrl || !anon || !account || !keyId || !secret || !bucket || publicBase !== "https://assets.rovlab.app") {
    console.error("guide-upload: missing or invalid env (names only)");
    return json(503, { error: "NOT_CONFIGURED", message: "ระบบอัปโหลดยังไม่พร้อมใช้งาน" });
  }

  let authResponse: Response;
  try {
    authResponse = await fetch(`${sbUrl}/auth/v1/user`, {
      headers: { apikey: anon, Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
  } catch {
    return json(503, { error: "AUTH_UNAVAILABLE", message: "ตรวจสอบบัญชีไม่สำเร็จ กรุณาลองใหม่" });
  }
  if (authResponse.status === 401 || authResponse.status === 403) {
    return json(401, { error: "UNAUTHENTICATED", message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" });
  }
  if (!authResponse.ok) return json(503, { error: "AUTH_UNAVAILABLE", message: "ตรวจสอบบัญชีไม่สำเร็จ กรุณาลองใหม่" });

  let userId = "";
  try {
    const user = await authResponse.json() as { id?: unknown };
    userId = typeof user.id === "string" && UUID.test(user.id) ? user.id : "";
  } catch {
    // invalid auth response
  }
  if (!userId) return json(401, { error: "UNAUTHENTICATED", message: "เซสชันไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่" });

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) return json(413, { error: "TOO_LARGE", message: "รูปภาพต้องมีขนาดไม่เกิน 2 MB" });

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await request.arrayBuffer());
  } catch {
    return json(400, { error: "BAD_REQUEST", message: "อ่านไฟล์ไม่สำเร็จ" });
  }
  if (!bytes.length) return json(400, { error: "EMPTY", message: "กรุณาเลือกไฟล์รูปภาพ" });
  if (bytes.length > MAX_BYTES) return json(413, { error: "TOO_LARGE", message: "รูปภาพต้องมีขนาดไม่เกิน 2 MB" });

  const actual = imageType(bytes);
  const claimed = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!actual || actual.mime !== claimed) {
    return json(415, { error: "BAD_IMAGE", message: "รองรับเฉพาะไฟล์ JPEG, PNG หรือ WebP ที่ถูกต้อง" });
  }

  const key = `guides/community/${userId}/${crypto.randomUUID()}.${actual.ext}`;
  try {
    const uploaded = await r2Fetch(
      { accountId: account, accessKeyId: keyId, secretAccessKey: secret, bucket },
      "PUT",
      key,
      {
        body: bytes,
        headers: {
          "content-type": actual.mime,
          "cache-control": "public, max-age=31536000, immutable",
          "if-none-match": "*",
        },
      },
    );
    if (!uploaded.ok) {
      console.error("guide-upload: R2 put failed", uploaded.status);
      return json(502, { error: "UPLOAD_FAILED", message: "อัปโหลดรูปไม่สำเร็จ กรุณาลองใหม่" });
    }
  } catch {
    return json(502, { error: "UPLOAD_FAILED", message: "อัปโหลดรูปไม่สำเร็จ กรุณาลองใหม่" });
  }

  return json(200, { url: `${publicBase}/${key}` });
}
