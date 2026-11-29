import { useSyncExternalStore } from "react";
import { DEFAULT_PRO_SOURCE_KEY, DEFAULT_PRO_SOURCE_LABEL } from "@/features/proStats/sourceKey";
import { t } from "@/i18n";

// Global stats-bucket toggle. Matches hero_stats.rank_tier values.
// "high" = Commander and above (in-game definition); "all" = every rank;
// "pro" = selected tournament source from Liquipedia; each source is stored separately.
export type RankBucket = "all" | "high" | "pro";

export const RANK_LABEL: Record<RankBucket, string> = {
  all: "ทุกแรงก์",
  high: "Commander ขึ้นไป",
  pro: "RoV Pro League",
};

const STORAGE_KEY = "rovlab.rank";
const PRO_SOURCE_KEY = "rovlab.pro-source";
const PRO_SOURCE_LABEL_KEY = "rovlab.pro-source-label";

function isRank(v: unknown): v is RankBucket {
  return v === "all" || v === "high" || v === "pro";
}

// Priority: ?rank=high in the URL (shareable link) > last choice in localStorage > "all".
function initialRank(): RankBucket {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("rank");
    if (isRank(fromUrl)) return fromUrl;
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isRank(stored)) return stored;
  } catch {
    // storage/URL unavailable — fall through to default
  }
  return "all";
}

let current: RankBucket = initialRank();
let currentProSource = (() => {
  try { return window.localStorage.getItem(PRO_SOURCE_KEY) || DEFAULT_PRO_SOURCE_KEY; } catch { return DEFAULT_PRO_SOURCE_KEY; }
})();
let currentProSourceLabel = (() => {
  try { return window.localStorage.getItem(PRO_SOURCE_LABEL_KEY) || DEFAULT_PRO_SOURCE_LABEL; } catch { return DEFAULT_PRO_SOURCE_LABEL; }
})();
const listeners = new Set<() => void>();

export function getRank(): RankBucket {
  return current;
}

export function getProSource(): string {
  return currentProSource;
}

export function getProSourceLabel(): string {
  return currentProSourceLabel;
}

export function setProSource(sourceKey: string, label: string) {
  if (!sourceKey || !label || (sourceKey === currentProSource && label === currentProSourceLabel)) return;
  currentProSource = sourceKey;
  currentProSourceLabel = label;
  try {
    window.localStorage.setItem(PRO_SOURCE_KEY, sourceKey);
    window.localStorage.setItem(PRO_SOURCE_LABEL_KEY, label);
  } catch { /* ignore unavailable storage */ }
  listeners.forEach((listener) => listener());
}

export function getRankLabel(rank: RankBucket): string {
  return rank === "pro" ? currentProSourceLabel : t(RANK_LABEL[rank]);
}

export function setRank(next: RankBucket) {
  if (next === current) return;
  current = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // ignore
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useRank(): RankBucket {
  return useSyncExternalStore(subscribe, getRank, getRank);
}

export function useProSource(): string {
  return useSyncExternalStore(subscribe, getProSource, getProSource);
}

export function useProSourceLabel(): string {
  return useSyncExternalStore(subscribe, getProSourceLabel, getProSourceLabel);
}
