import { test } from "node:test";
import assert from "node:assert/strict";
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  b64urlDecode,
  b64urlEncode,
  encryptPayload,
  generateVapidKeys,
  pushEndpointOk,
  safeEqual,
  sendWebPush,
  vapidAuthorizer,
  type PushTarget,
} from "../../supabase/functions/push/webpush.ts";

// Run: node --experimental-strip-types --test tests/push/webpush.test.ts
// The receiving side is implemented independently with node:crypto (as a browser would decrypt).

function browserKeys() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = Buffer.from(crypto.getRandomValues(new Uint8Array(16)));
  return { ecdh, p256dh: b64urlEncode(ecdh.getPublicKey()), auth: b64urlEncode(auth), authSecret: auth };
}

function decrypt(body: Uint8Array, ecdh: ReturnType<typeof createECDH>, authSecret: Buffer): string {
  const b = Buffer.from(body);
  const salt = b.subarray(0, 16);
  assert.equal(b.readUInt32BE(16), 4096);
  const idlen = b[20];
  const asPublic = b.subarray(21, 21 + idlen);
  const sealed = b.subarray(21 + idlen);
  const uaPublic = ecdh.getPublicKey();
  const secret = ecdh.computeSecret(asPublic);
  const ikm = Buffer.from(hkdfSync("sha256", secret, authSecret, Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]), 32));
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const d = createDecipheriv("aes-128-gcm", cek, nonce);
  d.setAuthTag(sealed.subarray(sealed.length - 16));
  const padded = Buffer.concat([d.update(sealed.subarray(0, sealed.length - 16)), d.final()]);
  let end = padded.length - 1;
  while (padded[end] === 0) end--;
  assert.equal(padded[end], 2, "last-record delimiter");
  return padded.subarray(0, end).toString("utf8");
}

test("base64url round trip, with and without padding", () => {
  for (const n of [0, 1, 2, 3, 16, 65]) {
    const bytes = crypto.getRandomValues(new Uint8Array(n));
    const s = b64urlEncode(bytes);
    assert.doesNotMatch(s, /[+/=]/);
    assert.deepEqual(b64urlDecode(s), bytes);
    assert.deepEqual(b64urlDecode(s + "=".repeat((4 - (s.length % 4)) % 4)), bytes);
  }
});

test("a browser can decrypt what encryptPayload produces (Thai text, emoji)", async () => {
  const k = browserKeys();
  const message = JSON.stringify({ title: "สมชาย ตอบกลับคอมเมนต์ของคุณ", body: "บิลด์นี้ดีมาก 🔥", url: "/heroes/valhein?c=1" });
  const body = await encryptPayload(new TextEncoder().encode(message), k.p256dh, k.auth);
  assert.equal(decrypt(body, k.ecdh, k.authSecret), message);
  // fresh salt and server key every time
  const again = await encryptPayload(new TextEncoder().encode(message), k.p256dh, k.auth);
  assert.notDeepEqual(again.subarray(0, 86), body.subarray(0, 86));
});

test("RFC 8291 appendix A test vector", async () => {
  const asPublic = b64urlDecode("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
  const jwk = {
    kty: "EC", crv: "P-256",
    d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
    x: b64urlEncode(asPublic.subarray(1, 33)),
    y: b64urlEncode(asPublic.subarray(33, 65)),
  };
  const serverKeys = {
    privateKey: await crypto.subtle.importKey("jwk", jwk, { name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]),
    publicKey: await crypto.subtle.importKey("raw", asPublic, { name: "ECDH", namedCurve: "P-256" }, true, []),
  };
  const body = await encryptPayload(
    new TextEncoder().encode("When I grow up, I want to be a watermelon"),
    "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    "BTBZMqHH6r4Tts7J_aSIgg",
    { salt: b64urlDecode("DGv6ra1nlYgDCS1FRnbzlw"), serverKeys },
  );
  assert.equal(
    b64urlEncode(body),
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
  );
});

test("bad subscription keys and oversized payloads are refused", async () => {
  const k = browserKeys();
  await assert.rejects(encryptPayload(new Uint8Array(1), "AAAA", k.auth));
  await assert.rejects(encryptPayload(new Uint8Array(1), k.p256dh, "AAAA"));
  await assert.rejects(encryptPayload(new Uint8Array(4000), k.p256dh, k.auth));
});

test("VAPID: ES256 JWT for the push service origin, verifiable with the public key", async () => {
  const keys = await generateVapidKeys();
  assert.equal(b64urlDecode(keys.public).length, 65);
  const authorize = vapidAuthorizer(keys, "https://rovlab.app", () => 1_800_000_000);
  const header = await authorize("https://fcm.googleapis.com/fcm/send/abc");
  const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(header);
  assert.ok(m, header);
  assert.equal(m[4], keys.public);
  assert.deepEqual(JSON.parse(Buffer.from(b64urlDecode(m[1])).toString()), { typ: "JWT", alg: "ES256" });
  assert.deepEqual(JSON.parse(Buffer.from(b64urlDecode(m[2])).toString()), {
    aud: "https://fcm.googleapis.com",
    exp: 1_800_000_000 + 12 * 3600,
    sub: "https://rovlab.app",
  });
  const pub = b64urlDecode(keys.public);
  const key = createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64urlEncode(pub.subarray(1, 33)), y: b64urlEncode(pub.subarray(33)) }, format: "jwk" });
  assert.equal(verify("sha256", Buffer.from(`${m[1]}.${m[2]}`), { key, dsaEncoding: "ieee-p1363" }, b64urlDecode(m[3])), true);
  // one token per origin, reused across the batch
  assert.equal(await authorize("https://fcm.googleapis.com/fcm/send/other"), header);
  assert.notEqual(await authorize("https://web.push.apple.com/x"), header);
});

