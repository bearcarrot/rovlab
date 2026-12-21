import { readResponseTextBounded, readTextBounded } from "../../../supabase/functions/_shared/request";

// Same-origin proxy for Discord account linking.
// Keeps the browser request on rovlab.app, avoiding Safari cross-origin fetch/CORS failures.
// The Worker remains responsible for validating the Supabase access token and one-time D1 link token.

export const config = { runtime: "edge" };

const WORKER_ENDPOINT = "https://rovlab-discord-bot.rovlab.workers.dev/api/link/complete";
const ALLOWED_ORIGINS = new Set(["https://rovlab.app", "https://www.rovlab.app"]);
const MAX_BODY_BYTES = 16 * 1024;
const TIMEOUT_MS = 10_000;

function reply(status: number, body: string, contentType = "application/json; charset=utf-8"): Response {
  return new Response(body, {
    status,
    headers: {
      "content-type": contentType,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return reply(405, JSON.stringify({ error: "Method not allowed" }), "application/json; charset=utf-8");
  }

  const origin = request.headers.get("origin") ?? "";
  if (!ALLOWED_ORIGINS.has(origin)) {
    return reply(403, JSON.stringify({ error: "Origin not allowed" }), "application/json; charset=utf-8");
  }

  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/x-www-form-urlencoded") {
    return reply(415, JSON.stringify({ error: "Unsupported content type" }), "application/json; charset=utf-8");
  }

  const bounded = await readTextBounded(request, MAX_BODY_BYTES);
  if (!bounded.ok) {
    return reply(
      bounded.reason === "too_large" ? 413 : 400,
      JSON.stringify({ error: bounded.reason === "too_large" ? "Request too large" : "Invalid request body" }),
      "application/json; charset=utf-8",
    );
  }
  const body = bounded.value;

  const params = new URLSearchParams(body);
  const code = params.get("code") ?? "";
  const accessToken = params.get("access_token") ?? "";
  if (!/^[a-f0-9]{64}$/i.test(code) || !accessToken || accessToken.length > 8192) {
    return reply(400, JSON.stringify({ error: "Invalid link request" }), "application/json; charset=utf-8");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const upstream = await fetch(WORKER_ENDPOINT, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
        // The Worker uses this allowlisted origin as an additional request-origin check.
        origin,
      },
      body,
      signal: controller.signal,
    });
    const responseBody = await readResponseTextBounded(upstream, 64 * 1024);
    if (responseBody === null) return reply(502, JSON.stringify({ error: "Discord link service returned an invalid response" }), "application/json; charset=utf-8");
    return reply(upstream.status, responseBody, upstream.headers.get("content-type") ?? "application/json; charset=utf-8");
  } catch {
    return reply(502, JSON.stringify({ error: "Discord link service temporarily unavailable" }), "application/json; charset=utf-8");
  } finally {
    clearTimeout(timer);
  }
}
