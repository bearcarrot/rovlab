import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("siteConfig: Easy Donate URL and sponsors switched off (Vercel Hobby is non-commercial)", () => {
  const s = read("src/lib/siteConfig.ts");
  assert.match(s, /export const EASYDONATE_URL = "https:\/\/easydonate\.app\/rovlab" as string;/);
  assert.match(s, /export const SPONSORS_ENABLED = false as boolean;/);
});

test("siteConfig: donation logos are hotlinked from the providers' own CDNs", () => {
  const s = read("src/lib/siteConfig.ts");
  assert.match(s, /export const KOFI_LOGO_URL = "https:\/\/storage\.ko-fi\.com\/cdn\/logomarkLogo\.png";/);
  assert.match(s, /export const EASYDONATE_LOGO_URL = "https:\/\/nozomi\.easydonate\.app\/ezdn-asset\/images\/landing\/lockup\.svg";/);
});

test("Home donation block: Ko-fi and Easy Donate side by side, hidden in the Android app, with the badge hint", () => {
  const s = read("src/features/home/SupportSection.tsx");
  assert.match(s, /const showKofi = Boolean\(KOFI_URL\) && !isAndroidApp\(\);/);
  assert.match(s, /const showEasyDonate = Boolean\(EASYDONATE_URL\) && !isAndroidApp\(\);/);
  assert.match(s, /\{\(showKofi \|\| showEasyDonate\) && \(/);
  assert.match(s, /ใส่ชื่อผู้ใช้ RoV LAB ในข้อความ เพื่อรับป้ายผู้สนับสนุน/);
  assert.doesNotMatch(s, /ซื้อ/);
  // two equal columns, so the buttons never wrap into uneven rows on a 375px phone
  assert.match(s, /showKofi && showEasyDonate \? "grid-cols-2" : "grid-cols-1"/);
  assert.match(s, /cn\("mx-auto grid w-full gap-2 sm:max-w-md", /, "the pair is centred under the text, not stuck to the left");
  assert.match(s, /<DonateLogoLink href=\{KOFI_URL\} logo=\{KOFI_LOGO_URL\} name="Ko-fi" recolor="invert" \/>/);
  assert.match(s, /<DonateLogoLink href=\{EASYDONATE_URL\} logo=\{EASYDONATE_LOGO_URL\} name="Easy Donate" recolor="white" logoHasName \/>/);
});

test("donation logo button: opens a new tab safely, named for screen readers, never blank", () => {
  const s = read("src/features/home/SupportSection.tsx");
  assert.ok(s.indexOf("function DonateLogoLink") > 0, "DonateLogoLink exists");
  const c = s.slice(s.indexOf("const RECOLOR"), s.indexOf("export function SupportSection"));
  assert.ok(c.includes("function DonateLogoLink"), "RECOLOR and DonateLogoLink sit above SupportSection");
  assert.match(c, /target="_blank"/);
  assert.match(c, /rel="noopener noreferrer"/);
  assert.match(c, /aria-label=\{t\("สนับสนุนผ่าน \{name\} \(เปิดในแท็บใหม่\)", \{ name \}\)\}/);
  assert.match(c, /border-accent\/40 bg-accent\/10[^"]*text-accent/, "the button itself keeps the gold theme style");
  assert.doesNotMatch(c, /bg-white/, "transparent logos sit straight on the button, no white tile");
  // the logos' dark parts (Ko-fi cup outline, the word "donate") would vanish on the dark button; the logos are drawn
  // for light backgrounds, so the filters apply in the dark theme only (src/index.css)
  assert.match(c, /invert: "donate-logo-invert"/);
  assert.match(c, /white: "donate-logo-white"/);
  const css = read("src/index.css");
  assert.match(css, /\[data-theme="dark"\] \.donate-logo-invert \{\s*filter: invert\(1\) hue-rotate\(180deg\);\s*\}/, "Ko-fi: dark parts turn light, the heart keeps its color");
  assert.match(css, /\[data-theme="dark"\] \.donate-logo-white \{\s*filter: brightness\(0\) invert\(1\);\s*\}/, "Easy Donate: all white");
  assert.match(c, /alt=""/);
  assert.match(c, /loading="lazy"/);
  assert.match(c, /referrerPolicy="no-referrer"/, "the provider CDN is not told which page the visitor is on");
  assert.match(c, /onError=\{\(\) => setFailed\(true\)\}/);
  assert.match(c, /\(failed \|\| !logoHasName\) && <span>\{name\}<\/span>/, "name shown next to a bare mark (Ko-fi cup) and whenever the logo cannot load");
  assert.match(c, /\{!failed && \(/, "a broken logo renders no image");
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
