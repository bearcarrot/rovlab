import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { scanRepo } from "./scan.ts";
import { MIGRATED } from "./migrated.ts";

// Run: node --experimental-strip-types --test tests/i18n/coverage.test.ts
// Missing English for an area: node --experimental-strip-types scripts/i18n-report.ts <path prefix>

const root = fileURLToPath(new URL("../../", import.meta.url));
const repo = await scanRepo(root);
const migrated = (f: string) => MIGRATED.some((p) => f.startsWith(p));
const list = (items: string[]) => `${items.length} problem(s):\n${items.slice(0, 40).join("\n")}${items.length > 40 ? "\n…" : ""}`;

test("migrated files have no raw Thai UI (JSX text, Thai attributes, Thai template literals, module-scope t())", () => {
  const bad: string[] = [];
  for (const [file, scan] of repo.scans) {
    if (!migrated(file)) continue;
    for (const s of scan.strings) if (s.kind === "jsx-text" || s.kind === "jsx-attr" || s.kind === "template") bad.push(`${file}:${s.line} [${s.kind}] ${s.key}`);
    for (const line of scan.moduleScopeT) bad.push(`${file}:${line} t() at module scope`);
  }
  assert.deepEqual(bad, [], list(bad));
});

test("every Thai string in migrated files has English in its pack (or the shell pack)", (t) => {
  const bad: string[] = [];
  let unreached = 0;
  for (const [file, scan] of repo.scans) {
    if (!migrated(file)) continue;
    const owner = repo.owners.get(file);
    if (!owner) {
      if (scan.strings.length) unreached++;
      continue;
    }
    for (const s of scan.strings) if (s.kind !== "template" && !repo.hasEnglish(s.key, owner)) bad.push(`${file}:${s.line} → ${repo.targetPack(s.key)}: ${s.key}`);
  }
  if (unreached) t.diagnostic(`${unreached} migrated file(s) with Thai are not reachable from the app and were skipped`);
  assert.deepEqual(bad, [], list(bad));
});

test("no stale English entries (every key still appears in the source)", () => {
  const bad: string[] = [];
  for (const [pack, entries] of repo.packs) for (const key of Object.keys(entries)) if (!repo.usedBy.has(key)) bad.push(`${pack}: ${key}`);
  assert.deepEqual(bad, [], list(bad));
});

test("entries sit in the right pack (shared strings in shell)", () => {
  const bad: string[] = [];
  for (const [pack, entries] of repo.packs) {
    if (pack === "shell") continue;
    for (const key of Object.keys(entries)) {
      const target = repo.targetPack(key);
      if (target !== pack) bad.push(`${key}: in ${pack}, belongs in ${target}`);
    }
  }
  assert.deepEqual(bad, [], list(bad));
});

test("no key is in two packs", () => {
  const seen = new Map<string, string>();
  const bad: string[] = [];
  for (const [pack, entries] of repo.packs) for (const key of Object.keys(entries)) {
    const other = seen.get(key);
    if (other) bad.push(`${key}: ${other} and ${pack}`);
    else seen.set(key, pack);
  }
  assert.deepEqual(bad, [], list(bad));
});
