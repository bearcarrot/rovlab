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

test("users list: supporter card in the stats strip and a supporter filter chip", () => {
  const svc = readFileSync(new URL("../../src/services/adminUsers.ts", import.meta.url), "utf8");
  assert.match(svc, /export type UserFilter = "all" \| "admin" \| "new7" \| "reported" \| "supporter";/);
  assert.match(svc, /supporters: number;/);
  assert.match(svc, /supporters: num\(d\.supporters\),/);
  assert.match(src, /\["supporter", "ผู้สนับสนุน"\],/);
  const strip = src.slice(src.indexOf("function StatsStrip"), src.indexOf("function UserList"));
  assert.match(strip, /\["ผู้สนับสนุน", q\.data\.supporters\],/);
  assert.match(strip, /\["ผู้สนับสนุน", null\],/);
  assert.match(strip, /grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6/, "six cards: 2 / 3 / 6 columns");
});
