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
  assert.doesNotMatch(css, /\[data-theme="dark"\] \.icon-mono \{/, "plain icons stay white on dark");
});

test("on a gold fill (selected chip, profile lane badge) the icon takes the fill's text color in both themes", () => {
  // accent-fg is dark ink on dark and white on light, so the icon is forced to the same
  assert.equal(DARK["--accent-fg"], "#0A0B0E");
  assert.equal(LIGHT["--accent-fg"], "#FFFFFF");
  assert.match(css, /\[data-theme="dark"\] \.icon-mono\.icon-on-accent \{\s*filter: brightness\(0\);\s*\}/);
  assert.match(css, /\[data-theme="light"\] \.icon-mono\.icon-on-accent \{\s*filter: brightness\(0\) invert\(1\);\s*\}/);
  const src = (f: string) => readFileSync(new URL(`../../src/${f}`, import.meta.url), "utf8");
  assert.match(src("components/ui/filter-chip.tsx"), /className=\{active \? "icon-on-accent" : undefined\}/);
  assert.match(src("features/profile/LaneChips.tsx"), /bg-accent[^\n]*\n\s*<span className="flex h-5 w-5 shrink-0 items-center justify-center">\s*<FilterIcon [^\n]*className="h-5 w-5 icon-on-accent"/);
});

test("the sheen token is white in dark and ink in light (for faint highlights and hairlines)", () => {
  assert.equal(hex(block(":root")["--sheen"]), "#FFFFFF");
  assert.equal(hex(block('[data-theme="light"]')["--sheen"]), "#111318");
  assert.match(tw, /sheen:\s*"rgb\(var\(--sheen\) \/ <alpha-value>\)"/);
});

test("data colors used as text get a darker ink in light", () => {
  // Effect tags take any admin color: in light the text is mixed with ink so pale tags stay readable.
  const tag = readFileSync(new URL("../../src/components/EffectTagList.tsx", import.meta.url), "utf8");
  assert.match(tag, /"effect-tag /);
  assert.match(tag, /"--tag": color/);
  assert.match(css, /\[data-theme="light"\] \.effect-tag \{\s*color: color-mix\(in srgb, var\(--tag\) 50%, #111318\) !important;\s*\}/);
  for (const c of ["#ef4444", "#3b82f6", "#94a3b8", "#a855f7", "#f97316", "#eab308", "#22c55e"]) {
    const mixed = tint(c.toUpperCase(), "#111318", 0.5);
    assert.ok(ratio(mixed, "#FFFFFF") >= 4.5 && ratio(mixed, tint(c.toUpperCase(), "#FFFFFF", 0.15)) >= 4.5, `${c} → ${mixed}`);
  }
  // Tier orange / blue as text (rework label, matchup compare) use the darker shade in light.
  assert.match(css, /\[data-theme="light"\] \.text-tier-s \{\s*color: #C2410C;\s*\}/);
  assert.match(css, /\[data-theme="light"\] \.text-tier-c \{\s*color: #1D4ED8;\s*\}/);
  const balance = readFileSync(new URL("../../src/features/balance/BalanceIcon.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(balance, /style=\{\{ color: BALANCE_ORANGE \}\}/, "rework icon uses text-tier-s so light can darken it");
});

test("Home's gold text, gold buttons and glow tiles have light versions that stay readable", () => {
  const rule = (sel: string) => {
    const i = css.indexOf(`[data-theme="light"] ${sel} {`);
    assert.ok(i >= 0, `light rule for ${sel}`);
    return css.slice(i, css.indexOf("}", i));
  };
  const stops = (s: string) => [...s.matchAll(/#[0-9A-Fa-f]{6}/g)].map((m) => m[0].toUpperCase());
  for (const c of stops(rule(".home-gold-text"))) assert.ok(ratio(c, LIGHT["--bg-surface"]) >= 3 && ratio(c, LIGHT["--bg"]) >= 3, `gold text stop ${c} (large text, 3:1)`);
  const cta = stops(rule(".home-cta"));
  assert.ok(cta.length >= 2);
  for (const c of cta) assert.ok(ratio("#FFFFFF", c) >= 4.4, `white CTA text on ${c}`);
  assert.match(rule(".home-glow-tile"), /color: color-mix\(in srgb, rgb\(var\(--glow\)\) 55%, #111318\);/);
});

test("seasonal effects that rely on a dark page have light versions", () => {
  const read = (f: string) => readFileSync(new URL(`../../src/features/seasonal/${f}`, import.meta.url), "utf8");
  assert.match(read("christmas.css"), /\[data-theme="light"\] \.xmas-snow \{[^}]*filter: brightness\(0\.55\)/, "white snow turns gray");
  assert.match(read("halloween.css"), /\[data-theme="light"\] \.hw-web \{[^}]*color: #525A68/, "white webs turn gray");
  assert.match(read("new-year.css"), /\[data-theme="light"\] \.new-year-countdown,\s*\[data-theme="light"\] \.new-year-fireworks \{[^}]*background: rgba\(10, 11, 14, 0\.55\)/, "the show dims the page like night");
});

test("the white Google button gets a border and a soft shadow on the light theme only", () => {
  const btn = readFileSync(new URL("../../src/components/GoogleIdTokenButton.tsx", import.meta.url), "utf8");
  assert.match(btn, /const whiteBtnCls =\s*"google-btn /);
  assert.match(css, /\[data-theme="light"\] \.google-btn \{\s*border-color: rgb\(var\(--border\)\);\s*box-shadow: [^;]+;\s*\}/);
  assert.doesNotMatch(css, /\[data-theme="dark"\] \.google-btn/);
});
