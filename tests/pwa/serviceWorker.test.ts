import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// Run: node --experimental-strip-types --test tests/pwa/serviceWorker.test.ts
// Loads public/sw.js in a sandbox with fake caches/fetch and drives its install / activate / fetch handlers.

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const SW_SOURCE = read("public/sw.js");

type Handler = (event: Record<string, unknown>) => void;

type FakeClient = { url: string; messages: unknown[]; navigated: string[]; focus: () => Promise<unknown>; navigate: (u: string) => Promise<unknown>; postMessage: (m: unknown) => void };

function fakeClient(url: string, opts: { navigateFails?: boolean } = {}): FakeClient {
  const c: FakeClient = {
    url,
    messages: [],
    navigated: [],
    focus: async () => c,
    navigate: async (u: string) => {
      if (opts.navigateFails) throw new TypeError("not controlled");
      c.navigated.push(u);
      return c;
    },
    postMessage: (m: unknown) => void c.messages.push(m),
  };
  return c;
}

function loadWorker(opts: { fetch: (req: unknown) => Promise<unknown>; preload?: Promise<unknown>; windows?: FakeClient[] }) {
  const handlers: Record<string, Handler> = {};
  const stores = new Map<string, Map<string, unknown>>();
  const calls = { claim: 0, skipWaiting: 0, preloadEnabled: 0, deleted: [] as string[], fetched: [] as unknown[] };
  const caches = {
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name)!;
      return {
        add: async (req: { url: string }) => {
          store.set(req.url, { offlineFor: req.url });
        },
        put: async () => {
          throw new Error("sw.js must not cache runtime responses");
        },
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => {
      calls.deleted.push(name);
      return stores.delete(name);
    },
    match: async (url: string) => {
      for (const store of stores.values()) if (store.has(url)) return store.get(url);
      return undefined;
    },
  };
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  const opened: string[] = [];
  const windows: FakeClient[] = opts.windows ?? [];
  const self = {
    location: { origin: "https://rovlab.app" },
    addEventListener: (type: string, fn: Handler) => (handlers[type] = fn),
    skipWaiting: async () => void calls.skipWaiting++,
    clients: {
      claim: async () => void calls.claim++,
      matchAll: async () => windows,
      openWindow: async (url: string) => void opened.push(url),
    },
    registration: {
      navigationPreload: { enable: async () => void calls.preloadEnabled++ },
      showNotification: async (title: string, options: Record<string, unknown>) => void shown.push({ title, options }),
    },
  };
  class FakeRequest {
    url: string;
    cache?: string;
    constructor(url: string, init?: { cache?: string }) {
      this.url = url;
      this.cache = init?.cache;
    }
  }
  const sandbox = {
    self,
    caches,
    Request: FakeRequest,
    Response: { error: () => ({ type: "error" }) },
    fetch: (req: unknown) => {
      calls.fetched.push(req);
      return opts.fetch(req);
    },
  };
  vm.runInNewContext(SW_SOURCE, { ...sandbox, URL }, { filename: "sw.js" });
  return { handlers, stores, calls, shown, opened };
}

async function dispatch(handlers: Record<string, Handler>, type: string, extra: Record<string, unknown> = {}) {
  let waited: Promise<unknown> | undefined;
  let responded: Promise<unknown> | undefined;
  handlers[type]({
    ...extra,
    waitUntil: (p: Promise<unknown>) => (waited = p),
    respondWith: (p: Promise<unknown>) => (responded = p),
  });
  if (waited) await waited;
  return responded;
}

test("install caches only the offline page, fresh from the network, then activates without waiting", async () => {
  const sw = loadWorker({ fetch: async () => ({}) });
  await dispatch(sw.handlers, "install");
  assert.deepEqual([...sw.stores.keys()], ["rovlab-offline-v4"]);
  const store = sw.stores.get("rovlab-offline-v4")!;
  assert.deepEqual([...store.keys()], ["/offline.html"]);
  assert.equal(sw.calls.skipWaiting, 1);
});

test("activate removes old rovlab caches only, enables navigation preload and claims open pages", async () => {
  const sw = loadWorker({ fetch: async () => ({}) });
  await dispatch(sw.handlers, "install");
  // seed the previous version (what installed users have) and an unrelated cache
  sw.stores.set("rovlab-offline-v3", new Map());
  sw.stores.set("someone-else", new Map());
  await dispatch(sw.handlers, "activate");
  assert.deepEqual(sw.calls.deleted, ["rovlab-offline-v3"]);
  assert.equal(sw.calls.preloadEnabled, 1);
  assert.equal(sw.calls.claim, 1);
});

