import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildMessage, type Claim } from "../../supabase/functions/push/message.ts";

// Run: node --experimental-strip-types --test tests/push/adminAlerts.test.ts
// #542 Admin Alerts. Shape checks on the migration (it was NOT run against a database from this branch: run it on a
// non-production database and exercise: no subscriber, role change, retry, expired endpoint, several devices) plus real
// behavior checks of the message builder.

const sql = readFileSync(new URL("../../supabase/migrations/20261207100000_admin_push_alerts.sql", import.meta.url), "utf8");
const code = sql.replace(/^\s*--.*$/gm, "");

const fn = (name: string) => {
  const m = new RegExp(`create or replace function public\\.${name}\\(([^)]*)\\)([\\s\\S]*?)\\$fn\\$([\\s\\S]*?)\\$fn\\$;`).exec(code);
  assert.ok(m, `function ${name}`);
  return { header: m[2], body: m[3] };
};

test("every function pins an empty search_path", () => {
  for (const m of code.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)([\s\S]*?)as \$fn\$/g)) {
    assert.match(m[3], /set search_path = ''/, m[1]);
  }
});

test("kinds: the four admin kinds are allowed, dedupe stays unique(kind, ref_id) from the first migration", () => {
  for (const kind of ["admin_comment_report", "admin_content_report", "admin_rank_request", "admin_contact"]) {
    assert.match(code, new RegExp(`check \\(kind in \\('notification', 'announcement'[^)]*'${kind}'`), kind);
  }
  assert.match(code, /drop constraint if exists push_jobs_kind_check;/);
  assert.doesNotMatch(code, /unique \(kind, ref_id\)/, "the unique key is not redefined here");
});

test("recipients are admin and super_admin only, resolved in the database; moderators and client lists never", () => {
  assert.doesNotMatch(code, /moderator/i);
  for (const name of ["admin_alert_enqueue", "push_claim_admin_alert"]) {
    assert.match(fn(name).body, /a\.role in \('admin', 'super_admin'\)/, name);
  }
  assert.match(fn("admin_alert_enqueue").body, /join public\.admin_users a on a\.user_id = s\.user_id/);
  assert.match(fn("push_claim_admin_alert").body, /exists \(select 1 from public\.admin_users a where a\.user_id = s\.user_id and a\.role in \('admin', 'super_admin'\)\)/);
  assert.match(fn("push_claim_admin_alert").body, /select pp\.admin_alerts from public\.push_preferences pp where pp\.user_id = s\.user_id\), false\)/, "preference re-checked at send time, default off");
  for (const { header } of [fn("admin_alert_enqueue"), fn("admin_alert_trg"), fn("push_claim_admin_alert")]) {
    assert.doesNotMatch(header, /p_(users?|recipients?|admins?)/i, "no recipient parameter");
  }
});

