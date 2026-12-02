// Web Push without libraries: payload encryption (RFC 8291, aes128gcm) and VAPID (RFC 8292, ES256 JWT).
// WebCrypto only, so the same file runs in the Edge Function (Deno) and in the Node tests (tests/push/webpush.test.ts).

const enc = new TextEncoder();

export function b64urlEncode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(value: string): Uint8Array {
  const b = value.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  const bin = atob(b + "===".slice((b.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}

// Push services accept at most 4096 bytes of body: 86-byte header + plaintext + 1 delimiter + 16 tag.
export const MAX_PLAINTEXT_BYTES = 3993;

/** Encrypts one message for one browser subscription (single aes128gcm record). */
export async function encryptPayload(
  plaintext: Uint8Array,
  p256dh: string,
  auth: string,
  fixed?: { salt?: Uint8Array; serverKeys?: CryptoKeyPair },
): Promise<Uint8Array> {
  const uaPublic = b64urlDecode(p256dh);
  const authSecret = b64urlDecode(auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error("invalid p256dh");
  if (authSecret.length !== 16) throw new Error("invalid auth");
  if (plaintext.length > MAX_PLAINTEXT_BYTES) throw new Error("payload too large");

  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const server = fixed?.serverKeys ??
    (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", server.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, server.privateKey, 256));

  const ikm = await hkdf(authSecret, ecdh, concat(enc.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, concat(plaintext, new Uint8Array([2]))),
  );

  const header = new Uint8Array(16 + 4 + 1 + 65);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = 65;
  header.set(asPublic, 21);
  return concat(header, sealed);
}

export type VapidKeys = { public: string; private: string }; // public: raw P-256 point (base64url); private: JWK JSON

export async function generateVapidKeys(): Promise<VapidKeys> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  return { public: b64urlEncode(raw), private: JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d }) };
}

/**
 * Returns a function that builds the `Authorization: vapid ...` header for an endpoint.
 * One JWT per push service origin, reused for the whole batch (valid 12 hours, the RFC allows up to 24).
 */
export function vapidAuthorizer(keys: VapidKeys, subject: string, nowSeconds: () => number = () => Math.floor(Date.now() / 1000)) {
  const byOrigin = new Map<string, Promise<string>>();
  let signingKey: Promise<CryptoKey> | null = null;
  return (endpoint: string): Promise<string> => {
    const aud = new URL(endpoint).origin;
    let header = byOrigin.get(aud);
    if (!header) {
      signingKey ??= crypto.subtle.importKey("jwk", JSON.parse(keys.private), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
      header = (async () => {
        const head = b64urlEncode(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
        const claims = b64urlEncode(enc.encode(JSON.stringify({ aud, exp: nowSeconds() + 12 * 3600, sub: subject })));
        const signature = new Uint8Array(
          await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, await signingKey!, enc.encode(`${head}.${claims}`)),
        );
        return `vapid t=${head}.${claims}.${b64urlEncode(signature)}, k=${keys.public}`;
      })();
      byOrigin.set(aud, header);
    }
    return header;
  };
}

// Same list as public.push_endpoint_ok() in supabase/migrations/20261202130000_web_push.sql. The function never POSTs
// anywhere else, so a stored endpoint cannot be used to reach internal or arbitrary hosts.
const ENDPOINT =
  /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\/[\][A-Za-z0-9._~:/?#@!$&()*+,;=%-]+$/;

export const pushEndpointOk = (url: string): boolean => url.length <= 1024 && ENDPOINT.test(url);

export type PushTarget = { id: string; endpoint: string; p256dh: string; auth: string; lang: string };
export type PushOutcome = "ok" | "gone" | "failed";

export async function sendWebPush(
  target: PushTarget,
  payload: string,
  authorization: (endpoint: string) => Promise<string>,
  options: { ttl: number; urgency: "normal" | "high" },
  fetchFn: typeof fetch = fetch,
): Promise<PushOutcome> {
  if (!pushEndpointOk(target.endpoint)) return "gone";
  let body: Uint8Array;
  try {
    body = await encryptPayload(enc.encode(payload), target.p256dh, target.auth);
  } catch {
    return "gone"; // keys the browser can never decrypt with: drop the device
  }
  try {
    const res = await fetchFn(target.endpoint, {
      method: "POST",
      headers: {
        Authorization: await authorization(target.endpoint),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(options.ttl),
        Urgency: options.urgency,
      },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    await res.body?.cancel().catch(() => {});
    if (res.status >= 200 && res.status < 300) return "ok";
    if (res.status === 404 || res.status === 410) return "gone";
    return "failed";
  } catch {
    return "failed";
  }
}

/** Constant-time string comparison for the webhook secret. */
export function safeEqual(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