test("non-navigation requests (JS, images, API, Supabase, R2) are left to the browser", async () => {
  const sw = loadWorker({ fetch: async () => ({ ok: true }) });
  for (const request of [
    { mode: "cors", method: "GET", url: "https://rovlab.app/assets/index-abc.js" },
    { mode: "no-cors", method: "GET", url: "https://assets.rovlab.app/heroes/x.webp" },
    { mode: "cors", method: "GET", url: "https://rovlab.app/api/sb?t=heroes" },
    { mode: "cors", method: "POST", url: "https://mttcdaiwuasnkqlxbeqs.supabase.co/rest/v1/rpc/x" },
  ]) {
    const responded = await dispatch(sw.handlers, "fetch", { request });
    assert.equal(responded, undefined, request.url);
  }
  assert.equal(sw.calls.fetched.length, 0);
});

test("navigation uses the preloaded response when there is one", async () => {
  const preloaded = { from: "preload" };
  const sw = loadWorker({ fetch: async () => ({ from: "fetch" }) });
  const res = await dispatch(sw.handlers, "fetch", {
    request: { mode: "navigate", method: "GET", url: "https://rovlab.app/tier-list" },
    preloadResponse: Promise.resolve(preloaded),
  });
  assert.equal(res, preloaded);
  assert.equal(sw.calls.fetched.length, 0);
});

test("navigation goes to the network when there is no preload", async () => {
  const sw = loadWorker({ fetch: async () => ({ from: "fetch" }) });
  const res = await dispatch(sw.handlers, "fetch", {
    request: { mode: "navigate", method: "GET", url: "https://rovlab.app/heroes" },
    preloadResponse: Promise.resolve(undefined),
  });
  assert.deepEqual(res, { from: "fetch" });
});

test("offline navigation shows the cached offline page", async () => {
  const sw = loadWorker({ fetch: async () => Promise.reject(new TypeError("Failed to fetch")) });
  await dispatch(sw.handlers, "install");
  const res = await dispatch(sw.handlers, "fetch", {
    request: { mode: "navigate", method: "GET", url: "https://rovlab.app/draft" },
    preloadResponse: Promise.reject(new TypeError("Failed to fetch")),
  });
  assert.deepEqual(res, { offlineFor: "/offline.html" });
});

test("offline page is self-contained: only the theme script (covered by the CSP hash) and no external files", () => {
  const html = read("public/offline.html");
  // the one script is index.html's theme script, byte for byte (tests/pwa/offlineTheme.test.ts, tests/security/csp.test.ts)
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc=/i);
  assert.doesNotMatch(html, /\son[a-z]+=/i, "no inline event handlers");
  assert.doesNotMatch(html, /<(link|img)\b[^>]*(href|src)=/i, "no files that may not load offline");
  assert.match(html, /lang="th"/);
});

test("offline page shows the WiFi-off icon inline and decorative, with a 44px retry link", () => {
  const html = read("public/offline.html");
  const svg = html.match(/<svg\b[^>]*>[\s\S]*?<\/svg>/i)?.[0] ?? "";
  assert.ok(svg, "inline svg icon");
  assert.match(svg, /aria-hidden="true"/);
  assert.match(svg, /d="m2 2 20 20"/, "Lucide wifi-off slash");
  assert.match(html, /<a class="retry" href=""><span data-th>ลองอีกครั้ง<\/span><span data-en lang="en">Try again<\/span><\/a>/);
  assert.match(html, /min-height: 44px/);
  assert.match(html, /prefers-reduced-motion/);
});

// offline.html is cached at install under VERSION, so an edit without a VERSION bump never reaches
// people who already have the worker. Editing offline.html: bump VERSION in public/sw.js and record the new hash here.
const OFFLINE_HTML_SHA256: Record<string, string> = {
  v2: "44161cd3a2ca419b1ac03022016d89a9783178eca3fb2951315f7ae3cf7345de",
  v3: "9d3f4b3aee7ab0d46fe7ec2fb80fa84b9149d67573de739ef5a379492d1ef19e",
  v4: "9d3f4b3aee7ab0d46fe7ec2fb80fa84b9149d67573de739ef5a379492d1ef19e", // Web Push handlers; offline.html unchanged
};

test("offline.html changes come with a sw.js VERSION bump", async () => {
  const { createHash } = await import("node:crypto");
  const version = SW_SOURCE.match(/const VERSION = "([^"]+)"/)?.[1] ?? "";
  const hash = createHash("sha256").update(read("public/offline.html")).digest("hex");
  assert.equal(hash, OFFLINE_HTML_SHA256[version], `offline.html changed under VERSION ${version}: bump VERSION and record ${hash}`);
});