test("preference: default off, admins only can change it, members never see the key", () => {
  assert.match(code, /add column if not exists admin_alerts boolean not null default false;/);
  const set = fn("set_admin_push_alerts").body;
  assert.match(set, /if not public\.is_admin\(\) then/);
  assert.match(set, /detail = 'FORBIDDEN'/);
  assert.match(set, /on conflict \(user_id\) do update set admin_alerts = excluded\.admin_alerts/);
  assert.doesNotMatch(set, /replies|announcements/, "does not touch the member preferences");
  assert.match(code, /grant execute on function public\.set_admin_push_alerts\(boolean\) to authenticated;/);
  assert.match(code, /revoke all on function public\.set_admin_push_alerts\(boolean\) from public, anon;/);
  assert.match(fn("get_push_settings").body, /\|\| case when public\.is_admin\(\)\s+then jsonb_build_object\('adminAlerts'/);
});

test("queueing: devices must exist first, per-kind 10 minute window, 12 per hour, serialized, deduped through push_enqueue", () => {
  const { body } = fn("admin_alert_enqueue");
  const order = ["push_subscriptions s", "pg_advisory_xact_lock", "interval '10 minutes'", "interval '1 hour'", "public.push_enqueue(p_kind, p_ref, null)"].map((s) => body.indexOf(s));
  assert.ok(order.every((i) => i >= 0), "all steps present");
  assert.deepEqual([...order].sort((a, b) => a - b), order, "recipient check -> lock -> windows -> enqueue");
  assert.match(body, />= 12 then/);
  assert.match(body, /p_kind not in \('admin_comment_report', 'admin_content_report', 'admin_rank_request', 'admin_contact'\)/);
});

test("triggers: four tables, only for rows that wait for an admin, and a failure never blocks the user's action", () => {
  assert.match(code, /after insert on public\.comment_reports\s+for each row execute function public\.admin_alert_trg\('admin_comment_report'\);/);
  assert.match(code, /after insert on public\.community_content_reports\s+for each row when \(new\.status = 'new'\) execute function public\.admin_alert_trg\('admin_content_report'\);/);
  assert.match(code, /after insert on public\.rank_verification_requests\s+for each row when \(new\.status = 'pending'\) execute function public\.admin_alert_trg\('admin_rank_request'\);/);
  assert.match(code, /after insert on public\.contact_messages\s+for each row when \(new\.status = 'new'\) execute function public\.admin_alert_trg\('admin_contact'\);/);
  assert.match(fn("admin_alert_trg").body, /exception when others then\s+raise warning/);
});

test("claim: item must still be waiting, payload has no personal data, push_claim_job keeps the old branches", () => {
  const body = fn("push_claim_admin_alert").body;
  assert.match(body, /r\.status = 'new'/);
  assert.match(body, /q\.status = 'pending'/);
  assert.match(body, /m\.status = 'new'/);
  assert.match(body, /coalesce\(c\.hidden, false\) = false/, "an already hidden comment is not pushed");
  assert.doesNotMatch(body, /email|display_name|handle|c\.body|m\.message|m\.name|openid|evidence/i, "no personal data in the payload");
  const claim = fn("push_claim_job").body;
  assert.match(claim, /update public\.push_jobs set claimed_at = now\(\) where id = p_job and claimed_at is null returning \* into j;/);
  assert.match(claim, /if j\.kind not in \('notification', 'announcement'\) then\s+return public\.push_claim_admin_alert\(j\);/);
  assert.match(claim, /coalesce\(c\.hidden, false\) = false/);
  assert.match(claim, /'more', v_count = v_page/);
});

test("grants: internals reach nobody, the Edge Function keeps push_claim_job through its existing grant", () => {
  assert.match(code, /revoke all on function public\.admin_alert_enqueue\(text, uuid\), public\.admin_alert_trg\(\)\s+from public, anon, authenticated, service_role;/);
  assert.match(code, /revoke all on function public\.push_claim_admin_alert\(public\.push_jobs\) from public, anon, authenticated, service_role;/);
  assert.doesNotMatch(code, /grant [^;]*\bto [^;]*\banon\b/);
});

test("rollback is spelled out and PostgREST reloads", () => {
  assert.match(sql, /-- Rollback: drop trigger comment_reports_admin_push/);
  assert.match(code, /notify pgrst, 'reload schema';\s*$/);
});

// ---- message builder ----

const UUID = "3f2a9c1e-7b44-4d0a-9e1f-0c5d8a6b2e71";
const claim = (payload: unknown, kind = "admin_content_report") => ({ kind, payload, targets: [], more: false }) as unknown as Claim;

test("content report / rank request / contact: opens the matching admin tab and states the pending count", () => {
  const cases = [
    ["admin_content_report", "content_report", "/admin?tab=reports", "มีรายงาน Community ใหม่"],
    ["admin_rank_request", "rank_request", "/admin?tab=rank", "มีคำขอ Verified Rank รอตรวจ"],
    ["admin_contact", "contact_message", "/admin?tab=contact", "มีข้อความติดต่อใหม่"],
  ] as const;
  for (const [kind, event, url, title] of cases) {
    const m = buildMessage(claim({ event, pending: 3 }, kind), "th");
    assert.deepEqual(m, { title, body: "รอตรวจสอบ 3 รายการ", url, tag: `admin-${event}` });
  }
  const en = buildMessage(claim({ event: "content_report", pending: 1 }), "en");
  assert.equal(en?.title, "New Community report");
  assert.equal(en?.body, "1 waiting for review");
});

test("no pending count -> plain body; same kind shares one tag so it replaces instead of stacking", () => {
  const a = buildMessage(claim({ event: "contact_message", pending: 0 }, "admin_contact"), "th");
  const b = buildMessage(claim({ event: "contact_message", pending: null }, "admin_contact"), "th");
  assert.equal(a?.body, "รอตรวจสอบ");
  assert.equal(a?.tag, b?.tag);
});

test("comment report opens the comment, falls back to /admin on anything unsafe", () => {
  const ok = buildMessage(claim({ event: "comment_report", hero: "arduin", comment: UUID }, "admin_comment_report"), "th");
  assert.equal(ok?.url, `/heroes/arduin?c=${UUID}`);
  assert.equal(ok?.tag, `admin-comment-${UUID}`);
  for (const [hero, comment] of [["../x", UUID], ["arduin", "not-a-uuid"], [null, UUID], ["arduin", null], ["//evil.example", UUID]]) {
    const m = buildMessage(claim({ event: "comment_report", hero, comment }, "admin_comment_report"), "th");
    assert.equal(m?.url, "/admin", String(hero));
  }
});

test("empty or unknown payloads send nothing; every url is a same-origin path", () => {
  assert.equal(buildMessage(claim(null), "th"), null);
  assert.equal(buildMessage(claim({ event: "something_else" }), "th"), null);
  for (const event of ["comment_report", "content_report", "rank_request", "contact_message"]) {
    const m = buildMessage(claim({ event, pending: 2, hero: "arduin", comment: UUID }, "admin_x"), "th");
    assert.match(m?.url ?? "", /^\/(?!\/)/, event);
  }
});

test("member notifications and announcements are unchanged", () => {
  const n = buildMessage({ kind: "notification", payload: { type: "reply", actor: "Nova", excerpt: "hi", hero: "arduin", comment: UUID }, targets: [], more: false } as Claim, "en");
  assert.equal(n?.title, "Nova replied to your comment");
  const a = buildMessage({ kind: "announcement", payload: { id: UUID, title: "Patch", excerpt: "x", priority: "normal" }, targets: [], more: false } as Claim, "th");
  assert.equal(a?.url, "/");
});
