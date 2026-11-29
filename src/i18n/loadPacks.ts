// Loads English packs (English users only) and registers them. Never rejects: a pack that fails to load
// just leaves its strings in Thai, so the app always renders (spec §6.2). Node-safe: loaders are injected.
import { lang, type Lang } from "./lang.ts";
import { registerPack, type Pack } from "./t.ts";
import type { PackName } from "./packs.ts";

export type PackLoader = () => Promise<{ default: Pack }>;

export function loadPacks(names: readonly PackName[], loaders: Record<string, PackLoader>, lng: Lang = lang): Promise<void> {
  if (lng === "th" || names.length === 0) return Promise.resolve();
  return Promise.all(
    names.map((name) => {
      const load = loaders[name];
      if (!load) return undefined;
      return load().then(
        (m) => registerPack(m.default),
        () => undefined,
      );
    }),
  ).then(() => undefined);
}
