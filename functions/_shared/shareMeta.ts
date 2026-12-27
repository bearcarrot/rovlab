import { injectMeta, markNoindex, SITE } from "../../api/_share/html";
import { isShareKind, resolveShare, SHARE_PATH, type ShareKind } from "../../api/_share/resolvers";
import { restSelect, type ShareEnv } from "../../api/_share/supabase";

type Assets = { fetch(input: RequestInfo | URL): Promise<Response> };
type Env = {
  ASSETS: Assets;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
};

const CACHE_OK = "public, max-age=0, s-maxage=300, stale-while-revalidate=600";
const CACHE_MISSING = "public, max-age=0, s-maxage=60, stale-while-revalidate=120";
const CACHE_ERROR = "public, max-age=0, s-maxage=10";

async function loadTemplate(request: Request, env: Env): Promise<string | null> {
  try {
    const response = await env.ASSETS.fetch(new URL("/", request.url));
    if (!response.ok) return null;
    const html = await response.text();
    return html.includes("</head>") ? html : null;
  } catch {
    return null;
  }
}

const shareEnv = (env: Env): ShareEnv => ({
  SUPABASE_URL: env.SUPABASE_URL,
  SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY,
});

export async function handleShareMeta(request: Request, env: Env, kind: ShareKind, id: string): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD", "cache-control": "no-store" } });
  }
  const [template, lookup] = await Promise.all([
    loadTemplate(request, env),
    isShareKind(kind) ? resolveShare(kind, id, shareEnv(env)) : Promise.resolve({ status: "missing" as const }),
  ]);
  if (!template) return new Response("Service temporarily unavailable", { status: 503, headers: { "cache-control": "no-store" } });

  const html = lookup.status === "ok"
    ? injectMeta(template, { ...lookup.meta, marker: `${SHARE_PATH[kind]}/${id}` })
    : markNoindex(template);
  const cache = lookup.status === "ok" ? CACHE_OK : lookup.status === "error" ? CACHE_ERROR : CACHE_MISSING;
  return new Response(request.method === "HEAD" ? null : html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": cache,
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "strict-origin-when-cross-origin",
    },
  });
}
