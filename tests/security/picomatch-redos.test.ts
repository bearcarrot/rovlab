import test from "node:test";
import assert from "node:assert/strict";
import picomatch from "../../vendor/picomatch/index.js";

test("literalizes repeated extglobs containing glob stars (GHSA-fc5q-39xc-vjpf)", () => {
  for (const pattern of ["+(*)", "+(*a)", "+(a*)", "*(a*|b)", "+(*)a"]) {
    const matcher = picomatch(pattern);
    assert.equal(matcher(pattern), true, pattern + " should match literally");
    assert.equal(matcher("a".repeat(80) + "!"), false, pattern + " should not match a crafted input");
  }
});

test("preserves safe repeated extglobs", () => {
  assert.equal(picomatch("+(js|jsx)")("jsjsx"), true);
  assert.equal(picomatch("+(foo|foobar)")("foofoobar"), true);
  assert.equal(picomatch("*(f)")("fff"), true);
});
