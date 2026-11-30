import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The offline page follows the app theme (saved System / Dark / Light, else the device), with the app's own colors.
// It cannot load the app CSS, so it carries the token values itself; this test keeps them in step with src/index.css.
const offline = readFileSync("public/offline.html", "utf8");
const index = readFileSync("index.html", "utf8");
const css = readFileSync("src/index.css", "utf8");

const script = (html: string) => html.match(/<script>([\s\S]*?)<\/script>/)?.[1];

function vars(source: string, selector: string): Record<string, string> {
  const start = source.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} block`);
  const body = source.slice(start, source.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}
const hex = (rgb: string) => "#" + rgb.split(/\s+/).map((n) => Number(n).toString(16).padStart(2, "0")).join("");

const NAMES = ["--bg", "--bg-surface", "--bg-raised", "--border", "--text", "--text-muted", "--text-faint", "--accent", "--accent-fg"];

test("the offline page runs the same theme script as index.html, after the theme-color meta it updates", () => {
  const body = script(offline);
  assert.ok(body, "offline page has the theme script");
  assert.equal(body, script(index), "byte-identical, so the CSP hash for index.html covers it");
  assert.equal([...offline.matchAll(/<script\b/g)].length, 2, "theme script first, then the language script (tests/pwa/offlineLang.test.ts)");
  assert.ok(offline.indexOf('name="theme-color"') < offline.indexOf("<script>"));
});

test("offline colors are the app's tokens: dark by default, light under [data-theme=light]", () => {
  const dark = vars(offline, ":root");
  const light = vars(offline, ':root[data-theme="light"]');
  const appDark = vars(css, ":root");
  const appLight = vars(css, '[data-theme="light"]');
  for (const name of NAMES) {
    assert.equal(dark[name], hex(appDark[name]), `dark ${name}`);
    assert.equal(light[name], hex(appLight[name]), `light ${name}`);
  }
  assert.equal(dark["--shadow-card"], appDark["--shadow-card"]);
  assert.equal(light["--shadow-card"], appLight["--shadow-card"]);
});

test("offline rules take every color from those variables (no hex outside the two blocks)", () => {
  const style = offline.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? "";
  const rules = style.slice(style.indexOf(':root[data-theme="light"]')).replace(/:root\[data-theme="light"\] \{[^}]*\}/, "");
  assert.doesNotMatch(rules, /#[0-9a-fA-F]{3,6}\b/);
});
