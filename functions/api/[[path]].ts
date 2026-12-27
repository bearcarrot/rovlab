// Catch-all for non-core public aggregate endpoints. More specific Pages Function files (upload, share-image, etc.) take precedence.
// Core Supabase REST and /api/sb are deliberately excluded from Pages Functions to preserve the shared Free request quota.
import { proxyToVercelFallback } from "../_shared/vercelFallback.ts";

type Env = { VERCEL_FALLBACK_ORIGIN?: string };
const WORKER_OWNED = new Set([
  "/api/public-visitors",
  "/api/public-stats",
  "/api/public-sponsors",
]);

export const onRequest = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  const { pathname } = new URL(request.url);
  if (!WORKER_OWNED.has(pathname)) {
    return new Response(JSON.stringify({ error: "NOT_FOUND" }), {
      status: 404,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  }
  return proxyToVercelFallback(request, env);
};
