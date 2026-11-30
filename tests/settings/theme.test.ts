import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// Spec §6: mode system | dark | light under rovlab:settings:theme-mode, default system; the boot script and the app agree.

type Store = Map<string, string> | "blocked";
function fakeEnv(store: Store, prefersLight: boolean) {
  const attrs: Record<string, string> = {};
  const classes = new Set<string>();
  const style: Record<string, string> = {};
  const meta = { content: "#0A0B0E" };
  const listeners: Array<(e: { matches: boolean }) => void> = [];
  const storage = {
    getItem(k: string) { if (store === "blocked") throw new Error("blocked"); return store.get(k) ?? null; },
    setItem(k: string, v: string) { if (store === "blocked") throw new Error("blocked"); store.set(k, v); },
    removeItem(k: string) { if (store === "blocked") throw new Error("blocked"); store.delete(k); },
  };
  const mql = { matches: prefersLight, addEventListener: (_: string, fn: (e: { matches: boolean }) => void) => listeners.push(fn), removeEventListener() {} };
  const documentElement = {
    dataset: attrs,
    classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c), toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)) },
    style,
  };
  const document = { documentElement, querySelector: (sel: string) => (sel === 'meta[name="theme-color"]' ? meta : null) };
  const window = {
    localStorage: storage,
    matchMedia: (q: string) => { assert.equal(q, "(prefers-color-scheme: light)"); return mql; },
    dispatchEvent() { return true; }, addEventListener() {}, removeEventListener() {},
  };
  return { window, document, attrs, classes, style, meta, mql, listeners, localStorage: storage };
}
function state(env: ReturnType<typeof fakeEnv>) {
  return { theme: env.attrs.theme, dark: env.classes.has("dark"), scheme: env.style.colorScheme, meta: env.meta.content };
}

const mod = await import("../../src/features/settings/preferences.ts");
const { resolveTheme, readThemeMode, themeColor, THEME_MODE_KEY } = mod;

let g: ReturnType<typeof fakeEnv>;
function install(store: Store, prefersLight: boolean) {
  g = fakeEnv(store, prefersLight);
  Object.assign(globalThis, { window: g.window, document: g.document, localStorage: g.localStorage });
}
beforeEach(() => install(new Map(), false));

test("resolveTheme: dark and light win, system follows the device", () => {
  assert.equal(resolveTheme("dark", true), "dark");
  assert.equal(resolveTheme("light", false), "light");
  assert.equal(resolveTheme("system", true), "light");
  assert.equal(resolveTheme("system", false), "dark");
});

test("readThemeMode: system by default, for bad values, when storage is blocked, and ignores the old dark lock key", () => {
  assert.equal(THEME_MODE_KEY, "rovlab:settings:theme-mode");
  assert.equal(readThemeMode(), "system");
  install(new Map([["rovlab:settings:theme", "dark"]]), true);
  assert.equal(readThemeMode(), "system", "the old key was written for everyone by the dark lock");
  install(new Map([[THEME_MODE_KEY, "light"]]), false);
  assert.equal(readThemeMode(), "light");
  install(new Map([[THEME_MODE_KEY, "sepia"]]), false);
  assert.equal(readThemeMode(), "system");
  install("blocked", true);
  assert.equal(readThemeMode(), "system");
});

test("themeColor matches the page background of each theme", () => {
  assert.equal(themeColor("dark"), "#0A0B0E");
  assert.equal(themeColor("light"), "#F2F4F7");
});

test("setThemeMode saves and applies at once; system follows OS changes, a fixed choice does not", () => {
  const store = new Map<string, string>();
  install(store, false);
  mod.syncThemePreference();
  assert.deepEqual(state(g), { theme: "dark", dark: true, scheme: "dark", meta: "#0A0B0E" });
  for (const fn of g.listeners) fn({ matches: true });
  assert.equal(g.attrs.theme, "light", "system follows the OS while the page is open");
  assert.equal(g.classes.has("dark"), false);
  mod.setThemeMode("dark");
  assert.equal(store.get(THEME_MODE_KEY), "dark");
  assert.equal(g.attrs.theme, "dark");
  for (const fn of g.listeners) fn({ matches: true });
  assert.equal(g.attrs.theme, "dark", "a fixed choice ignores the OS");
  mod.setThemeMode("light");
  assert.deepEqual(state(g), { theme: "light", dark: false, scheme: "light", meta: "#F2F4F7" });
});

test("resetSettings goes back to system and removes both theme keys", () => {
  const store = new Map([[THEME_MODE_KEY, "light"], ["rovlab:settings:theme", "dark"]]);
  install(store, false);
  mod.resetSettings();
  assert.equal(store.has(THEME_MODE_KEY), false);
  assert.equal(store.has("rovlab:settings:theme"), false);
  assert.equal(g.attrs.theme, "dark");
});

test("the index.html boot script sets the same theme as the app for every saved mode and device setting", () => {
  const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  const script = html.match(/<script>\s*(\(function \(\) \{[\s\S]*?\}\)\(\);)\s*<\/script>/)?.[1];
  assert.ok(script, "inline boot script");
  assert.ok(!/setItem/.test(script!), "the boot script no longer writes a theme key");
  const cases: Array<[Store, boolean]> = [];
  for (const saved of [undefined, "system", "dark", "light", "junk"]) for (const light of [false, true]) {
    cases.push([saved === undefined ? new Map() : new Map([[THEME_MODE_KEY, saved]]), light]);
  }
  cases.push(["blocked", true], ["blocked", false]);
  for (const [store, light] of cases) {
    const boot = fakeEnv(store === "blocked" ? "blocked" : new Map(store), light);
    vm.runInNewContext(script!, { window: boot.window, document: boot.document, localStorage: boot.localStorage });
    install(store === "blocked" ? "blocked" : new Map(store), light);
    mod.syncThemePreference();
    assert.deepEqual(state(boot), state(g), `${store === "blocked" ? "blocked" : JSON.stringify([...store])} prefersLight=${light}`);
  }
});

test("the boot <style> doesn't pin body text white (unlayered CSS beats Tailwind's layered body color)", () => {
  const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  const style = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? "";
  assert.doesNotMatch(style, /\bbody\b[^{]*\{[^}]*\bcolor\s*:/, "body color comes from the theme tokens (text-text)");
  assert.match(style, /html\{[^}]*background:#0a0b0e;color:#f2f3f5/);
  assert.match(style, /html\[data-theme="light"\]\{[^}]*background:#f2f4f7;color:#111318/);
});
