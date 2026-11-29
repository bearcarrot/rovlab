// t("ไทย"): the Thai text is the key (spec §6.2). Thai mode returns it unchanged (after {var} interpolation);
// English mode looks it up in the packs that were loaded, and falls back to the Thai.
// Never call t() at module scope: packs load after modules are evaluated.
// Imported by node tests: relative .ts imports only.
import { lang, type Lang } from "./lang.ts";
import { hashKey } from "./hash.ts";

// Anything a template literal accepted before the conversion to t() (rendered with String(), as `${x}` did).
export type Vars = Record<string, unknown>;
export type EnValue = string | ((vars: Vars) => string);
export type Pack = Record<string, EnValue>;

// Keyed by hashKey(packKey): production packs arrive prehashed (vite.config.ts), others are hashed here.
const entries = new Map<string, EnValue>();
const warned = new Set<string>();

export function normalizeKey(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export function packKey(th: string, ctx?: string): string {
  return ctx ? `${ctx}::${normalizeKey(th)}` : normalizeKey(th);
}

export function interpolate(s: string, vars?: Vars): string {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}

export function registerPack(p: Pack, prehashed = false): void {
  for (const [k, v] of Object.entries(p)) entries.set(prehashed ? k : hashKey(k), v);
}

export function _resetPacks(): void {
  entries.clear();
  warned.clear();
}

export function translate(lng: Lang, th: string, vars?: Vars, ctx?: string): string {
  // t(LABEL[x]) with an unknown x: render nothing, as {LABEL[x]} did before, instead of throwing.
  if (typeof th !== "string") return th;
  if (lng === "th") return interpolate(th, vars);
  const value = (ctx ? entries.get(hashKey(packKey(th, ctx))) : undefined) ?? entries.get(hashKey(packKey(th)));
  if (value === undefined) {
    const key = packKey(th, ctx);
    if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV && !warned.has(key)) {
      warned.add(key);
      console.warn(`[i18n] missing English: ${key}`);
    }
    return interpolate(th, vars);
  }
  return interpolate(typeof value === "function" ? value(vars ?? {}) : value, vars);
}

export function t(th: string, vars?: Vars, ctx?: string): string {
  return translate(lang, th, vars, ctx);
}
