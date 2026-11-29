import { test } from "node:test";
import assert from "node:assert/strict";
import { LANG_KEY, isBot, lang, locale, resolveLang, setLang } from "../../src/i18n/lang.ts";

// Run: node --experimental-strip-types --test tests/i18n/lang.test.ts

const base = { ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1", param: null, saved: null, languages: ["en-US"], timeZone: "America/New_York" };

test("bots always get Thai, even with ?lang=en and a saved English choice", () => {
  for (const ua of [
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "facebookexternalhit/1.1;line-poker/1.0",
    "Discordbot/2.0",
    "Twitterbot/1.0",
    "Mozilla/5.0 (compatible; bingbot/2.0)",
  ]) {
    assert.equal(isBot(ua), true, ua);
    assert.equal(resolveLang({ ...base, ua, param: "en", saved: "en" }), "th", ua);
  }
});

test("the LINE in-app browser is a person, not a bot", () => {
  const ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari Line/14.19.0";
  assert.equal(isBot(ua), false);
  assert.equal(resolveLang({ ...base, ua, saved: "en" }), "en");
});

test("?lang beats the saved choice; an invalid ?lang is ignored", () => {
  assert.equal(resolveLang({ ...base, param: "th", saved: "en" }), "th");
  assert.equal(resolveLang({ ...base, param: "fr", saved: "en" }), "en");
});

test("the saved choice beats detection", () => {
  assert.equal(resolveLang({ ...base, saved: "en", languages: ["th-TH"], timeZone: "Asia/Bangkok" }), "en");
  assert.equal(resolveLang({ ...base, saved: "th" }), "th");
});

test("a Thai browser gets Thai", () => {
  assert.equal(resolveLang({ ...base, languages: ["th-TH", "en"], timeZone: "Europe/London" }), "th");
  assert.equal(resolveLang({ ...base, languages: ["en-GB", "TH"], timeZone: "Europe/London" }), "th");
});

test("the Bangkok time zone gets Thai on an English phone", () => {
  assert.equal(resolveLang({ ...base, languages: ["en-US"], timeZone: "Asia/Bangkok" }), "th");
});

test("everyone else gets English", () => {
  assert.equal(resolveLang(base), "en");
  assert.equal(resolveLang({ ...base, timeZone: undefined, languages: [] }), "en");
});

test("setLang saves the choice and reloads", () => {
  const calls: string[] = [];
  const storage = { setItem: (k: string, v: string) => void calls.push(`${k}=${v}`) };
  let reloads = 0;
  const location = { href: "https://rovlab.app/heroes", reload: () => void reloads++, replace: () => assert.fail("replace") };
  setLang("en", { storage, location });
  assert.deepEqual(calls, ["rovlab:settings:lang=en"]);
  assert.equal(reloads, 1);
  assert.equal(LANG_KEY, "rovlab:settings:lang");
});

test("setLang falls back to ?lang when storage throws", () => {
  const storage = { setItem: () => { throw new Error("blocked"); } };
  const replaced: string[] = [];
  const location = { href: "https://rovlab.app/heroes?rank=high", reload: () => assert.fail("reload"), replace: (u: string) => void replaced.push(u) };
  setLang("en", { storage, location });
  assert.deepEqual(replaced, ["https://rovlab.app/heroes?rank=high&lang=en"]);
});

test("importing in node (no window) gives Thai", () => {
  assert.equal(lang, "th");
  assert.equal(locale, "th-TH");
});
