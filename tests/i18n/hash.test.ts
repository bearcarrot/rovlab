import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
import { hashKey } from "../../src/i18n/hash.ts";
import { _resetPacks, registerPack, translate, type Pack } from "../../src/i18n/t.ts";
import { hashPackKeys } from "../../scripts/i18n-hash-keys.ts";
import { scanRepo } from "./scan.ts";

// Spec §6.2: the build may replace the Thai keys in packs with a short hash; t() hashes the same way.
const root = new URL("../../", import.meta.url);
const dir = new URL("src/i18n/en/", root);
const files = readdirSync(dir).filter((n) => n.endsWith(".ts"));

async function evalModule(source: string): Promise<{ default: Pack; hashed?: boolean }> {
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
}

const same = (a: unknown, b: unknown) => (typeof a === "function" ? String(a) === String(b) : a === b);

test("hashKey is short, stable and differs for different keys", () => {
  assert.equal(hashKey("ตั้งค่า"), hashKey("ตั้งค่า"));
  assert.notEqual(hashKey("ตั้งค่า"), hashKey("ตั้งค่า "));
  assert.match(hashKey("inline::ติดต่อเรา"), /^[0-9a-z]{1,7}$/);
});

test("every pack keeps every value under the hashed key after the build transform", async () => {
  for (const name of files) {
    const source = readFileSync(new URL(name, dir), "utf8");
    const plain = (await import(new URL(name, dir).href)).default as Pack;
    const out = await evalModule(hashPackKeys(source));
    assert.equal(out.hashed, true, `${name}: hashed flag`);
    assert.equal(Object.keys(out.default).length, Object.keys(plain).length, `${name}: entry count`);
    for (const [k, v] of Object.entries(plain)) assert.ok(same(out.default[hashKey(k)], v), `${name}: ${k}`);
  }
});

test("no two keys in the packs or the source share a hash", async () => {
  const repo = await scanRepo(new URL(".", root).pathname);
  const keys = new Set<string>(repo.usedBy.keys());
  for (const pack of repo.packs.values()) for (const k of Object.keys(pack)) keys.add(k);
  const seen = new Map<string, string>();
  const clashes: string[] = [];
  for (const k of keys) {
    const h = hashKey(k);
    const other = seen.get(h);
    if (other !== undefined && other !== k) clashes.push(`${h}: ${other} | ${k}`);
    seen.set(h, k);
  }
  assert.deepEqual(clashes, []);
});

test("t() finds English in a prehashed pack and in a readable one", () => {
  _resetPacks();
  registerPack({ [hashKey("บันทึกแล้ว")]: "Saved", [hashKey("inline::ติดต่อเรา")]: "contact us" }, true);
  registerPack({ "ลบแล้ว": "Deleted" });
  assert.equal(translate("en", "บันทึกแล้ว"), "Saved");
  assert.equal(translate("en", "ติดต่อเรา", undefined, "inline"), "contact us");
  assert.equal(translate("en", "ลบแล้ว"), "Deleted");
  assert.equal(translate("en", "ไม่มีคำแปล"), "ไม่มีคำแปล");
  assert.equal(translate("th", "บันทึกแล้ว"), "บันทึกแล้ว");
  _resetPacks();
});
