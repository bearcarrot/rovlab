import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("../../", import.meta.url).pathname;
const read = (path: string) => readFileSync(join(root, path), "utf8");
const walk = (dir: string): string[] =>
  readdirSync(join(root, dir)).flatMap((name) => {
    const rel = join(dir, name);
    return statSync(join(root, rel)).isDirectory() ? walk(rel) : /\.tsx$/.test(name) ? [rel] : [];
  });

test("every CreatorIdentity usage passes isSupporter", () => {
  const uses = walk("src")
    .filter((f) => !f.endsWith("components/CreatorIdentity.tsx"))
    .flatMap((f) => (read(f).match(/<CreatorIdentity\b[\s\S]*?\/>/g) ?? []).map((el) => [f, el] as const));
  assert.ok(uses.length >= 12, `found ${uses.length} usages`);
  for (const [f, el] of uses) assert.match(el, /isSupporter=\{/, `${f} passes isSupporter`);
});

test("CreatorIdentity shows the badge right after the Verified badge", () => {
  const s = read("src/components/CreatorIdentity.tsx");
  assert.match(s, /isSupporter\?: boolean;/);
  assert.match(s, /<VerifiedBadge category=\{verifiedCategory\} \/>\s*\{isSupporter && <SupporterBadge \/>\}/);
});

test("rows that are links use the static badge; profile header uses the large one", () => {
  assert.match(read("src/pages/Feed.tsx"), /\{item\.isSupporter && <SupporterBadge interactive=\{false\} \/>\}/);
  assert.match(read("src/pages/Notifications.tsx"), /\{n\.actorIsSupporter && <SupporterBadge interactive=\{false\} \/>\}/);
  const header = read("src/features/profile/ProfileHeroHeader.tsx");
  assert.match(header, /isSupporter\?: boolean;/);
  assert.match(header, /\{isSupporter && <SupporterBadge size="lg" \/>\}/);
});

test("profile pages pass the supporter state to the header", () => {
  assert.match(read("src/pages/PlayerProfile.tsx"), /isSupporter=\{p\.isSupporter\}/);
  const own = read("src/pages/Profile.tsx");
  assert.match(own, /getMySupporterStatus\(\)/);
  assert.match(own, /isSupporter=\{/);
});
