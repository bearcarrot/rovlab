import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FOOTER_H, GAP, H, HEADER_H, LABEL_W, PAD, W, layout, tierListHeight,
} from "../../src/lib/share-image/templates/tierLayout.ts";
import { readableTextColor } from "../../src/lib/readableText.ts";

const rows = (...counts: number[]) => counts.map((n) => ({ heroes: Array.from({ length: n }, (_, i) => i) }));
const total = (p: ReturnType<typeof layout>) =>
  p.heights.reduce((a, b) => a + b, 0) + p.rowGap * Math.max(0, p.heights.length - 1);

test("Tier List share canvas uses a landscape 16:9 base size", () => {
  assert.equal(W, 1600);
  assert.equal(H, 900);
  assert.equal(W / H, 16 / 9);
  assert.ok(LABEL_W < W / 10);
  assert.ok(PAD > 0 && GAP > 0);
});

test("wide Tier rows fit more heroes without shrinking their icons", () => {
  const p = layout(rows(0, 3, 5, 4, 2));
  assert.equal(p.size, 88);
  assert.equal(p.perRow, 14);
  assert.equal(p.heights.length, 5);
  assert.ok(p.fits);
  assert.equal(tierListHeight(rows(0, 3, 5, 4, 2)), H);
});

test("custom lists keep every row and grow the image instead of clipping the footer", () => {
  const cases = [
    rows(...Array(20).fill(0)),
    rows(...Array(20).fill(1)),
    rows(...Array(20).fill(10)),
    rows(200, ...Array(19).fill(0)),
    rows(...Array(10).fill(20)),
    rows(1),
    rows(0),
    rows(...Array(8).fill(25)),
  ];
  for (const t of cases) {
    const p = layout(t);
    const height = tierListHeight(t);
    assert.equal(p.heights.length, t.length);
    assert.ok(height >= HEADER_H + total(p) + FOOTER_H + 24, `rows=${t.length}`);
    assert.ok(height >= H, `rows=${t.length}`);
    assert.ok(p.size >= 16);
  }
});

test("label text color stays readable and keeps white on the default tier colors", () => {
  for (const c of ["#EF4444", "#F97316", "#EAB308", "#22C55E", "#3B82F6", "#000000"]) assert.equal(readableTextColor(c), "#FFFFFF", c);
  for (const c of ["#FFFFFF", "#F5F5F5", "#FDE68A"]) assert.equal(readableTextColor(c), "#0A0B0E", c);
  assert.equal(readableTextColor("nope"), "#FFFFFF");
});
