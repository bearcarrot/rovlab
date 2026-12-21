// Member cover-image upload for Community Guides.
// Uses the existing R2 credentials; Supabase Auth and the daily quota are checked with the caller's JWT.
// No Supabase Storage, service-role key, client-supplied object key, or database write besides the quota counter.
// Logic lives in ./_upload/guide (tested); this file only wires env, Supabase and R2.

import { handleGuideUpload, type AuthResult, type QuotaResult } from "./_upload/guide";
import { r2Fetch } from "../supabase/functions/_shared/r2";

export const config = { runtime: "edge" };

type Env = Record<string, string | undefined>;
const readEnv = (): Env => (globalThis as { process?: { env?: Env } }).process?.env ?? {};
const QUOTA_STATUSES = new Set<QuotaResult>(["ok", "user_limit", "global_limit", "suspended", "unauthenticated"]);

export default async function handler(request: Request): Promise<Response> {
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
    return new Response(JSON.stringify({ error: "NOT_CONFIGURED", message: "ระบบอัปโหลดยังไม่พร้อมใช้งาน" }), {
      status: 503,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  }

  const userHeaders = (token: string) => ({ apikey: anon, Authorization: `Bearer ${token}`, Accept: "application/json" });

  return handleGuideUpload(request, {
    publicBase,
    uuid: () => crypto.randomUUID(),
    async authUser(token): Promise<AuthResult> {
      const res = await fetch(`${sbUrl}/auth/v1/user`, { headers: userHeaders(token) });
      if (res.status === 401 || res.status === 403) return "anon";
      if (!res.ok) return "error";
      const user = (await res.json().catch(() => null)) as { id?: unknown } | null;
      return typeof user?.id === "string" ? { id: user.id } : "anon";
    },
    // Runs as the caller (auth.uid() inside the RPC), so no service-role key is needed here.
    async consumeQuota(token): Promise<QuotaResult> {
      const res = await fetch(`${sbUrl}/rest/v1/rpc/consume_guide_upload_quota`, {
        method: "POST",
        headers: { ...userHeaders(token), "content-type": "application/json" },
        body: "{}",
      });
      if (!res.ok) {
        console.error("guide-upload: quota rpc failed", res.status);
        return "error";
      }
      const status = await res.json().catch(() => null);
      return QUOTA_STATUSES.has(status) ? status : "error";
    },
    async put(key, body, contentType) {
      const res = await r2Fetch({ accountId: account, accessKeyId: keyId, secretAccessKey: secret, bucket }, "PUT", key, {
        body,
        headers: {
          "content-type": contentType,
          "cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=60",
          "if-none-match": "*",
        },
      });
      if (!res.ok) console.error("guide-upload: R2 put failed", res.status);
      return res.ok;
    },
  });
}
