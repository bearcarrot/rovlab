import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Spec §6: legal pages are translated, and English readers are told the Thai text is the official one.
const src = readFileSync(new URL("../../src/pages/Legal.tsx", import.meta.url), "utf8");
const NOTICE = "This is a translation. The Thai version is the official one.";

test("legal layout shows the translation notice to English readers only", () => {
  const at = src.indexOf(NOTICE);
  assert.ok(at > 0, "notice text missing from Legal.tsx");
  const layoutStart = src.indexOf("function LegalLayout(");
  const layoutEnd = src.indexOf("function Section(");
  assert.ok(at > layoutStart && at < layoutEnd, "notice must live in LegalLayout so every legal page gets it");
  const guard = src.lastIndexOf('lang === "en" &&', at);
  assert.ok(guard > layoutStart && at - guard < 200, "notice must be guarded by lang === \"en\"");
});

test("every legal page renders through LegalLayout", () => {
  for (const page of ["PrivacyPolicy", "TermsOfUse", "CommunityGuidelines", "Disclaimer", "DataSources"]) {
    const start = src.indexOf(`export function ${page}()`);
    assert.ok(start >= 0, `${page} missing`);
    const next = src.indexOf("export function ", start + 10);
    const body = src.slice(start, next === -1 ? undefined : next);
    assert.match(body, /<LegalLayout\b/, `${page} must use LegalLayout`);
  }
});
