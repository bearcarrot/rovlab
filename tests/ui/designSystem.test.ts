import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Guards for the rules in docs/Design.md that are cheap to check from source.
const SRC = fileURLToPath(new URL("../../src/", import.meta.url));

async function sources(dir = SRC): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await sources(path)));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path);
  }
  return out;
}

async function scan(re: RegExp): Promise<string[]> {
  const hits: string[] = [];
  for (const file of await sources()) {
    const text = await readFile(file, "utf8");
    if (re.test(text)) hits.push(file.slice(SRC.length));
  }
  return hits;
}

test("the product name is written Coach AI", async () => {
  assert.deepEqual(await scan(/Coach Ai\b/), []);
});

test("confirmations go through the shared dialog, mounted once by AppShell", async () => {
  assert.deepEqual(await scan(/window\.confirm\(/), ["features/community/confirm.tsx"]);
  // confirm.tsx itself only mentions the host in its doc comment.
  assert.deepEqual((await scan(/<ConfirmHost\b/)).filter((f) => f !== "features/community/confirm.tsx"), ["layouts/AppShell.tsx"]);
});

test("Sidebar and MobileDrawer read the one shared menu", async () => {
  for (const file of ["components/layout/Sidebar.tsx", "components/layout/MobileDrawer.tsx"]) {
    const text = await readFile(join(SRC, file), "utf8");
    assert.match(text, /navGroupsFor\(isAdmin\)/, file);
    assert.doesNotMatch(text, /const NAV_GROUPS/, file);
  }
});

test("UI colors come from the design tokens, not raw Tailwind palette colors", async () => {
  const palette = /\b(?:text|bg|border|ring|from|to|via)-(?:red|green|blue|yellow|amber|orange|emerald|sky|rose|purple|violet|teal|lime|pink|indigo|slate|gray|zinc|stone|fuchsia)-\d{2,3}\b/;
  // Coach AI FAB keeps its cyan identity ring; the Google button follows Google's own branding rules.
  const allowed = new Set(["features/coach/CoachFab.tsx", "features/coach/CoachFabLoader.tsx", "components/GoogleIdTokenButton.tsx"]);
  assert.deepEqual((await scan(palette)).filter((f) => !allowed.has(f)), []);
  assert.deepEqual(await scan(/\baccent-\[/), [], "checkboxes use accent-accent");
});

// Light theme (spec docs/superpowers/specs/2026-11-30-light-theme-design.md §7): colors that skip the tokens are allowed
// only in reviewed files, each for one reason. Black scrims and shadows (bg-black/NN, rgba(0,0,0,…)) work in both themes
// and are not counted, nor are faint gold / blue brand glows. Anything else — white text, white sheens, hex, rgb() — needs a reason here or a token.
const REVIEWED_COLOR_FILES: Record<string, string> = {
  // white text or knob on a saturated fill (tier, loss, win, rift, accent): readable in both themes
  "components/ui/badge.tsx": "on-fill", "components/layout/nav.tsx": "on-fill", "components/ui/confirm-dialog.tsx": "on-fill",
  "features/community/confirm.tsx": "on-fill", "features/notifications/NotificationBell.tsx": "on-fill",
  "features/notifications/SwipeToDeleteRow.tsx": "on-fill", "features/draft/TeamSlots.tsx": "on-fill", "pages/Feed.tsx": "on-fill",
  "pages/Notifications.tsx": "on-fill", "pages/BuildDetail.tsx": "on-fill",
  "pages/Settings.tsx": "switch-knob", "features/community/Switch.tsx": "switch-knob", "features/draft/RankPanel.tsx": "switch-knob",
  // brand marks with fixed colors
  "components/GoogleIcon.tsx": "brand", "components/GoogleIdTokenButton.tsx": "brand", "components/VerifiedBadge.tsx": "brand",
  "components/layout/LanguageToggle.tsx": "brand (flags)", "features/profile/ContactAppIcon.tsx": "brand",
  "features/coach/CoachFab.tsx": "brand (Coach art)", "features/coach/CoachFabLoader.tsx": "brand (Coach art)",
  // data colors (enchantment trees, rune colors, neutral tier, balance kinds), not page text
  "features/build/EnchantmentBoard.tsx": "data", "features/build/buildView.tsx": "data", "features/tierlist/LaneGrid.tsx": "data",
  "features/tierlist/MyLaneView.tsx": "data", "features/balance/BalanceIcon.tsx": "data",
  // image-like areas that stay dark in both themes (cover banner, picture-in-picture, video letterbox)
  "features/profile/ProfileHeroHeader.tsx": "image", "features/tierlist/OfficialTierListPiP.tsx": "image", "features/announcements/MediaView.tsx": "image",
  // seasonal effects keep their own palette (checked by eye in both themes)
  "features/seasonal/loy-krathong.css": "seasonal", "features/seasonal/new-year.css": "seasonal",
  "features/seasonal/halloween.css": "seasonal", "features/seasonal/christmas.css": "seasonal",
};

test("light theme: colors outside the tokens only in reviewed files", async () => {
  const raw = /\b(?:text|bg|border|ring|from|to|via|fill|stroke|outline|divide|placeholder|decoration|caret)-(?:white|black)\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![0-9a-fA-F])|rgba?\(\s*\d/;
  // Theme-neutral: black scrims/shadows, and faint gold (accent) / blue (rift) glows.
  const neutral = /\bbg-black\/\d+|rgba\(\s*(?:0\s*,\s*0\s*,\s*0|232\s*,\s*163\s*,\s*61|76\s*,\s*141\s*,\s*255)\s*,[^)]*\)/g;
  const skip = (f: string) => /(^|\/)admin\/|(^|\/)Admin[^/]*$|^i18n\/|^lib\/share-image\/|\.mock\.|^index\.css$/.test(f);
  const files: string[] = [];
  const walk = async (dir: string) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (/\.(tsx|css)$/.test(entry.name)) files.push(path.slice(SRC.length));
    }
  };
  await walk(SRC);
  const bad: string[] = [];
  for (const f of files) {
    if (skip(f) || f in REVIEWED_COLOR_FILES) continue;
    const text = (await readFile(join(SRC, f), "utf8")).replace(neutral, "");
    text.split("\n").forEach((line, i) => { if (raw.test(line)) bad.push(`${f}:${i + 1}: ${line.trim().slice(0, 120)}`); });
  }
  assert.deepEqual(bad, [], `use a token (or the sheen token for white sheens), or add the file with its reason:\n${bad.join("\n")}`);
});
