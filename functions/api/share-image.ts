// Cloudflare Pages Function for /api/share-image.
// The existing @vercel/og ImageResponse renderers are runtime-compatible with the Pages Functions bundle.
// The shared renderers receive Pages environment bindings explicitly; no process.env access is used.
import { SITE } from "../../api/_share/html";
import { renderDraftImage } from "../../api/_share/draftImage";
import { renderTierListImage } from "../../api/_share/tierImage";
import type { ShareEnv } from "../../api/_share/supabase";

type Env = {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
};

const RENDERERS: Record<string, (id: string, env: ShareEnv) => Promise<Response | null>> = {
  draft: renderDraftImage,
  "tier-list": renderTierListImage,
};

const fallback = (cache: string): Response =>
  new Response(null, { status: 302, headers: { location: `${SITE}/logo.png`, "cache-control": cache } });

export const onRequest = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  if (request.method !== "GET") {
    return new Response("Method not allowed", { status: 405, headers: { allow: "GET", "cache-control": "no-store" } });
  }
  const url = new URL(request.url);
  const kind = url.searchParams.get("kind") ?? "";
  const id = url.searchParams.get("id") ?? "";
  const render = Object.prototype.hasOwnProperty.call(RENDERERS, kind) ? RENDERERS[kind] : null;
  if (!render) return fallback("public, s-maxage=3600");
  const shareEnv: ShareEnv = {
    SUPABASE_URL: env.SUPABASE_URL,
    SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY,
  };
  try {
    return (await render(id, shareEnv)) ?? fallback("public, s-maxage=60");
  } catch {
    return fallback("no-store");
  }
};