test("endpoint allowlist: same hosts as the SQL check, nothing internal or look-alike", () => {
  const sql = readFileSync(new URL("../../supabase/migrations/20261202130000_web_push.sql", import.meta.url), "utf8");
  const ts = readFileSync(new URL("../../supabase/functions/push/webpush.ts", import.meta.url), "utf8");
  const sqlHosts = /\^https:\/\/\(([^)]+)\)\//.exec(sql)?.[1];
  const tsHosts = /\^https:\\\/\\\/\(([^)]+)\)\\\//.exec(ts)?.[1];
  assert.ok(sqlHosts && tsHosts);
  assert.equal(tsHosts, sqlHosts);

  for (const ok of [
    "https://fcm.googleapis.com/fcm/send/dXxk:APA91bH-x_y",
    "https://fcm.googleapis.com/wp/dXxk",
    "https://updates.push.services.mozilla.com/wpush/v2/gAAAAAB",
    "https://web.push.apple.com/QGx-abc_def",
    "https://api.push.apple.com/3/device/abc",
    "https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB%2bX%3d",
  ]) assert.equal(pushEndpointOk(ok), true, ok);
  for (const bad of [
    "http://fcm.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com.evil.com/x",
    "https://evil.com/fcm.googleapis.com/",
    "https://169.254.169.254/latest/meta-data",
    "https://localhost/x",
    "https://fcm.googleapis.com:8443/x",
    "https://user@fcm.googleapis.com/x",
    "https://fcm.googleapis.com/",
    "https://fcm.googleapis.com/a b",
    "https://fcm.googleapis.com/" + "a".repeat(1100),
  ]) assert.equal(pushEndpointOk(bad), false, bad);
});

test("sendWebPush: status mapping, headers, and no request to a host outside the list", async () => {
  const k = browserKeys();
  const target = (endpoint: string): PushTarget => ({ id: "d1", endpoint, p256dh: k.p256dh, auth: k.auth, lang: "th" });
  const authorize = async () => "vapid t=a.b.c, k=key";
  const calls: { url: string; init: RequestInit }[] = [];
  const fake = (status: number | "throw") =>
    (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (status === "throw") throw new TypeError("network");
      return new Response(null, { status });
    }) as unknown as typeof fetch;
  const send = (status: number | "throw", endpoint = "https://fcm.googleapis.com/fcm/send/abc") =>
    sendWebPush(target(endpoint), '{"title":"x"}', authorize, { ttl: 86400, urgency: "normal" }, fake(status));

  assert.equal(await send(201), "ok");
  const { init } = calls[0];
  const headers = init.headers as Record<string, string>;
  assert.equal(headers["Content-Encoding"], "aes128gcm");
  assert.equal(headers.TTL, "86400");
  assert.equal(headers.Authorization, "vapid t=a.b.c, k=key");
  assert.equal(init.redirect, "manual", "a redirect is never followed");
  assert.equal(decrypt(init.body as Uint8Array, k.ecdh, k.authSecret), '{"title":"x"}');

  assert.equal(await send(410), "gone");
  assert.equal(await send(404), "gone");
  assert.equal(await send(429), "failed");
  assert.equal(await send(500), "failed");
  assert.equal(await send(302), "failed");
  assert.equal(await send("throw"), "failed");

  const before = calls.length;
  assert.equal(await send(201, "https://169.254.169.254/x"), "gone");
  assert.equal(calls.length, before, "never fetched");
  const broken = await sendWebPush({ ...target("https://fcm.googleapis.com/fcm/send/abc"), p256dh: "AAAA" }, "{}", authorize, { ttl: 1, urgency: "normal" }, fake(201));
  assert.equal(broken, "gone");
});

test("safeEqual", () => {
  assert.equal(safeEqual("abc", "abc"), true);
  assert.equal(safeEqual("abc", "abd"), false);
  assert.equal(safeEqual("abc", "abcd"), false);
  assert.equal(safeEqual("", "a"), false);
});
