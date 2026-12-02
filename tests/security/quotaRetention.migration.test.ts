import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Run: node --experimental-strip-types --test tests/security/quotaRetention.migration.test.ts
// Shape checks only. The behaviour was exercised against Postgres 16 with Supabase stubs (see the PR description).
const read = (name: string) => {
  const sql = readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), "utf8");
  return { sql, code: sql.replace(/^\s*--.*$/gm, "") };
};

test("guide upload quota: caller's own uid, 10 per member and 200 site-wide per Bangkok day, authenticated only", () => {
  const { sql, code } = read("20261202120000_guide_upload_quota.sql");
  assert.match(code, /create or replace function public\.consume_guide_upload_quota\(\)\s+returns text\s+language plpgsql\s+security definer\s+set search_path = ''/);
  assert.match(code, /v_uid uuid := auth\.uid\(\);/);
  assert.match(code, /v_day date := \(now\(\) at time zone 'Asia\/Bangkok'\)::date;/);
  assert.match(code, /v_user_limit constant integer := 10;/);
  assert.match(code, /v_global_limit constant integer := 200;/);
  assert.match(code, /p\.account_status = 'suspended'/);
  // counted with a conditional upsert, so concurrent uploads cannot overshoot the limit
  assert.match(code, /on conflict \(user_id, day\) do update set n = u\.n \+ 1 where u\.n < v_user_limit/);
  assert.match(code, /on conflict \(day\) do update set n = g\.n \+ 1 where g\.n < v_global_limit/);
  // a member refused by the global cap gets their own count back
  assert.match(code, /update public\.guide_upload_usage set n = n - 1 where user_id = v_uid and day = v_day;\s+return 'global_limit';/);
  for (const t of ["guide_upload_usage", "guide_upload_usage_global"]) {
    assert.match(code, new RegExp(`alter table public\\.${t} enable row level security;`));
    assert.match(code, new RegExp(`revoke all on table public\\.${t} from anon, authenticated;`));
  }
  assert.match(code, /revoke all on function public\.consume_guide_upload_quota\(\) from public, anon;/);
  assert.match(code, /grant execute on function public\.consume_guide_upload_quota\(\) to authenticated;/);
  assert.match(sql, /-- Rollback: /);
  assert.match(code, /notify pgrst, 'reload schema';\s*$/);
});

test("guide upload route: the quota statuses it accepts are exactly the ones the RPC returns", () => {
  const { code } = read("20261202120000_guide_upload_quota.sql");
  const returned = new Set([...code.matchAll(/return '([a-z_]+)';/g)].map((m) => m[1]));
  const route = readFileSync(new URL("../../api/guide-upload.ts", import.meta.url), "utf8");
  const accepted = /new Set<QuotaResult>\(\[([^\]]+)\]\)/.exec(route)?.[1].match(/[a-z_]+/g) ?? [];
  assert.deepEqual([...returned].sort(), [...accepted].sort());
});

test("contact form: guests and members have separate site-wide caps, other limits unchanged", () => {
  const { sql, code } = read("20261202120500_contact_member_cap.sql");
  assert.match(code, /\(v_uid is null and \(select count\(\*\) from public\.contact_messages m where m\.user_id is null and m\.created_at>now\(\)-interval '24 hours'\)>=100\)/);
  assert.match(code, /\(v_uid is not null and \(select count\(\*\) from public\.contact_messages m where m\.user_id is not null and m\.created_at>now\(\)-interval '24 hours'\)>=200\)/);
  assert.match(code, /lower\(m\.email\)=v_email and m\.created_at>now\(\)-interval '24 hours'\)>=3/);
  assert.match(code, /m\.user_id=v_uid and m\.created_at>now\(\)-interval '24 hours'\)>=5/);
  assert.doesNotMatch(code, /select count\(\*\) from public\.contact_messages m where m\.created_at>now\(\)/, "no shared cap left");
  assert.match(code, /grant execute on function public\.submit_contact_message\(text,text,text,text,text\) to anon,authenticated;/);
  assert.match(sql, /-- Rollback: /);
});

test("retention: one daily cron job, a function no API role can call", () => {
  const { sql, code } = read("20261202150000_scheduled_retention.sql");
  assert.match(code, /create extension if not exists pg_cron with schema pg_catalog;/);
  assert.match(code, /create or replace function public\.run_daily_retention\(\)\s+returns jsonb\s+language plpgsql\s+security definer\s+set search_path = ''/);
  assert.match(code, /if auth\.uid\(\) is not null then\s+raise exception/);
  assert.match(code, /public\.purge_old_user_activity\(90\)/);
  assert.match(code, /delete from public\.notifications where read_at is not null and created_at < now\(\) - interval '90 days';/);
  assert.match(code, /delete from public\.notifications where read_at is null and created_at < now\(\) - interval '180 days';/);
  assert.match(code, /delete from public\.push_jobs where created_at < now\(\) - interval '30 days';/);
  assert.match(code, /delete from cron\.job_run_details where end_time < now\(\) - interval '7 days';/);
  assert.match(code, /revoke all on function public\.run_daily_retention\(\) from public, anon, authenticated, service_role;/);
  assert.doesNotMatch(code, /grant execute on function public\.run_daily_retention/);
  assert.match(code, /select cron\.schedule\('rovlab-daily-retention', '17 20 \* \* \*', \$cron\$select public\.run_daily_retention\(\)\$cron\$\);/);
  assert.match(sql, /-- Rollback: select cron\.unschedule\('rovlab-daily-retention'\)/);
});
