// Cloudflare Pages Function for /api/upload.
// Uses Pages environment bindings instead of Vercel's process.env; authorization and object-key validation
// remain in the shared, tested handler. Never expose R2 credentials to the browser.

import { handleUpload, type AdminCheck } from "../../api/_upload/core.ts";
import { r2Fetch, type R2BucketBinding } from "../_shared/r2.ts";

type Env = {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  R2?: R2BucketBinding;
  R2_PUBLIC_BASE_URL?: string;
  CF_PAGES_BRANCH?: string;
};

const unavailable = () =>
  new Response(JSON.stringify({ error: "NOT_CONFIGURED", message: "ระบบอัปโหลดยังไม่พร้อมใช้งาน" }), {
    status: 503,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export const onRequest = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  const sbUrl = (env.SUPABASE_URL ?? "").replace(/\/+$/, "");
  const anon = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || "";
  const bucket = env.R2;
  const publicBase = env.CF_PAGES_BRANCH && env.CF_PAGES_BRANCH !== "main"
    ? "https://preview-assets.rovlab.app"
    : (env.R2_PUBLIC_BASE_URL || "https://assets.rovlab.app").replace(/\/+$/, "");
  if (!sbUrl || !anon || !bucket) return unavailable();

  const cfg = { bucket };
  return handleUpload(request, {
    publicBase,
    now: () => Date.now(),
    uuid: () => crypto.randomUUID(),
    async checkAdmin(token): Promise<AdminCheck> {
      try {
        const res = await fetch(`${sbUrl}/rest/v1/rpc/is_admin`, {
          method: "POST",
          headers: { apikey: anon, Authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: "{}",
        });
        if (res.status === 401) return "anon";
        if (!res.ok) return "error";
        return (await res.json()) === true ? "admin" : "member";
      } catch {
        return "error";
      }
    },
    async put(key, body, contentType) {
      const res = await r2Fetch(cfg, "PUT", key, {
        body,
        headers: { "content-type": contentType, "cache-control": "public, max-age=31536000, immutable", "if-none-match": "*" },
      });
      if (!res.ok) console.error("r2 put failed", res.status);
      return res.ok;
    },
    async remove(key) {
      const res = await r2Fetch(cfg, "DELETE", key);
      if (!res.ok) console.error("r2 delete failed", res.status);
      return res.ok;
    },
  });
};
