const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

function allowedOrigin(origin) {
  if (!origin) return null;
  try {
    const url = new URL(origin);
    const host = url.hostname.toLowerCase();
    if (host === "rovlab.app" || host === "www.rovlab.app" || host === "localhost" || host === "127.0.0.1") {
      return url.origin;
    }
    if (host.endsWith(".vercel.app") && host.startsWith("rovlab-")) return url.origin;
  } catch {
    return null;
  }
  return null;
}

function corsHeaders(origin) {
  const allowed = allowedOrigin(origin);
  if (!allowed) return {};
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...headers },
  });
}

async function hashClientAddress(address, salt) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(salt),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(address));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function listKrathongs(env, cors) {
  const recent = await env.DB.prepare(
    `SELECT id, kind, prayer, created_at AS createdAt
     FROM krathongs
     WHERE created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-35 seconds')
     ORDER BY created_at DESC
     LIMIT 12`,
  ).all();

  if ((recent.results ?? []).length > 0) {
    return json({ items: recent.results, ambient: false }, 200, cors);
  }

  // Quiet-period fallback: reuse one community prayer from the existing one-day
  // retention window. No new rows, writes, or additional service are created.
  const ambient = await env.DB.prepare(
    `SELECT id, kind, prayer, created_at AS createdAt
     FROM krathongs
     WHERE created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 day')
     ORDER BY RANDOM()
     LIMIT 1`,
  ).all();

  return json({ items: ambient.results ?? [], ambient: true }, 200, cors);
}

function normalizeForModeration(value) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/gu, "")
    .replace(/[\s\p{P}\p{S}_]+/gu, "")
    .replace(/(.)\1+/gu, "$1");
}

async function containsBlockedLanguage(env, prayer) {
  const normalized = normalizeForModeration(prayer);
  if (!normalized) return false;
  const match = await env.DB.prepare(
    `SELECT word
     FROM blocked_words
     WHERE enabled = 1 AND instr(?1, word) > 0
     LIMIT 1`,
  ).bind(normalized).first();
  return Boolean(match);
}

async function createKrathong(request, env, cors) {
  if (!cors["Access-Control-Allow-Origin"]) return json({ error: "Origin not allowed" }, 403);
  if (!env.RATE_LIMIT_SALT) return json({ error: "Service unavailable" }, 503);

  const contentType = request.headers.get("Content-Type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    return json({ error: "Content-Type must be application/json" }, 415, cors);
  }

  const contentLengthHeader = request.headers.get("Content-Length");
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader);
    if (!Number.isFinite(contentLength) || contentLength < 0 || contentLength > 2048) {
      return json({ error: "Request too large" }, 413, cors);
    }
  }

  // Enforce the limit while streaming; Content-Length may be absent or inaccurate.
  let rawBody = "";
  let bodyBytes = 0;
  try {
    const reader = request.body?.getReader();
    if (!reader) return json({ error: "Invalid JSON" }, 400, cors);
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bodyBytes += value.byteLength;
      if (bodyBytes > 2048) {
        await reader.cancel();
        return json({ error: "Request too large" }, 413, cors);
      }
      rawBody += decoder.decode(value, { stream: true });
    }
    rawBody += decoder.decode();
  } catch {
    return json({ error: "Invalid request body" }, 400, cors);
  }

  let body;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return json({ error: "Invalid JSON" }, 400, cors);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "Invalid request body" }, 400, cors);
  }

  const kind = body?.kind;
  const prayer = typeof body?.prayer === "string" ? body.prayer.normalize("NFC").trim() : "";
  const prayerLength = Array.from(prayer).length;
  if (kind !== "banana-leaf" && kind !== "lotus") {
    return json({ error: "Invalid krathong type" }, 400, cors);
  }
  if (prayerLength < 1 || prayerLength > 120) {
    return json({ error: "Prayer must be between 1 and 120 characters" }, 400, cors);
  }
  if (/(https?:\/\/|www\.)/i.test(prayer)) {
    return json({ error: "Links are not allowed in prayers" }, 400, cors);
  }
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(prayer)) {
    return json({ error: "Unsupported characters in prayer" }, 400, cors);
  }

  const address = request.headers.get("CF-Connecting-IP");
  if (!address) return json({ error: "Unable to verify request" }, 400, cors);

  const ipHash = await hashClientAddress(address, env.RATE_LIMIT_SALT);

  // Reject repeat submissions before performing the more expensive blocklist lookup.
  // The INSERT below repeats this condition atomically to close concurrent-request races.
  const recentSubmission = await env.DB.prepare(
    `SELECT 1 AS limited
     FROM krathongs
     WHERE ip_hash = ?1
       AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-8 seconds')
     LIMIT 1`,
  ).bind(ipHash).first();

  if (recentSubmission) {
    return json({ error: "Please wait a few seconds before floating another krathong" }, 429, {
      ...cors,
      "Retry-After": "8",
    });
  }

  if (await containsBlockedLanguage(env, prayer)) {
    return json({
      error: "คำอธิษฐานมีคำไม่เหมาะสม กรุณาแก้ไขก่อนส่ง",
      code: "PROFANITY_DETECTED",
    }, 400, cors);
  }

  const id = crypto.randomUUID();
  const inserted = await env.DB.prepare(
    `INSERT INTO krathongs (id, kind, prayer, ip_hash)
     SELECT ?1, ?2, ?3, ?4
     WHERE NOT EXISTS (
       SELECT 1 FROM krathongs
       WHERE ip_hash = ?4
         AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-8 seconds')
     )`,
  ).bind(id, kind, prayer, ipHash).run();

  if ((inserted.meta?.changes ?? 0) !== 1) {
    return json({ error: "Please wait a few seconds before floating another krathong" }, 429, {
      ...cors,
      "Retry-After": "8",
    });
  }

  const item = {
    id,
    kind,
    prayer,
    createdAt: new Date().toISOString(),
  };
  return json({ item }, 201, cors);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") ?? "";
    const cors = corsHeaders(origin);

    if (request.method === "OPTIONS") {
      return cors["Access-Control-Allow-Origin"]
        ? new Response(null, { status: 204, headers: cors })
        : new Response(null, { status: 403 });
    }

    try {
      if (url.pathname === "/health" && request.method === "GET") {
        await env.DB.prepare("SELECT 1 AS ok").first();
        return json({ ok: true, service: "rovlab-seasonal-events" });
      }

      if (url.pathname === "/v1/krathongs" && request.method === "GET") {
        return await listKrathongs(env, cors);
      }

      if (url.pathname === "/v1/krathongs" && request.method === "POST") {
        return await createKrathong(request, env, cors);
      }

      return json({ error: "Not found" }, 404, cors);
    } catch {
      console.error(JSON.stringify({ event: "seasonal_api_error", path: url.pathname }));
      return json({ error: "Internal server error" }, 500, cors);
    }
  },
};
