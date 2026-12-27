import { test } from "node:test";
import assert from "node:assert/strict";
import { onRequest as apiFallback } from "../../functions/api/[[path]].ts";
import { onRequest as upload } from "../../functions/api/upload.ts";
import { onRequest as guideUpload } from "../../functions/api/guide-upload.ts";
import { onRequest as publishData } from "../../functions/api/publish-data.ts";

const FALLBACK = "https://rovlab-origin.vercel.app";

async function withFetch<T>(mock: typeof fetch, run: () => Promise<T>): Promise<T> {
  const previous = globalThis.fetch;
  globalThis.fetch = mock;
  try {
    return await run();
  } finally {
    globalThis.fetch = previous;
  }
}

test("Pages API fallback forwards only non-core public aggregate routes", async () => {
  let target = "";
  await withFetch((async (input) => {
    target = String(input instanceof Request ? input.url : input);
    return Response.json({ ok: true });
  }) as typeof fetch, async () => {
    const response = await apiFallback({
      request: new Request("https://preview.pages.dev/api/public-stats?range=14"),
      env: { VERCEL_FALLBACK_ORIGIN: FALLBACK },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    assert.equal(target, "https://rovlab-origin.vercel.app/api/public-stats?range=14");
  });
});

test("Pages API fallback returns JSON 404 for core or unported API paths", async () => {
  let called = false;
  await withFetch((async () => {
    called = true;
    return Response.json({});
  }) as typeof fetch, async () => {
    for (const path of ["/api/sb", "/api/not-ported"]) {
      const response = await apiFallback({
        request: new Request("https://preview.pages.dev" + path),
        env: { VERCEL_FALLBACK_ORIGIN: FALLBACK },
      });
      assert.equal(response.status, 404);
      assert.deepEqual(await response.json(), { error: "NOT_FOUND" });
    }
    assert.equal(called, false);
  });
});

test("Pages fallback blocks redirects back to the production host", async () => {
  await withFetch((async () => new Response(null, {
    status: 307,
    headers: { location: "https://rovlab.app/api/public-stats" },
  })) as typeof fetch, async () => {
    const response = await apiFallback({
      request: new Request("https://preview.pages.dev/api/public-stats"),
      env: { VERCEL_FALLBACK_ORIGIN: FALLBACK },
    });
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: "FALLBACK_REDIRECT_BLOCKED" });
  });
});

test("Preview upload and publish Functions fail closed until preview R2 credentials are configured", async () => {
  const request = () => new Request("https://preview.pages.dev/api/upload", {
    method: "POST",
    headers: { authorization: "Bearer test-token", "content-type": "application/json" },
    body: "{}",
  });
  const env = {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_ANON_KEY: "public-anon-key",
    R2_ACCOUNT_ID: "",
    R2_ACCESS_KEY_ID: "",
    R2_SECRET_ACCESS_KEY: "",
    R2_BUCKET_NAME: "",
    R2_PUBLIC_BASE_URL: "",
  };

  assert.equal((await upload({ request: request(), env })).status, 503);
  assert.equal((await guideUpload({ request: request(), env })).status, 503);
  assert.equal((await publishData({ request: request(), env })).status, 503);
});
