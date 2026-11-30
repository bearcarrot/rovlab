import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Spec §5: light tokens (palette B) swap in under [data-theme="light"]; dark values stay exactly as they were.
const css = readFileSync(new URL("../../src/index.css", import.meta.url), "utf8");
const tw = readFileSync(new URL("../../tailwind.config.ts", import.meta.url), "utf8");

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} block`);
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}
const hex = (rgb: string) => "#" + rgb.split(/\s+/).map((n) => Number(n).toString(16).padStart(2, "0")).join("").toUpperCase();

const DARK: Record<string, string> = {
  "--bg": "#0A0B0E", "--bg-surface": "#14161B", "--bg-raised": "#1C1F26", "--border": "#262A33", "--text": "#F2F3F5",
  "--text-muted": "#8B909B", "--text-faint": "#7D838F", "--accent": "#E8A33D", "--accent-fg": "#0A0B0E", "--rift": "#4C8DFF",
  "--win": "#3DD68C", "--loss": "#E5484D", "--loss-fg": "#FF8589", "--warn": "#FBBF24",
};
const LIGHT: Record<string, string> = {
  "--bg": "#F2F4F7", "--bg-surface": "#FFFFFF", "--bg-raised": "#EBEEF3", "--border": "#DCE0E6", "--text": "#111318",
  "--text-muted": "#525A68", "--text-faint": "#646A77", "--accent": "#945E0C", "--accent-fg": "#FFFFFF", "--rift": "#205FEB",
  "--win": "#147A3A", "--loss": "#CC2121", "--loss-fg": "#B91C1C", "--warn": "#AB4F09",
};

const lum = (h: string) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const tint = (fg: string, bg: string, a: number) =>
  "#" + [1, 3, 5].map((i) => Math.round(parseInt(fg.slice(i, i + 2), 16) * a + parseInt(bg.slice(i, i + 2), 16) * (1 - a)).toString(16).padStart(2, "0")).join("").toUpperCase();

test("dark tokens are unchanged", () => {
  const root = block(":root");
  for (const [k, v] of Object.entries(DARK)) assert.equal(hex(root[k]), v, k);
});

test("light tokens are palette B and set color-scheme: light", () => {
  const light = block('[data-theme="light"]');
  for (const [k, v] of Object.entries(LIGHT)) assert.equal(hex(light[k]), v, k);
  assert.match(css, /\[data-theme="light"\] \{[^}]*color-scheme: light;/);
});

test("light text colors reach 4.6:1 on every light surface and on their own /10 tint", () => {
  const surfaces = [LIGHT["--bg"], LIGHT["--bg-surface"], LIGHT["--bg-raised"]];
  for (const k of ["--text", "--text-muted", "--text-faint", "--accent", "--rift", "--win", "--warn", "--loss", "--loss-fg"]) {
    for (const s of surfaces) assert.ok(ratio(LIGHT[k], s) >= 4.6, `${k} on ${s}: ${ratio(LIGHT[k], s).toFixed(2)}`);
    assert.ok(ratio(LIGHT[k], tint(LIGHT[k], LIGHT["--bg-surface"], 0.1)) >= 4.6, `${k} on its /10 tint`);
  }
  assert.ok(ratio(LIGHT["--accent-fg"], LIGHT["--accent"]) >= 4.6, "accent-fg on accent");
  assert.ok(ratio(LIGHT["--loss-fg"], tint(LIGHT["--loss"], LIGHT["--bg-surface"], 0.1)) >= 4.6, "loss-fg on loss/10");
});

test("the card shadow is a token with a light value", () => {
  assert.match(tw, /card:\s*"var\(--shadow-card\)"/);
  assert.match(block(":root")["--shadow-card"] ?? "", /rgba\(255,\s*255,\s*255,\s*0\.03\) inset/, "dark keeps today's shadow");
  assert.doesNotMatch(block('[data-theme="light"]')["--shadow-card"] ?? "inset", /inset/);
});

test("Role / Lane icons (FilterIcon) are inverted in the light theme only", () => {
  const icon = readFileSync(new URL("../../src/components/FilterIcon.tsx", import.meta.url), "utf8");
  assert.match(icon, /className=\{cn\("icon-mono /);
  assert.match(css, /\[data-theme="light"\] \.icon-mono \{\s*filter: invert\(1\);\s*\}/);
  assert.doesNotMatch(css, /\[data-theme="dark"\] \.icon-mono/);
});
