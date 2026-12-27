// Controlled fallback for API requests that bypass the request-proxy Worker.
// Available only while Pages Functions still have shared quota (for Preview and non-quota bypasses).
// It is not an overflow path after the shared Workers/Pages Functions Free daily allowance is exhausted.
type Env = { VERCEL_FALLBACK_ORIGIN?: string };

const ALLOWED_HOST = /^rovlab-origin\.vercel\.app$/i;
const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);

export function isAllowedFallbackOrigin(rawOrigin: string): boolean {
  try {
    const origin = new URL(rawOrigin);
    return (
      origin.protocol === "https:" &&
      ALLOWED_HOST.test(origin.hostname) &&
      origin.port === "" &&
      origin.username === "" &&
      origin.password === "" &&
      origin.pathname === "/" &&
      origin.search === "" &&
      origin.hash === ""
    );
  } catch {
    return false;
  }
}

const errorResponse = (error: string, status: number): Response =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export async function proxyToVercelFallback(request: Request, env: Env): Promise<Response> {
  const rawOrigin = env.VERCEL_FALLBACK_ORIGIN ?? "";
  if (!rawOrigin) return errorResponse("FALLBACK_NOT_CONFIGURED", 503);
  if (!isAllowedFallbackOrigin(rawOrigin) || !METHODS.has(request.method)) {
    return errorResponse("FALLBACK_MISCONFIGURED", 503);
  }

  const incoming = new URL(request.url);
  const target = new URL(`${incoming.pathname}${incoming.search}`, rawOrigin);
  try {
    const outbound = new Request(target, request);
    const response = await fetch(outbound, { redirect: "manual" });
    const location = response.headers.get("location");
    if (location && response.status >= 300 && response.status < 400) {
      try {
        const redirect = new URL(location, target);
        if (redirect.hostname === "rovlab.app" || redirect.hostname.endsWith(".pages.dev")) {
          return errorResponse("FALLBACK_REDIRECT_BLOCKED", 502);
        }
      } catch {
        return errorResponse("FALLBACK_REDIRECT_INVALID", 502);
      }
    }
    return response;
  } catch (error) {
    console.error("vercel fallback failed", error instanceof Error ? error.name : "UnknownError");
    return errorResponse("FALLBACK_UNAVAILABLE", 502);
  }
}
