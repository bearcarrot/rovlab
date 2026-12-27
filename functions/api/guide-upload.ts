// Cloudflare Pages Function for /api/guide-upload.
// Pages bindings replace Vercel process.env; the shared handler retains Supabase Auth, quota,
// byte-level image validation, generated object keys and bounded R2 writes.

import { handleGuideUpload, type AuthResult, type QuotaResult } from "../../api/_upload/guide.ts";
import { r2Fetch } from "../../supabase/functions/_shared/r2.ts";

type Env = {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET_NAME?: string;
  R2_PUBLIC_BASE_URL?: string;
};

const QUOTA_STATUSES = new Set<QuotaResult>(["ok", "user_limit", "global_limit", "suspended", "unauthenticated"]);

const unavailable = () =>
  new Response(JSON.stringify({ error: "NOT_CONFIGURED", message: "ระบบอัปโหลดยังไม่พร้อมใช้งาน" }), {
    status: 503,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export const onRequest = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  const sbUrl = (env.SUPABASE_URL ?? "").replace(/\/+$/, "");
  const anon = env.SUPABASE_ANON_KEY ?? "";
  const account = env.R2_ACCOUNT_ID ?? "";
  const keyId = env.R2_ACCESS_KEY_ID ?? "";
  const secret = env.R2_SECRET_ACCESS_KEY ?? "";
  const bucket = env.R2_BUCKET_NAME ?? "";
  const publicBase = (env.R2_PUBLIC_BASE_URL ?? "").replace(/\/+$/, "");
  if (!sbUrl || !anon || !account || !keyId || !secret || !bucket || publicBase !== "https://assets.rovlab.app") return unavailable();

  const cfg = { accountId: account, accessKeyId: keyId, secretAccessKey: secret, bucket };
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
      const res = await r2Fetch(cfg, "PUT", key, {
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
};
