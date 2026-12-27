import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { authStorageKey, createThinClient } from "../../src/lib/supabaseClient.ts";

// Run: node --experimental-strip-types --test tests/lib/supabaseClient.test.ts
// The thin client must send exactly what supabase-js createClient() sends, for every call shape the app uses.

const URL_ = "https://mttcdaiwuasnkqlxbeqs.supabase.co";
type Seen = { url: string; method: string; headers: Record<string, string>; body: string | null };

function capture() {
  const seen: Seen[] = [];
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    h.delete("x-client-info"); // library name/version only
    seen.push({
      url: String(input),
      method: init?.method ?? "GET",
      headers: Object.fromEntries([...h.entries()].sort()),
      body: typeof init?.body === "string" ? init.body : null,
    });
    return Response.json([]);
  }) as typeof fetch;
  return { seen, fetchFn };
}

async function drive(client: SupabaseClient) {
  await client.from("heroes").select("id,slug,name").eq("slug", "valhein").order("name");
  await client.from("hero_stats").select("*", { count: "exact", head: true }).in("patch_id", ["a", "b"]);
  await client.from("comments").insert({ body: "x" }).select("id").single();
  await client.rpc("get_push_settings");
  await client.rpc("list_notifications", { p_limit: 20 });
  await client.functions.invoke("push", { method: "GET" });
  await client.functions.invoke("avatar", { body: { action: "remove" } });
}

// Fake credentials, assembled at runtime so the secret scan (gitleaks) does not flag them: a three-segment placeholder whose
// payload is {"role":"anon"} with no real signature, and a made-up new-format key.
const FAKE_LEGACY_JWT = ["eyJhbGciOiJIUzI1NiJ9", "eyJyb2xlIjoiYW5vbiJ9", "sig"].join(".");
const FAKE_PUBLISHABLE = ["sb", "publishable", "abc123"].join("_");

for (const [label, key] of [
  ["legacy JWT anon", FAKE_LEGACY_JWT],
  ["publishable", FAKE_PUBLISHABLE],
] as const) {
  for (const signedIn of [false, true]) {
    test(`same requests as createClient (${label} key, ${signedIn ? "signed in" : "guest"})`, async () => {
      const a = capture();
      const b = capture();
      const full = createClient(URL_, key, { global: { fetch: a.fetchFn }, auth: { autoRefreshToken: false } });
      const thin = createThinClient(URL_, key, { fetch: b.fetchFn });
      await full.auth.stopAutoRefresh();
      await thin.auth.stopAutoRefresh();
      if (signedIn) {
        const session = { data: { session: { access_token: "member-jwt" } }, error: null };
        for (const c of [full, thin]) (c.auth as unknown as { getSession: () => Promise<unknown> }).getSession = async () => session;
      }
      await drive(full);
      await drive(thin);
      assert.equal(b.seen.length, a.seen.length);
      for (let i = 0; i < a.seen.length; i++) assert.deepEqual(b.seen[i], a.seen[i], a.seen[i].url);
      if (key.startsWith("sb_publishable_") && !signedIn) {
        const fn = b.seen.find((s) => s.url.includes("/functions/v1/push"))!;
        assert.equal(fn.headers.authorization, undefined, "a publishable key is never sent as a Bearer token to functions");
      }
    });
  }
}

test("members stay signed in: same auth storage key and auth settings", async () => {
  const full = createClient(URL_, "k", { auth: { autoRefreshToken: false } });
  const thin = createThinClient(URL_, "k");
  await thin.auth.stopAutoRefresh();
  const pick = (c: SupabaseClient) => {
    const a = c.auth as unknown as Record<string, unknown>;
    return { storageKey: a.storageKey, persistSession: a.persistSession, detectSessionInUrl: a.detectSessionInUrl, flowType: a.flowType, url: a.url };
  };
  assert.deepEqual(pick(thin), { ...pick(full), storageKey: "sb-mttcdaiwuasnkqlxbeqs-auth-token" });
  assert.equal(authStorageKey(URL_), "sb-mttcdaiwuasnkqlxbeqs-auth-token");
});

test("the app uses only auth, from, rpc and functions, and loads supabase-js for types only", () => {
  const walk = (dir: string): string[] =>
    readdirSync(new URL(`../../${dir}`, import.meta.url)).flatMap((name) => {
      const p = `${dir}/${name}`;
      return statSync(new URL(`../../${p}`, import.meta.url)).isDirectory() ? walk(p) : /\.tsx?$/.test(p) ? [p] : [];
    });
  for (const file of walk("src")) {
    const src = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /\.(storage|realtime)\.|\.(channel|removeChannel|removeAllChannels|getChannels)\(/, `${file}: not in the thin client`);
    for (const m of src.matchAll(/^import\s+(type\s+)?[^;]*from "@supabase\/supabase-js";/gm)) {
      assert.ok(m[1], `${file}: runtime import of supabase-js would bring Realtime/Storage back into the bundle`);
    }
  }
});


test("Edge Function 401 refreshes the session and retries exactly once", async () => {
  let currentToken = "stale-member-jwt";
  let refreshCalls = 0;
  const requests: string[] = [];
  const fetchFn = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const authorization = new Headers(init?.headers).get("authorization") ?? "";
    requests.push(authorization);
    return requests.length === 1
      ? Response.json({ error: "unauthorized" }, { status: 401 })
      : Response.json({ ok: true });
  }) as typeof fetch;
  const client = createThinClient(URL_, FAKE_PUBLISHABLE, { fetch: fetchFn });
  await client.auth.stopAutoRefresh();
  (client.auth as unknown as { getSession: () => Promise<unknown> }).getSession = async () => ({
    data: { session: { access_token: currentToken, refresh_token: "refresh-token" } },
    error: null,
  });
  (client.auth as unknown as { refreshSession: () => Promise<unknown> }).refreshSession = async () => {
    refreshCalls++;
    currentToken = "fresh-member-jwt";
    return { data: { session: { access_token: currentToken } }, error: null };
  };

  const { data, error } = await client.functions.invoke("avatar", { body: { action: "remove" } });
  assert.equal(error, null);
  assert.deepEqual(data, { ok: true });
  assert.equal(refreshCalls, 1);
  assert.deepEqual(requests, ["Bearer stale-member-jwt", "Bearer fresh-member-jwt"]);
});

test("Edge Function 401 does not retry more than once", async () => {
  let requests = 0;
  let refreshCalls = 0;
  const fetchFn = (async () => {
    requests++;
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }) as typeof fetch;
  const client = createThinClient(URL_, FAKE_PUBLISHABLE, { fetch: fetchFn });
  await client.auth.stopAutoRefresh();
  (client.auth as unknown as { getSession: () => Promise<unknown> }).getSession = async () => ({
    data: { session: { access_token: "stale-member-jwt", refresh_token: "refresh-token" } },
    error: null,
  });
  (client.auth as unknown as { refreshSession: () => Promise<unknown> }).refreshSession = async () => {
    refreshCalls++;
    return { data: { session: { access_token: "fresh-member-jwt" } }, error: null };
  };

  const { error } = await client.functions.invoke("avatar", { body: { action: "remove" } });
  assert.ok(error);
  assert.equal(requests, 2);
  assert.equal(refreshCalls, 1);
});
