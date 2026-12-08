import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// #538: tapping @handle copies "@handle" (unchanged) and the success toast says "คัดลอกชื่อผู้ใช้แล้ว".
// Source-level check on both pages that have copyHandle(), plus the English pack entry.

const read = (rel: string) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), "utf8");
const PAGES = ["src/pages/PlayerProfile.tsx", "src/pages/Profile.tsx"];

for (const page of PAGES) {
  test(`${page}: copies @handle and confirms with the username wording`, () => {
    const src = read(page);
    assert.match(src, /writeText\(`@\$\{[\w.]*handle\}`\)/, "the clipboard value stays @handle");
    assert.ok(src.includes('toast.success(t("คัดลอกชื่อผู้ใช้แล้ว"))'), "success toast uses the new wording");
    assert.ok(!src.includes("คัดลอก @handle แล้ว"), "old technical wording is gone");
    assert.ok(src.includes('toast.error(t("คัดลอก handle ไม่สำเร็จ"))'), "a failed copy still shows an error toast");
  });
}

test("English pack has the new key and no stale @handle key", () => {
  const pack = read("src/i18n/en/profile.ts");
  assert.ok(pack.includes('"คัดลอกชื่อผู้ใช้แล้ว": "Username copied"'));
  assert.ok(!pack.includes("คัดลอก @handle แล้ว"));
});
