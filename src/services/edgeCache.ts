import { supabase } from "@/lib/supabase";
import { PROXY_TABLES } from "@/lib/restProxy";
import {
  createPurgeQueue,
  needsAttention,
  outcomeFromStatus,
  purgeTables,
  type EdgePurgeOutcome,
  type EdgePurgeTarget,
} from "@/lib/edgePurge";

// Cloudflare Workers Cache keeps public /api/sb reads (heroes, stats, tier lists, announcements, maintenance…) for hours to days, so an admin save
// must purge them or visitors keep the old copy. The Worker checks is_admin with the admin's own token before purging.
// Admins themselves always read straight from Supabase (cache bypass), so this only affects what visitors see.

const PURGEABLE = new Set<string>([...PROXY_TABLES, "announcements", "maintenance"]);
const BATCH_MS = 4000;

export function isEdgeCachedTable(table: string): boolean {
  return PURGEABLE.has(table);
}

export async function purgeEdgeCache(target: EdgePurgeTarget): Promise<EdgePurgeOutcome> {
  if (!import.meta.env.PROD) return "unavailable"; // dev server has no Worker in front
  const { data } = await supabase.auth.getSession(); // stored session, no network call
  const token = data.session?.access_token;
  if (!token) return "denied";
  try {
    const res = await fetch("/api/sb", {
      method: "POST",
      keepalive: true, // still sent if the admin closes the tab right after saving
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ purge: target }),
    });
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return outcomeFromStatus(res.status, body);
  } catch {
    return "unavailable";
  }
}

const problemListeners = new Set<(outcome: EdgePurgeOutcome) => void>();

/** AdminHub shows a toast when an automatic purge fails (one per batch). Returns the unsubscribe function. */
export function onEdgePurgeProblem(listener: (outcome: EdgePurgeOutcome) => void): () => void {
  problemListeners.add(listener);
  return () => {
    problemListeners.delete(listener);
  };
}

const queue = createPurgeQueue(async (target) => {
  const outcome = await purgeEdgeCache(target);
  if (needsAttention(outcome)) problemListeners.forEach((l) => l(outcome));
  return outcome;
}, BATCH_MS);

/** Call after an admin write succeeds. Tables that are not edge-cached are ignored; saves are batched into one purge. */
export function queueEdgePurge(target: EdgePurgeTarget): void {
  const t = target === "all" ? "all" : purgeTables(target, PURGEABLE);
  if (t !== "all" && t.length === 0) return;
  void queue.add(t);
}

// Leaving the page: send the pending purge now instead of losing it with the timer.
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void queue.flush();
  });
}
