// App entry point for i18n. Modules imported by node tests must import ./t.ts or ./lang.ts by relative path instead.
import { loadPacks as loadWith, type PackLoader } from "./loadPacks.ts";
import type { PackName } from "./packs.ts";
import type { Pack } from "./t.ts";

export { lang, locale, setLang, LANG_KEY, type Lang } from "./lang.ts";
export { t, type Vars } from "./t.ts";
export type { PackName } from "./packs.ts";

// One lazy chunk per pack file; only requested in English mode.
const GLOB: Record<string, PackLoader> = import.meta.glob<{ default: Pack; hashed?: boolean }>("./en/*.ts");
const LOADERS: Record<string, PackLoader> = Object.fromEntries(
  Object.entries(GLOB).map(([path, load]) => [path.slice("./en/".length, -".ts".length), load]),
);

export function loadPacks(names: readonly PackName[]): Promise<void> {
  return loadWith(names, LOADERS);
}
