// Exact-origin CORS for Supabase Edge Functions.
// CORS is a browser boundary, not authentication: each handler must keep its own auth checks.
const DEFAULT_ALLOWED_ORIGINS = [
  "https://rovlab.app",
  "https://www.rovlab.app",
  "https://rovlab.vercel.app",
  "https://rovlab-9wkwk4104-bearcarrot.vercel.app",
  "https://rovlab-git-183-bearcarrot.vercel.app",
  "https://rovlab-git-113-bearcarrot.vercel.app",
  // Stable Cloudflare Pages branch preview used for authenticated QA; do not allow arbitrary *.pages.dev origins.
  "https://1-8-6.rovlab-pages.pages.dev",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

function validOrigin(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (parsed.protocol === "https:" || parsed.protocol === "http:") && parsed.origin === value;
  } catch {
    return false;
  }
}

export function buildCorsHeaders(
  origin: string | null,
  methods: string[],
  additionalOrigins: string[] = [],
): Record<string, string> {
  const allowed = new Set(
    [...DEFAULT_ALLOWED_ORIGINS, ...additionalOrigins]
      .map((value) => value.trim())
      .filter((value) => validOrigin(value)),
  );
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": [...new Set([...methods, "OPTIONS"])].join(", "),
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
  if (origin && allowed.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

type DenoEnvGlobal = typeof globalThis & {
  Deno?: { env?: { get(name: string): string | undefined } };
};

export function withCors(
  handler: (request: Request) => Promise<Response> | Response,
  methods: string[],
): (request: Request) => Promise<Response> {
  return async (request) => {
    const configured = (globalThis as DenoEnvGlobal).Deno?.env?.get("CORS_ALLOWED_ORIGINS") ?? "";
    const additional = configured.split(",").map((value) => value.trim()).filter(Boolean);
    const cors = buildCorsHeaders(request.headers.get("origin"), methods, additional);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    if (!methods.includes(request.method)) {
      return new Response(JSON.stringify({ error: "METHOD_NOT_ALLOWED" }), {
        status: 405,
        headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
      });
    }

    const response = await handler(request);
    const headers = new Headers(response.headers);
    for (const name of [
      "Access-Control-Allow-Origin",
      "Access-Control-Allow-Headers",
      "Access-Control-Allow-Methods",
      "Access-Control-Max-Age",
    ]) headers.delete(name);
    for (const [name, value] of Object.entries(cors)) headers.set(name, value);

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  };
}
