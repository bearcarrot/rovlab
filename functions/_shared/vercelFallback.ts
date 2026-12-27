// Controlled fallback for API requests that bypass the request-proxy Worker.
// This preserves the existing Vercel-origin fallback when the Workers Free daily cap is exhausted.
type Env = { VERCEL_FALLBACK_ORIGIN?: string };

const ALLOWED_HOST = /^rovlab-(?:[a-z0-9]+-bearcarrot|origin)\.vercel\.app$/i;
const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);

export function isAllowedFallbackOrigin(rawOrigin: string): boolean {
  try {
    const origin = new URL(rawOrigin);
    return origin.protocol === "https:" && ALLOWED_HOST.test(origin.hostname) && origin.port === "" && origin.username === "" && origin.password === "" && origin.pathname === "/" && origin.search === "" && origin.hash === "";
  } catch {
    return false;
  }
}

export async function proxyToVercelFallback(request: Request, env: Env): Promise<Response> {
  const rawOrigin = env.VERCEL_FALLBACK_ORIGIN ?? "";
  if (!rawOrigin) {
    return new Response(JSON.stringify({ error: "FALLBACK_NOT_CONFIGURED" }), {
      status: 503,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  }

  if (!isAllowedFallbackOrigin(rawOrigin) || !METHODS.has(request.method)) {
    return new Response(JSON.stringify({ error: "FALLBACK_MISCONFIGURED" }), {
      status: 503,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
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
          return new Response(JSON.stringify({ error: "FALLBACK_REDIRECT_BLOCKED" }), {
            status: 502,
            headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
          });
        }
      } catch {
        return new Response(JSON.stringify({ error: "FALLBACK_REDIRECT_INVALID" }), {
          status: 502,
          headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
        });
      }
    }
    return response;
  } catch (error) {
    console.error("vercel fallback failed", error instanceof Error ? error.name : "UnknownError");
    return new Response(JSON.stringify({ error: "FALLBACK_UNAVAILABLE" }), {
      status: 502,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  }
}
