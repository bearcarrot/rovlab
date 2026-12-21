import { test } from "node:test";
import assert from "node:assert/strict";
import { handleGuideUpload, MAX_GUIDE_COVER_BYTES, type GuideUploadDeps, type QuotaResult } from "../../api/_upload/guide.ts";

// Run: node --experimental-strip-types --test tests/uploads/guide.test.ts

const USER = "11111111-2222-4333-8444-555555555555";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

function deps(over: Partial<GuideUploadDeps> = {}) {
  const calls = { quota: 0, put: [] as string[] };
  const d: GuideUploadDeps = {
    publicBase: "https://assets.rovlab.app",
    authUser: async () => ({ id: USER }),
    consumeQuota: async () => { calls.quota++; return "ok"; },
    put: async (key) => { calls.put.push(key); return true; },
    uuid: () => "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    ...over,
  };
  return { d, calls };
}

const upload = (body: BodyInit = PNG, headers: Record<string, string> = {}) =>
  new Request("https://rovlab.app/api/guide-upload", {
    method: "POST",
    headers: { authorization: "Bearer member-token", "content-type": "image/png", ...headers },
    body,
  });

test("a valid cover is counted once and written under the member's own folder", async () => {
  const { d, calls } = deps();
  const res = await handleGuideUpload(upload(), d);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    url: `https://assets.rovlab.app/guides/community/${USER}/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.png`,
  });
  assert.equal(calls.quota, 1);
  assert.deepEqual(calls.put, [`guides/community/${USER}/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.png`]);
});

for (const [quota, status, error] of [
  ["user_limit", 429, "USER_LIMIT"],
  ["global_limit", 429, "GLOBAL_LIMIT"],
  ["suspended", 403, "ACCOUNT_SUSPENDED"],
  ["unauthenticated", 401, "UNAUTHENTICATED"],
  ["error", 503, "QUOTA_UNAVAILABLE"],
] as [QuotaResult, number, string][]) {
  test(`quota "${quota}" refuses the upload with ${status} and writes nothing to R2`, async () => {
    const { d, calls } = deps({ consumeQuota: async () => quota });
    const res = await handleGuideUpload(upload(), d);
    assert.equal(res.status, status);
    assert.equal((await res.json()).error, error);
    assert.deepEqual(calls.put, []);
  });
}

test("a quota RPC that throws fails closed", async () => {
  const { d, calls } = deps({ consumeQuota: async () => { throw new Error("network"); } });
  const res = await handleGuideUpload(upload(), d);
  assert.equal(res.status, 503);
  assert.deepEqual(calls.put, []);
});

test("invalid files are refused before the quota is touched", async () => {
  const cases: [Request, number][] = [
    [upload(new Uint8Array([1, 2, 3])), 415], // not an image
    [upload(PNG, { "content-type": "image/jpeg" }), 415], // bytes do not match the claimed type
    [upload(new Uint8Array(0)), 400],
    [upload(new Uint8Array(MAX_GUIDE_COVER_BYTES + 1)), 413],
  ];
  for (const [req, status] of cases) {
    const { d, calls } = deps();
    const res = await handleGuideUpload(req, d);
    assert.equal(res.status, status);
    assert.equal(calls.quota, 0);
    assert.deepEqual(calls.put, []);
  }
});

test("no token, a rejected token or an auth outage never reaches the quota", async () => {
  const noToken = deps();
  assert.equal((await handleGuideUpload(upload(PNG, { authorization: "" }), noToken.d)).status, 401);
  const anon = deps({ authUser: async () => "anon" });
  assert.equal((await handleGuideUpload(upload(), anon.d)).status, 401);
  const down = deps({ authUser: async () => "error" });
  assert.equal((await handleGuideUpload(upload(), down.d)).status, 503);
  for (const x of [noToken, anon, down]) assert.equal(x.calls.quota, 0);
});

test("only POST", async () => {
  const { d } = deps();
  const res = await handleGuideUpload(new Request("https://rovlab.app/api/guide-upload"), d);
  assert.equal(res.status, 405);
});

test("guide upload enforces streaming byte cap without trusting Content-Length", async () => {
  const { d, calls } = deps();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(MAX_GUIDE_COVER_BYTES + 1).fill(1));
      controller.close();
    },
  });
  const req = new Request("https://rovlab.app/api/guide-upload", {
    method: "POST",
    headers: { authorization: "Bearer member-token", "content-type": "image/png" },
    body,
    duplex: "half",
  } as RequestInit);
  assert.equal((await handleGuideUpload(req, d)).status, 413);
  assert.equal(calls.quota, 0);
  assert.deepEqual(calls.put, []);
});
