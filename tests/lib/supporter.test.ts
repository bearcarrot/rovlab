import { test } from "node:test";
import assert from "node:assert/strict";
import { readSupporterFlag } from "../../src/lib/supporter.ts";

test("readSupporterFlag is true only for the boolean true the RPCs return", () => {
  assert.equal(readSupporterFlag(true), true);
  for (const v of [false, "true", 1, null, undefined, {}, []]) assert.equal(readSupporterFlag(v), false, String(v));
});
