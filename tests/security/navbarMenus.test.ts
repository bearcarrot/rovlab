import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path: string) => readFile(new URL(path, import.meta.url), "utf8");

test("Navbar rank filter uses the existing Shadcn Select and preserves rank state", async () => {
  const rank = await read("../../src/components/layout/RankToggle.tsx");
  assert.match(rank, /import \{ Select \} from "@\/components\/ui\/select"/);
  assert.match(rank, /value=\{rank\}/);
  assert.match(rank, /setRank\(event\.target\.value as RankBucket\)/);
  assert.match(rank, /setProSource\(latest\.sourceKey, latest\.displayName\)/);
});

test("Navbar avatar menu exposes edit profile and logout for signed-in users", async () => {
  const header = await read("../../src/components/layout/Header.tsx");
  const profile = await read("../../src/pages/Profile.tsx");
  assert.match(header, /DropdownMenuTrigger/);
  assert.match(header, /<Link to="\/profile"><UserRound \/>\{t\("แก้ไขโปรไฟล์"\)\}<\/Link>/);
  assert.match(header, /signOut\(\)/);
  assert.match(profile, /ดูโปรไฟล์สาธารณะ/);
  assert.doesNotMatch(profile, /ดูโปรไฟล์สาธารณะของฉัน/);
});
