import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Owner's request (1.5.0): physical damage is red and magic damage is blue wherever the team damage split is drawn,
// the same as the game's skill tags (src/lib/effectTags.ts).
const read = (p: string) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");

test("the team damage bar is red for physical and blue for magic, with matching legend dots", () => {
  const src = read("features/draft/TeamMeters.tsx");
  assert.match(src, /<div className="h-full bg-loss" style=\{\{ width: total \? `\$\{\(a\.physicalDamage /);
  assert.match(src, /<div className="h-full bg-rift" style=\{\{ width: total \? `\$\{\(a\.magicDamage /);
  assert.match(src, /bg-loss" \/>\s*\{t\("ดาเมจกายภาพ"\)\}/);
  assert.match(src, /bg-rift" \/>\s*\{t\("ดาเมจเวท"\)\}/);
  assert.doesNotMatch(src, /bg-accent" style/);
});

test("the Draft share image draws the same colors", () => {
  const src = read("lib/share-image/templates/draft-assistant.ts");
  assert.match(src, /ctx\.fillStyle = COLORS\.loss; ctx\.fillRect\(ax \+ 112, y, pw, 9\);/);
  assert.match(src, /ctx\.fillStyle = COLORS\.rift; ctx\.fillRect\(ax \+ 112 \+ pw, y, damageW - pw, 9\);/);
});

test("skill tags already use red for physical and blue for magic", () => {
  const src = read("lib/effectTags.ts");
  assert.match(src, /physical: "#ef4444"/);
  assert.match(src, /magic: "#3b82f6"/);
});
