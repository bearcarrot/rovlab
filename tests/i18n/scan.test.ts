import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { inScope, packOwners, scanFile } from "./scan.ts";

// Run: node --experimental-strip-types --test tests/i18n/scan.test.ts

const fixture = fileURLToPath(new URL("./fixtures/strings.tsx", import.meta.url));
const { strings, moduleScopeT } = scanFile("fixture.tsx", readFileSync(fixture, "utf8"));
const byKey = new Map(strings.map((s) => [s.key, s.kind]));

test("JSX text, attributes, templates and t() keys are classified", () => {
  assert.equal(byKey.get("สวัสดี"), "jsx-text");
  assert.equal(byKey.get("เปิดเมนู"), "jsx-attr");
  assert.equal(byKey.get("เอา {0} ออก"), "template");
  assert.equal(byKey.get("total::ทั้งหมด"), "t-arg");
  assert.equal(byKey.get("ปิด"), "t-arg");
  assert.equal(byKey.get("ปุ่ม"), "t-arg", "tr is the alias used where a file already binds t");
  assert.equal(byKey.get("ข้อมูล"), "literal");
});

test("i18n-ignore lines are skipped", () => {
  assert.equal(byKey.has("ข้ามไป"), false);
});

test("t() at module scope is reported by line; t() inside components is not", () => {
  assert.deepEqual(moduleScopeT, [3]);
});

test("pack owners: first-render files go to shell, files shared only by lazy routes to common, single-route files to their pack", () => {
  const root = fileURLToPath(new URL("./fixtures/graph/", import.meta.url));
  const owners = packOwners(root, { app: "App.tsx", main: "main.tsx" });
  assert.equal(owners.get("main.tsx"), "shell");
  assert.equal(owners.get("App.tsx"), "shell");
  assert.equal(owners.get("a.ts"), "shell");
  assert.equal(owners.get("b.ts"), "common", "shared by r1 and r2 only");
  assert.equal(owners.get("c.ts"), "p1");
  assert.equal(owners.get("r1.tsx"), "p1");
  assert.equal(owners.get("r2.tsx"), "p2");
  assert.equal(owners.has("adm.tsx"), false, "a route with no pack is not owned");
});

test("scope excludes admin, mock data, i18n and type declarations", () => {
  assert.equal(inScope("src/pages/Heroes.tsx"), true);
  assert.equal(inScope("src/features/draft/ai.ts"), true);
  for (const p of ["src/pages/AdminHub.tsx", "src/features/admin/AdminEditor.tsx", "src/data/items.mock.ts", "src/i18n/en/shell.ts", "src/vite-env.d.ts", "tests/x.ts"]) {
    assert.equal(inScope(p), false, p);
  }
});
