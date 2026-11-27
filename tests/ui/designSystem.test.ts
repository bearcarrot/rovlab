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
