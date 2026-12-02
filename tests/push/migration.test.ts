import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Run: node --experimental-strip-types --test tests/push/migration.test.ts
// Shape checks. The behaviour (claim once, gone devices, preferences, announcement limits, VAPID init race) was run
// against Postgres 16 with Supabase stubs before deploy (PR description).
const sql = readFileSync(new URL("../../supabase/migrations/20261202130000_web_push.sql", import.meta.url), "utf8");
const code = sql.replace(/^\s*--.*$/gm, "");

const fn = (name: string) => {
  const m = new RegExp(`create or replace function public\\.${name}\\(([^)]*)\\)([\\s\\S]*?)\\$fn\\$([\\s\\S]*?)\\$fn\\$;`).exec(code);
  assert.ok(m, `function ${name}`);
  return { header: m[2], body: m[3] };
};

test("every function is SECURITY DEFINER-safe: pinned empty search_path", () => {
  for (const m of code.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)([\s\S]*?)as \$fn\$/g)) {
    if (/security definer/.test(m[3])) assert.match(m[3], /set search_path = ''/, m[1]);
    else assert.match(m[3], /set search_path = ''/, `${m[1]} (pinned anyway)`);
  }
});

test("tables: RLS on, no client grants, no client policy that lets anything through", () => {
  for (const t of ["push_subscriptions", "push_preferences", "push_jobs"]) {
    assert.match(code, new RegExp(`alter table public\\.${t} enable row level security;`));
    assert.match(code, new RegExp(`create policy "no client access" on public\\.${t} for all to anon, authenticated using \\(false\\) with check \\(false\\);`));
  }
  assert.match(code, /revoke all on table public\.push_subscriptions, public\.push_preferences, public\.push_jobs from anon, authenticated;/);
  assert.match(code, /unique \(kind, ref_id\)/, "one job per notification / announcement");
});

test("grants: members get their four RPCs, the Edge Function gets the service functions, internals get nobody", () => {
  assert.match(code, /grant execute on function public\.save_push_subscription\(text, text, text, text\), public\.delete_push_subscription\(text\),\s+public\.get_push_settings\(\), public\.set_push_preferences\(boolean, boolean\) to authenticated;/);
  assert.match(code, /grant execute on function public\.admin_push_announcement\(uuid\) to authenticated;/);
  assert.match(code, /grant execute on function public\.push_webhook_secret\(\), public\.push_vapid_keys\(\), public\.push_vapid_init\(text, text\),\s+public\.push_claim_job\(bigint, uuid\), public\.push_finish_job\(bigint, uuid\[\], uuid\[\], uuid\[\], boolean\)\s+to service_role;/);
  for (const internal of ["push_endpoint_ok\\(text\\)", "push_enqueue\\(text, uuid, uuid\\)", "notifications_push_trg\\(\\)"]) {
    assert.match(code, new RegExp(`revoke all on function public\\.${internal} from public, anon, authenticated, service_role;`));
  }
  assert.doesNotMatch(code, /grant [^;]*\bto [^;]*\banon\b/, "nothing is granted to anon");
});

test("subscriptions: only the member's own, endpoint on the push-service allowlist, at most 10 devices", () => {
  const { header, body } = fn("save_push_subscription");
  assert.match(header, /security definer/);
  assert.match(body, /v_uid uuid := auth\.uid\(\);/);
  assert.match(body, /if not public\.push_endpoint_ok\(p_endpoint\)/);
  assert.match(body, /limit 10\);/);
  assert.match(fn("delete_push_subscription").body, /where user_id = auth\.uid\(\) and endpoint = p_endpoint;/);
});

test("reply/mention trigger: only when the member has a device and replies on, and never blocks the comment", () => {
  const { body } = fn("notifications_push_trg");
  assert.match(body, /new\.type in \('reply', 'mention'\)/);
  assert.match(body, /exists \(select 1 from public\.push_subscriptions s where s\.user_id = new\.user_id\)/);
  assert.match(body, /exception when others then\s+raise warning/);
  assert.match(code, /create trigger notifications_push\s+after insert on public\.notifications\s+for each row execute function public\.notifications_push_trg\(\);/);
});

test("queue: secret and URL from Vault, async pg_net call, claim is atomic", () => {
  const enqueue = fn("push_enqueue").body;
  assert.match(enqueue, /from vault\.decrypted_secrets where name = 'push_function_url'/);
  assert.match(enqueue, /from vault\.decrypted_secrets where name = 'push_webhook_secret'/);
  assert.match(enqueue, /on conflict \(kind, ref_id\) do nothing/);
  assert.match(enqueue, /perform net\.http_post\(/);
  assert.match(enqueue, /'x-push-secret', v_secret/);
  assert.match(fn("push_claim_job").body, /update public\.push_jobs set claimed_at = now\(\) where id = p_job and claimed_at is null returning \* into j;/);
  assert.match(fn("push_claim_job").body, /coalesce\(c\.hidden, false\) = false/, "hidden comments are not pushed");
  assert.match(code, /extensions\.gen_random_bytes\(32\)/, "webhook secret is random and made in the database");
});

test("announcements: admins only, live only, once each, 3 per 24 hours", () => {
  const { body } = fn("admin_push_announcement");
  assert.match(body, /if not public\.is_admin\(\) then/);
  assert.match(body, /a\.status <> 'published'/);
  assert.match(body, /detail = 'ALREADY_SENT'/);
  assert.match(body, /interval '24 hours'\) >= 3/);
});

test("rollback is spelled out and PostgREST reloads", () => {
  assert.match(sql, /-- Rollback: drop trigger notifications_push on public\.notifications;/);
  assert.match(code, /notify pgrst, 'reload schema';\s*$/);
});
