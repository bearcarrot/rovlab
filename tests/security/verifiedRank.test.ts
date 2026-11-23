import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Verified Rank submission is advisory-only and compares OpenID as an exact string", () => {
  const src = read("../../supabase/functions/rank-verification-submit/index.ts");
  assert.match(src, /detectedUid === openid/);
  assert.doesNotMatch(src, /Number\s*\(\s*openid/);
  assert.match(src, /status:\s*"pending"/);
  assert.doesNotMatch(src, /status:\s*"approved"/);
  assert.match(src, /confidence_score:\s*confidenceScore/);
  assert.match(src, /confidence_type:\s*"evidence_consistency_v1"/);
  assert.match(src, /NOT a calibrated probability or authenticity check/);
  const prompt = src.slice(src.indexOf("const prompt"), src.indexOf("const schema"));
  assert.doesNotMatch(prompt, /openid/i); // never send the claimed OpenID to Gemini
});

test("Verified Rank evidence is private and streamed only after Admin authorization", () => {
  const submit = read("../../supabase/functions/rank-verification-submit/index.ts");
  const evidence = read("../../supabase/functions/rank-verification-evidence/index.ts");
  assert.match(submit, /R2_RANK_EVIDENCE_BUCKET/);
  assert.match(submit, /R2_ACCESS_KEY_ID/);
  assert.match(submit, /R2_SECRET_ACCESS_KEY/);
  assert.match(submit, /rank-verification\/\$\{user\.id\}/);
  assert.match(evidence, /userClient\.rpc\("is_admin"\)/);
  assert.match(evidence, /Cache-Control.*private, no-store/i);
  assert.doesNotMatch(submit + evidence, /presign|publicUrl|createSignedUrl/i);
});

test("Verified Rank quota is isolated from scoreboard OCR", () => {
  const quota = read("../../supabase/migrations/20261108b_verified_rank_quota.sql");
  assert.match(quota, /rank_verification_usage/);
  assert.match(quota, /rank_verification_usage_global/);
  assert.doesNotMatch(quota, /ocr_usage/);
  assert.match(quota, /grant execute on function public\.consume_rank_verification_quota[^;]*to service_role/i);
});

test("Profile screenshot resizing preserves the bottom UID and strips EXIF through re-encoding", () => {
  const image = read("../../src/lib/image.ts");
  const start = image.indexOf("export async function fileToRankProfileBase64");
  const end = image.indexOf("\n}", start);
  const helper = image.slice(start, end);
  assert.match(helper, /maxBytes = 1_400_000/);
  assert.match(helper, /maxSides = \[1600, 1400, 1200, 1000, 900, 800, 700\]/);
  assert.match(helper, /qualities = \[0\.86, 0\.78, 0\.7\]/);
  assert.match(helper, /canvas\.toBlob/);
  assert.match(helper, /finally \{\s*bitmap\.close\(\)/);
  assert.doesNotMatch(helper, /crop|SCOREBOARD_CROP_BOTTOM/i);
});

test("Public Community RPCs expose only active rank and preserve Verified Creator metadata", () => {
  const migration = read("../../supabase/migrations/20261108c_verified_rank_community_badges.sql");
  assert.equal((migration.match(/^\s*verified_category text/gm) ?? []).length, 3);
  assert.equal((migration.match(/,\s*verified_rank text/g) ?? []).length, 3);
  assert.equal((migration.match(/verified_rank_expires_at > now\(\)/g) ?? []).length, 4);
  assert.match(migration, /author_verified_rank text/);
});


test("Verified Rank decisions remain Admin-only, pending-only, and require an explicit expiry", () => {
  const migration = read("../../supabase/migrations/20261108_verified_rank_db.sql");
  const adminPage = read("../../src/pages/AdminVerifiedRank.tsx");
  const submit = read("../../supabase/functions/rank-verification-submit/index.ts");

  assert.match(migration, /if not public\.is_admin\(\) then/);
  assert.match(migration, /where q\.id = p_id for update/);
  assert.match(migration, /if r\.status <> 'pending' then/);
  assert.match(migration, /p_expires_at is null or p_expires_at <= now\(\)/);
  assert.match(migration, /insert into public\.rank_verification_events/);
  assert.match(adminPage, /if \(decision === "approve" && !expiry\)/);
  assert.match(adminPage, /reviewRankRequest\(\{ id: row\.id, decision, reason, expiresAt \}\)/);
  assert.match(adminPage, /ทุกคำขอยังต้องให้แอดมินอนุมัติ/);
  assert.match(submit, /status: "pending"/);
  assert.doesNotMatch(submit, /status: "approved"/);
});

test("Gemini retries transient 429/5xx responses only once and never retries client errors", () => {
  const submit = read("../../supabase/functions/rank-verification-submit/index.ts");
  assert.match(submit, /\[429, 500, 502, 503, 504\]\.includes\(response\.status\)/);
  assert.match(submit, /response = await fetch\(endpoint, requestInit\)/);
  assert.match(submit, /Math\.min\(1500/);
  assert.match(submit, /Math\.random\(\)/);
  assert.doesNotMatch(submit, /while\s*\(.*response\.status/);
});

test("Verified Rank CORS explicitly allows the stable 1.1.3 Vercel Preview origin", () => {
  const cors = read("../../supabase/functions/_shared/cors.ts");
  assert.match(cors, /https:\\/\\/rovlab-git-113-bearcarrot\\.vercel\\.app/);
  assert.match(cors, /if \(origin && allowed\.has\(origin\)\) headers\["Access-Control-Allow-Origin"\] = origin/);
});

test("Verified Rank confidence score is versioned advisory metadata, never an approval threshold", () => {
  const submit = read("../../supabase/functions/rank-verification-submit/index.ts");
  const adminPage = read("../../src/pages/AdminVerifiedRank.tsx");
  assert.match(submit, /confidence_type: "evidence_consistency_v1"/);
  assert.match(submit, /NOT a calibrated probability or authenticity check/);
  assert.match(adminPage, /ไม่ใช่ความน่าจะเป็นที่ภาพเป็นของจริง/);
  assert.match(adminPage, /ใช้จัดลำดับการตรวจเท่านั้น/);
  assert.doesNotMatch(submit, /confidenceScore\s*>=|confidence_score\s*>=/);
});
