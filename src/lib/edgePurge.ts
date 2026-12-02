// Pure helpers for purging the Cloudflare Workers Cache in front of /api/sb (see cloudflare/request-proxy, POST /api/sb).
// No runtime imports, so tests can run them under plain Node (tests/lib/edgePurge.test.ts).

export type EdgePurgeTarget = "all" | string[];
export type EdgePurgeOutcome = "ok" | "unavailable" | "disabled" | "denied" | "rate_limited" | "failed";

export function outcomeFromStatus(status: number, body: unknown): EdgePurgeOutcome {
  if (status === 200 && (body as { ok?: unknown } | null)?.ok === true) return "ok";
  if (status === 404 || status === 405) return "unavailable"; // no Worker route (e.g. the Vercel fallback handler answered)
  if (status === 501) return "disabled"; // Worker deployed with WORKERS_CACHE off
  if (status === 401 || status === 403) return "denied";
  if (status === 429) return "rate_limited";
  return "failed";
}

// Automatic purges stay quiet when the Worker is simply not there or switched off (dev, previews, rollback);
// the admin is told only when a purge was attempted and did not go through.
// Tables that are never fetched through /api/sb on their own but are embedded in a proxied read: a write to them must purge
// the parent's cached responses. (The Worker only accepts proxied table names.)
export const PURGE_PARENT: Readonly<Record<string, string>> = {
  item_build_items: "item_builds",
  item_build_rune: "item_builds",
  item_build_enchantments: "item_builds",
};

/** Maps child tables to their parent and keeps only tables the Worker can purge (deduplicated, order kept). */
export function purgeTables(tables: readonly string[], purgeable: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const t of tables) {
    const target = PURGE_PARENT[t] ?? t;
    if (purgeable.has(target) && !out.includes(target)) out.push(target);
  }
  return out;
}

export function needsAttention(outcome: EdgePurgeOutcome): boolean {
  return outcome === "denied" || outcome === "rate_limited" || outcome === "failed";
}

type Timer = ReturnType<typeof setTimeout>;

// Collects the tables touched by admin saves and sends one purge `delayMs` after the last save. Workers Cache purges use
// the Free-tier limit (5 per minute, bursts up to 25), so editing ten rows in a row must cost one purge, not ten.
export function createPurgeQueue(
  send: (target: EdgePurgeTarget) => Promise<EdgePurgeOutcome>,
  delayMs: number,
  timers: { set: (fn: () => void, ms: number) => Timer; clear: (t: Timer) => void } = {
    set: (fn, ms) => setTimeout(fn, ms),
    clear: (t) => clearTimeout(t),
  },
) {
  let tables = new Set<string>();
  let all = false;
  let timer: Timer | null = null;
  let waiters: ((outcome: EdgePurgeOutcome) => void)[] = [];

  async function flush(): Promise<void> {
    if (timer !== null) timers.clear(timer);
    timer = null;
    if (!all && tables.size === 0) return;
    const target: EdgePurgeTarget = all ? "all" : [...tables];
    const done = waiters;
    tables = new Set();
    all = false;
    waiters = [];
    let outcome: EdgePurgeOutcome;
    try {
      outcome = await send(target);
    } catch {
      outcome = "failed";
    }
    for (const w of done) w(outcome);
  }

  function add(target: EdgePurgeTarget): Promise<EdgePurgeOutcome> {
    if (target === "all") all = true;
    else for (const t of target) tables.add(t);
    if (timer !== null) timers.clear(timer);
    timer = timers.set(() => void flush(), delayMs);
    return new Promise((resolve) => waiters.push(resolve));
  }

  return { add, flush };
}
