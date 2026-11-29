// Short, stable key for a pack entry (FNV-1a 32-bit over UTF-16 code units, base36, at most 7 chars).
// The production build stores pack keys this way (scripts/i18n-hash-keys.ts) and t() looks them up the same way,
// so the English packs don't carry the Thai text twice. tests/i18n/hash.test.ts checks for collisions.
// Imported by node tests and vite.config.ts: no imports.
export function hashKey(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
