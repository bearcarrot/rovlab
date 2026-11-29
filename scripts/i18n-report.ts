// Lists Thai UI text that still needs work, for path prefixes (default: src/).
// Run: node --experimental-strip-types scripts/i18n-report.ts src/features/draft src/pages/DraftAssistant.tsx
import { fileURLToPath } from "node:url";
import { scanRepo } from "../tests/i18n/scan.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const prefixes = process.argv.slice(2).length ? process.argv.slice(2) : ["src/"];
const repo = await scanRepo(root);
const missing = new Map<string, Set<string>>();
const raw: string[] = [];
let total = 0;
for (const [file, scan] of repo.scans) {
  if (!prefixes.some((p) => file.startsWith(p))) continue;
  const owner = repo.owners.get(file);
  for (const s of scan.strings) {
    if (s.kind === "jsx-text" || s.kind === "jsx-attr" || s.kind === "template") raw.push(`${file}:${s.line} [${s.kind}] ${s.key}`);
    if (s.kind === "template" || !owner || repo.hasEnglish(s.key, owner)) continue;
    const pack = repo.targetPack(s.key);
    const set = missing.get(pack) ?? missing.set(pack, new Set()).get(pack)!;
    if (!set.has(s.key)) total++;
    set.add(s.key);
  }
  for (const line of scan.moduleScopeT) raw.push(`${file}:${line} t() at module scope`);
}
console.log(`# raw Thai to wrap: ${raw.length}`);
for (const r of raw) console.log(`#   ${r}`);
console.log(`# missing English: ${total} key(s)`);
for (const [pack, keys] of [...missing].sort()) {
  console.log(`\n// src/i18n/en/${pack}.ts (${keys.size})`);
  for (const k of keys) console.log(`  ${JSON.stringify(k)}: "",`);
}