test("sw.js and offline.html are served fresh (no-store rule) and never as immutable assets", () => {
  const vercel = JSON.parse(read("vercel.json")) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
  const toRe = (source: string) => new RegExp("^" + source + "$");
  for (const path of ["/sw.js", "/offline.html"]) {
    const rules = vercel.headers.filter((h) => toRe(h.source).test(path));
    const cache = rules.flatMap((r) => r.headers).filter((h) => h.key === "Cache-Control").map((h) => h.value);
    assert.ok(cache.length > 0, `${path} has a Cache-Control rule`);
    assert.match(cache[cache.length - 1], /no-store|no-cache/, path);
    assert.ok(!cache.some((v) => /immutable/.test(v)), `${path} must not be immutable`);
  }
});

test("the app registers the worker through the shared module with a kill switch", () => {
  assert.match(read("src/main.tsx"), /registerServiceWorker\(\);/);
  const reg = read("src/features/pwa/registerServiceWorker.ts");
  assert.match(reg, /VITE_DISABLE_SW === "1"/);
  assert.match(reg, /unregister\(\)/);
  assert.match(reg, /register\("\/sw\.js", \{ scope: "\/" \}\)/);
  assert.match(reg, /import\.meta\.env\.PROD/);
});

test("manifest is ready for install prompts and app shortcuts", () => {
  const manifest = JSON.parse(read("public/manifest.webmanifest")) as Record<string, unknown> & {
    shortcuts: { url: string; icons: { src: string }[] }[];
    icons: { purpose: string }[];
  };
  assert.equal(manifest.id, "/");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.theme_color, "#0a0b0e");
  assert.ok(manifest.icons.some((i) => i.purpose === "maskable"));
  assert.ok(manifest.shortcuts.length >= 1 && manifest.shortcuts.length <= 4);
  for (const s of manifest.shortcuts) {
    assert.match(s.url, /^\/[a-z-]+$/);
    assert.ok(s.icons.every((i) => i.src.startsWith("/v1/")));
  }
});

// objects made inside the vm sandbox have that realm's prototypes
const plain = (v: unknown) => JSON.parse(JSON.stringify(v));

const pushEvent = (payload: unknown) => ({
  data: { json: () => (typeof payload === "string" ? JSON.parse(payload) : payload) },
});

test("push shows the notification with a same-origin link and tells open tabs to re-count", async () => {
  const tab = fakeClient("https://rovlab.app/tier-list");
  const sw = loadWorker({ fetch: async () => ({}), windows: [tab] });
  await dispatch(sw.handlers, "push", pushEvent({ title: "A ตอบกลับคอมเมนต์ของคุณ", body: "ดีมาก", url: "/heroes/valhein?c=1", tag: "comment-1" }));
  assert.equal(sw.shown.length, 1);
  assert.equal(sw.shown[0].title, "A ตอบกลับคอมเมนต์ของคุณ");
  assert.deepEqual(plain(sw.shown[0].options), { body: "ดีมาก", icon: "/v1/icon-192.png", tag: "comment-1", data: { url: "/heroes/valhein?c=1" } });
  assert.deepEqual(plain(tab.messages), [{ type: "rovlab:push" }]);
});

test("push never carries a link out of the site, and survives a broken payload", async () => {
  for (const url of ["https://evil.com/x", "//evil.com/x", "/\\evil.com", "javascript:alert(1)", "/a b", 42]) {
    const sw = loadWorker({ fetch: async () => ({}) });
    await dispatch(sw.handlers, "push", pushEvent({ title: "x", url }));
    assert.deepEqual(plain(sw.shown[0].options.data), { url: "/notifications" }, String(url));
  }
  const sw = loadWorker({ fetch: async () => ({}) });
  await dispatch(sw.handlers, "push", { data: { json: () => { throw new SyntaxError("bad"); } } });
  assert.equal(sw.shown[0].title, "RoV LAB");
});

test("clicking a notification reuses an open tab, or opens one", async () => {
  const tab = fakeClient("https://rovlab.app/");
  const sw = loadWorker({ fetch: async () => ({}), windows: [fakeClient("https://other.site/"), tab] });
  const notification = { close: () => {}, data: { url: "/notifications" } };
  await dispatch(sw.handlers, "notificationclick", { notification });
  assert.deepEqual(tab.navigated, ["https://rovlab.app/notifications"]);
  assert.deepEqual(sw.opened, []);

  const stuck = loadWorker({ fetch: async () => ({}), windows: [fakeClient("https://rovlab.app/", { navigateFails: true })] });
  await dispatch(stuck.handlers, "notificationclick", { notification: { close: () => {}, data: { url: "//evil.com" } } });
  assert.deepEqual(stuck.opened, ["https://rovlab.app/notifications"]);

  const none = loadWorker({ fetch: async () => ({}) });
  await dispatch(none.handlers, "notificationclick", { notification: { close: () => {}, data: { url: "/heroes/a?c=1" } } });
  assert.deepEqual(none.opened, ["https://rovlab.app/heroes/a?c=1"]);
});
