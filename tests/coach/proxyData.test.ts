import assert from "node:assert/strict";
import test from "node:test";
import { loadProxyRows } from "../../supabase/functions/ai-coach/proxyData.ts";

test("builds a bounded Cloudflare Proxy read and parses its JSON rows", async () => {
  let requested = "";
  const rows = await loadProxyRows<{ name: string }>(
    "https://rovlab.app/api/sb",
    "items",
    new URLSearchParams({ select: "name,name_th,stats,passive", limit: "500" }).toString(),
    (async (input, init) => {
      requested = String(input);
      assert.equal(init?.method, "GET");
      assert.equal(new Headers(init?.headers).get("accept"), "application/json");
      return Response.json([{ name: "Mantle of Ra" }]);
    }) as typeof fetch,
  );
  const url = new URL(requested);
  assert.equal(url.origin, "https://rovlab.app");
  assert.equal(url.pathname, "/api/sb");
  assert.equal(url.searchParams.get("t"), "items");
  assert.equal(url.searchParams.get("q"), "select=name%2Cname_th%2Cstats%2Cpassive&limit=500");
  assert.deepEqual(rows, [{ name: "Mantle of Ra" }]);
});

test("rejects non-OK Proxy responses instead of silently reading Supabase directly", async () => {
  await assert.rejects(
    () => loadProxyRows("https://rovlab.app/api/sb", "items", "select=name",
      (async () => new Response("not allowed", { status: 403 })) as typeof fetch),
    /proxy_items_403/,
  );
});

test("rejects unexpected non-array Proxy payloads", async () => {
  await assert.rejects(
    () => loadProxyRows("https://rovlab.app/api/sb", "items", "select=name",
      (async () => Response.json({ data: [] })) as typeof fetch),
    /proxy_items_invalid_response/,
  );
});
