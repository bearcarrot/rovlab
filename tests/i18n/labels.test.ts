import { test } from "node:test";
import assert from "node:assert/strict";
import shell from "../../src/i18n/en/shell.ts";

// Run: node --experimental-strip-types --test tests/i18n/labels.test.ts

test("bottomNav labels fit: English for the Thai BottomNav labels is at most 10 characters", () => {
  for (const th of ["หน้าแรก", "สถิติ", "เพิ่มเติม"]) {
    const en = shell[th];
    assert.equal(typeof en, "string", th);
    assert.ok((en as string).length <= 10, `${th} → ${en}`);
  }
});
