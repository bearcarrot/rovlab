import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { _resetPacks, normalizeKey, packKey, registerPack, t, translate } from "../../src/i18n/t.ts";

// Run: node --experimental-strip-types --test tests/i18n/t.test.ts

beforeEach(() => _resetPacks());

test("Thai passes through with interpolation; unknown placeholders stay", () => {
  assert.equal(translate("th", "เอา {name} ออก", { name: "Valhein" }), "เอา Valhein ออก");
  assert.equal(translate("th", "{x} ตัว"), "{x} ตัว");
  registerPack({ "ตั้งค่า": "Settings" });
  assert.equal(translate("th", "ตั้งค่า"), "ตั้งค่า");
  assert.equal(t("ตั้งค่า"), "ตั้งค่า"); // node resolves to Thai
});

test("English lookup with interpolation", () => {
  registerPack({ "เอา {name} ออก": "Remove {name}" });
  assert.equal(translate("en", "เอา {name} ออก", { name: "Valhein" }), "Remove Valhein");
});

test("a missing English entry falls back to the Thai", () => {
  assert.equal(translate("en", "ไม่มีในแพ็ก"), "ไม่มีในแพ็ก");
  assert.equal(translate("en", "ไม่มี {n} ตัว", { n: 2 }), "ไม่มี 2 ตัว");
});

test("function values handle plurals", () => {
  registerPack({ "{n} ฮีโร่": ({ n }) => `${n} hero${n === 1 ? "" : "es"}` });
  assert.equal(translate("en", "{n} ฮีโร่", { n: 1 }), "1 hero");
  assert.equal(translate("en", "{n} ฮีโร่", { n: 3 }), "3 heroes");
});

test("lookups normalise whitespace", () => {
  registerPack({ "ดู ทั้งหมด": "See all" });
  assert.equal(normalizeKey("  ดู\n   ทั้งหมด "), "ดู ทั้งหมด");
  assert.equal(translate("en", "  ดู\n   ทั้งหมด "), "See all");
});

test("a ctx entry wins and falls back to the plain entry", () => {
  registerPack({ "ทั้งหมด": "All", "total::ทั้งหมด": "Total" });
  assert.equal(packKey("ทั้งหมด", "total"), "total::ทั้งหมด");
  assert.equal(translate("en", "ทั้งหมด", undefined, "total"), "Total");
  assert.equal(translate("en", "ทั้งหมด", undefined, "other"), "All");
  assert.equal(translate("en", "ทั้งหมด"), "All");
});

test("a missing label (t(LABEL[unknown])) renders nothing in both languages instead of throwing", () => {
  const missing = ({ easy: "ง่าย" } as Record<string, string>)["expert"];
  assert.equal(translate("th", missing), undefined);
  assert.equal(translate("en", missing), undefined);
  assert.equal(translate("en", missing, { n: 1 }), undefined);
});
