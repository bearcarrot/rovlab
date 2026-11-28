import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("siteConfig: Easy Donate URL and sponsors switched off (Vercel Hobby is non-commercial)", () => {
  const s = read("src/lib/siteConfig.ts");
  assert.match(s, /export const EASYDONATE_URL = "https:\/\/easydonate\.app\/rovlab" as string;/);
  assert.match(s, /export const SPONSORS_ENABLED = false as boolean;/);
});

test("Home donation block: Ko-fi and Easy Donate side by side, hidden in the Android app, with the badge hint", () => {
  const s = read("src/features/home/SupportSection.tsx");
  assert.match(s, /const showKofi = Boolean\(KOFI_URL\) && !isAndroidApp\(\);/);
  assert.match(s, /const showEasyDonate = Boolean\(EASYDONATE_URL\) && !isAndroidApp\(\);/);
  assert.match(s, /\{\(showKofi \|\| showEasyDonate\) && \(/);
  assert.match(s, /สนับสนุนผ่าน Easy Donate/);
  const ed = s.slice(s.indexOf("href={EASYDONATE_URL}") - 20, s.indexOf("href={EASYDONATE_URL}") + 200);
  assert.match(ed, /target="_blank"/);
  assert.match(ed, /rel="noopener noreferrer"/);
  assert.match(s, /ใส่ชื่อผู้ใช้ RoV LAB ในข้อความ เพื่อรับป้ายผู้สนับสนุน/);
  assert.doesNotMatch(s, /ซื้อ/);
});

test("sponsors: no request and no advertising block while SPONSORS_ENABLED is false", () => {
  const s = read("src/features/home/SupportSection.tsx");
  const effect = s.slice(s.indexOf("useEffect("), s.indexOf("}, []);"));
  assert.match(effect, /if \(!SPONSORS_ENABLED\) return;[\s\S]*getPublicSponsors\(\)/);
  const ad = s.slice(s.lastIndexOf("{SPONSORS_ENABLED && ("), s.indexOf("สนใจลงโฆษณา"));
  assert.ok(ad.length > 0 && ad.length < 1200, "advertising block sits inside SPONSORS_ENABLED &&");
});

test("contact: advertising topic hidden from the form while sponsors are off; admin labels unchanged", () => {
  const c = read("src/services/contact.ts");
  assert.match(c, /export const VISIBLE_CONTACT_TOPICS = SPONSORS_ENABLED \? CONTACT_TOPICS : CONTACT_TOPICS\.filter\(\(t\) => t\.value !== "advertising"\);/);
  assert.match(c, /return VISIBLE_CONTACT_TOPICS\.some\(\(t\) => t\.value === v\)/);
  assert.match(read("src/pages/Contact.tsx"), /VISIBLE_CONTACT_TOPICS\.map\(/);
  assert.match(read("src/pages/AdminContact.tsx"), /CONTACT_TOPICS\.map\(/);
});
