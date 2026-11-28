import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../../src/pages/AdminUsers.tsx", import.meta.url), "utf8");

test("admin can grant and revoke the supporter badge through the reason dialog", () => {
  assert.match(src, /function SupporterPanel\(\{ d, busy, ask \}: \{ d: AdminUserDetail; busy: boolean; ask: Ask \}\)/);
  assert.match(src, /<Panel title="ผู้สนับสนุน">/);
  assert.match(src, /run: \(r\) => setSupporter\(d\.id, true, r\)/);
  assert.match(src, /run: \(r\) => setSupporter\(d\.id, false, r\)/);
  assert.match(src, />\s*ให้ป้ายผู้สนับสนุน\s*</);
  assert.match(src, />\s*ถอดป้ายผู้สนับสนุน\s*</);
  const revoke = src.slice(src.indexOf("setSupporter(d.id, false, r)") - 300, src.indexOf("setSupporter(d.id, false, r)"));
  assert.match(revoke, /danger: true/);
  assert.match(src, /ระบุโน้ต เช่น Ko-fi 28 พ\.ย\./);
  assert.match(src, /<SupporterPanel key=\{`sup-\$\{d\.isSupporter \? 1 : 0\}`\} d=\{d\} busy=\{busy\} ask=\{ask\} \/>/);
});

test("audit history labels the supporter actions", () => {
  assert.match(src, /grant_supporter: "ให้ป้ายผู้สนับสนุน"/);
  assert.match(src, /revoke_supporter: "ถอดป้ายผู้สนับสนุน"/);
});
