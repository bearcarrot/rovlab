import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { resolveLang } from "../../src/i18n/lang.ts";

// The offline page shows Thai or English by the app's rules (src/i18n/lang.ts): ?lang=, the saved choice,
// a Thai browser or Asia/Bangkok, else English. Bots never run the service worker, so the bot rule is left out.
const html = readFileSync("public/offline.html", "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const langScript = scripts[1];

type Env = { saved?: string | null; storageThrows?: boolean; href?: string; languages?: string[]; language?: string; timeZone?: string; intlThrows?: boolean };

function run(env: Env) {
  const root = { lang: "th" };
  const document = { documentElement: root, title: "ไม่มีการเชื่อมต่ออินเทอร์เน็ต | RoV LAB" };
  const localStorage = {
    getItem: (k: string) => {
      if (env.storageThrows) throw new Error("blocked");
      return k === "rovlab:settings:lang" ? env.saved ?? null : null;
    },
  };
  const navigator = { userAgent: "Mozilla/5.0 (iPhone) Safari", languages: env.languages ?? [], language: env.language ?? "" };
  const Intl = {
    DateTimeFormat: () => {
      if (env.intlThrows) throw new Error("no Intl");
      return { resolvedOptions: () => ({ timeZone: env.timeZone }) };
    },
  };
  const window = { location: { href: env.href ?? "https://rovlab.app/heroes" }, localStorage, navigator };
  vm.runInNewContext(langScript, { window, document, Intl, URL, String });
  return { lang: root.lang, title: document.title };
}

const expected = (env: Env) => {
  let param: string | null = null;
  try {
    param = new URL(env.href ?? "https://rovlab.app/heroes").searchParams.get("lang");
  } catch {}
  const languages = env.languages?.length ? env.languages : env.language ? [env.language] : [];
  return resolveLang({
    ua: "Mozilla/5.0 (iPhone) Safari",
    param,
    saved: env.storageThrows ? null : env.saved ?? null,
    languages,
    timeZone: env.intlThrows ? undefined : env.timeZone,
  });
};

const CASES: [string, Env][] = [
  ["saved English on a Thai phone", { saved: "en", languages: ["th-TH"], timeZone: "Asia/Bangkok" }],
  ["saved Thai on an English phone abroad", { saved: "th", languages: ["en-US"], timeZone: "Europe/London" }],
  ["?lang=en beats a saved Thai", { saved: "th", href: "https://rovlab.app/draft?lang=en", languages: ["th-TH"] }],
  ["unknown ?lang= and saved value are ignored", { saved: "jp", href: "https://rovlab.app/?lang=xx", languages: ["en-GB"], timeZone: "Europe/London" }],
  ["Thai browser, nothing saved", { languages: ["th-TH", "en-US"], timeZone: "America/New_York" }],
  ["English browser in Asia/Bangkok", { languages: ["en-US"], timeZone: "Asia/Bangkok" }],
  ["English browser abroad", { languages: ["en-US"], timeZone: "Europe/London" }],
  ["storage blocked, English browser abroad", { storageThrows: true, languages: ["en-US"], timeZone: "Europe/London" }],
  ["only navigator.language", { language: "th", timeZone: "Europe/London" }],
  ["no Intl, English browser", { intlThrows: true, languages: ["en-US"] }],
];

for (const [name, env] of CASES) {
  test(`offline language matches the app: ${name}`, () => {
    const want = expected(env);
    const got = run(env);
    assert.equal(got.lang, want);
    assert.equal(got.title, want === "en" ? "No internet connection | RoV LAB" : "ไม่มีการเชื่อมต่ออินเทอร์เน็ต | RoV LAB");
  });
}

test("every text on the offline page comes in Thai and English, and CSS shows one by <html lang>", () => {
  assert.equal(scripts.length, 2, "theme script, then language script");
  assert.match(html, /<html lang="th"/);
  assert.match(html, /:root\[lang="en"\] \[data-th\],\s*:root:not\(\[lang="en"\]\) \[data-en\] \{ display: none; \}/);
  const pairs: [string, string][] = [
    ["ไม่มีการเชื่อมต่ออินเทอร์เน็ต", "No internet connection"],
    ["RoV LAB ต้องใช้อินเทอร์เน็ตเพื่อโหลดข้อมูลฮีโร่และสถิติล่าสุด", "RoV LAB needs the internet to load the latest hero data and stats."],
    ["ลองตรวจสอบ", "Things to check"],
    ["เปิด Wi-Fi หรือเน็ตมือถืออยู่", "Wi-Fi or mobile data is on"],
    ["ปิดโหมดเครื่องบินแล้ว", "Airplane mode is off"],
    ["อยู่ในจุดที่สัญญาณดี", "You're somewhere with a good signal"],
    ["ลองอีกครั้ง", "Try again"],
    ["กดลองอีกครั้งเมื่อเน็ตกลับมา · จะเปิดหน้าเดิมที่กดไว้", "Tap Try again when you're back online · it reopens the page you wanted"],
  ];
  for (const [th, en] of pairs) {
    assert.ok(html.includes(`<span data-th>${th}</span><span data-en lang="en">${en}</span>`), en);
  }
  // the checklist is named by its visible heading, so the name follows the language too
  assert.match(html, /<section class="checks" aria-labelledby="checks-title">/);
  assert.match(html, /<h2 id="checks-title">/);
});
