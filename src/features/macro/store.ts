// Local storage for Macro Planner scenarios (#536). IndexedDB only: no Supabase table, RPC or Edge Function, nothing is sent
// anywhere. Saving, renaming, duplicating, deleting and loading a scenario never makes a network request.
//
// Same interface for IndexedDB (the app) and memory (tests, and the fallback when IndexedDB is unavailable, e.g. some private
// modes: the planner still works, it just cannot keep the scenario after a refresh and says so).
// Every record read from disk goes through sanitizeScenario(), so a damaged or hand-edited record is skipped, never crashes the page.

import { sanitizeScenario } from "./scenarioJson.ts";
import type { Scenario } from "./scenario.ts";

export const DB_NAME = "rovlab-macro";
export const STORE_NAME = "scenarios";
export const DB_VERSION = 1;
export const MAX_SCENARIOS = 50;

export interface ScenarioSummary {
  id: string;
  name: string;
  updatedAt: number;
  steps: number;
}

export interface ScenarioStore {
  /** Newest first. Damaged records are left out. */
  list(): Promise<ScenarioSummary[]>;
  get(id: string): Promise<Scenario | null>;
  /** Insert or replace. Rejects with Error("scenario_limit") when a NEW scenario would be the 51st. */
  put(scenario: Scenario): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Stored shape: summary fields next to the data so a list needs no parsing of every Step. */
interface StoredRecord {
  id: string;
  name: string;
  updatedAt: number;
  steps: number;
  data: Scenario;
}

const toRecord = (s: Scenario): StoredRecord => ({ id: s.id, name: s.name, updatedAt: s.updatedAt, steps: s.steps.length, data: s });

// Ids that come out of sanitizeScenario() when a record has none are never used: a stored scenario keeps its own id.
const noNewIds = (): string => {
  throw new Error("record_without_valid_ids");
};

/** Record -> scenario, or null when it is damaged. A record whose ids are bad is dropped rather than repaired with new ones. */
export function readRecord(raw: unknown): Scenario | null {
  const data = (raw as { data?: unknown } | null)?.data;
  try {
    return sanitizeScenario(data, noNewIds, 0, true);
  } catch {
    return null;
  }
}

const summarize = (s: Scenario): ScenarioSummary => ({ id: s.id, name: s.name, updatedAt: s.updatedAt, steps: s.steps.length });
const newestFirst = (a: ScenarioSummary, b: ScenarioSummary) => b.updatedAt - a.updatedAt;

export function createMemoryStore(): ScenarioStore {
  const rows = new Map<string, StoredRecord>();
  return {
    async list() {
      return [...rows.values()]
        .map((r) => readRecord(r))
        .filter((s): s is Scenario => s !== null)
        .map(summarize)
        .sort(newestFirst);
    },
    async get(id) {
      const row = rows.get(id);
      return row ? readRecord(structuredClone(row)) : null;
    },
    async put(scenario) {
      if (!rows.has(scenario.id) && rows.size >= MAX_SCENARIOS) throw new Error("scenario_limit");
      rows.set(scenario.id, structuredClone(toRecord(scenario)));
    },
    async remove(id) {
      rows.delete(id);
    },
  };
}

export function createIdbStore(factory?: IDBFactory): ScenarioStore {
  let opened: Promise<IDBDatabase> | null = null;

  const open = (): Promise<IDBDatabase> => {
    if (opened) return opened;
    const idb = factory ?? (typeof indexedDB === "undefined" ? undefined : indexedDB);
    if (!idb) return Promise.reject(new Error("indexeddb_unavailable"));
    opened = new Promise<IDBDatabase>((resolve, reject) => {
      const req = idb.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) req.result.createObjectStore(STORE_NAME, { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("indexeddb_open_failed"));
      req.onblocked = () => reject(new Error("indexeddb_blocked"));
    });
    // a failed open can be tried again on the next call
    opened.catch(() => {
      opened = null;
    });
    return opened;
  };

  /** One transaction; resolves when it has committed (not just when the request succeeded). */
  const run = async <T,>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      const req = work(tx.objectStore(STORE_NAME));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? req.error ?? new Error("indexeddb_failed"));
      tx.onabort = () => reject(tx.error ?? new Error("indexeddb_aborted"));
    });
  };

  return {
    async list() {
      const rows = await run<unknown[]>("readonly", (s) => s.getAll());
      return rows
        .map((r) => readRecord(r))
        .filter((s): s is Scenario => s !== null)
        .map(summarize)
        .sort(newestFirst);
    },
    async get(id) {
      const row = await run<unknown>("readonly", (s) => s.get(id));
      return row ? readRecord(row) : null;
    },
    async put(scenario) {
      const existing = await run<unknown>("readonly", (s) => s.get(scenario.id));
      if (!existing) {
        const count = await run<number>("readonly", (s) => s.count());
        if (count >= MAX_SCENARIOS) throw new Error("scenario_limit");
      }
      await run<IDBValidKey>("readwrite", (s) => s.put(toRecord(scenario)));
    },
    async remove(id) {
      await run<undefined>("readwrite", (s) => s.delete(id));
    },
  };
}

/**
 * The store the app uses: IndexedDB when it opens, otherwise memory (the planner keeps working for this visit, and `persistent`
 * is false so the page can warn that a refresh will lose the scenario).
 */
export async function openScenarioStore(): Promise<{ store: ScenarioStore; persistent: boolean }> {
  const idb = createIdbStore();
  try {
    await idb.list();
    return { store: idb, persistent: true };
  } catch {
    return { store: createMemoryStore(), persistent: false };
  }
}
