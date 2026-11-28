// Compares two checks.sql outputs ("label<TAB>json" per line). Keys named in ALLOW may appear only in "after".
// Exit 0 + "PASS" when everything else is identical, otherwise prints the differences and exits 1.
import { readFileSync } from "node:fs";

const [beforePath, afterPath] = process.argv.slice(2);
const allow = new Set((process.env.ALLOW ?? "").split(",").map((s) => s.trim()).filter(Boolean));

function parse(path) {
  const out = new Map();
  for (const line of readFileSync(path, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const tab = line.indexOf("\t");
    if (tab < 0) throw new Error(`malformed line in ${path}: ${line.slice(0, 80)}`);
    out.set(line.slice(0, tab), JSON.parse(line.slice(tab + 1)));
  }
  return out;
}

// Drops allowed keys at any depth so a new column (or a new key inside a jsonb object) does not count as a difference.
function strip(value) {
  if (Array.isArray(value)) return value.map(strip);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).filter(([k]) => !allow.has(k)).map(([k, v]) => [k, strip(v)]));
  }
  return value;
}

const before = parse(beforePath);
const after = parse(afterPath);
const problems = [];
for (const label of new Set([...before.keys(), ...after.keys()])) {
  if (!before.has(label) || !after.has(label)) {
    problems.push(`${label}: present only ${before.has(label) ? "before" : "after"}`);
    continue;
  }
  // An ACL is a set of grants: the order of entries depends only on grant order and means nothing.
  const norm = (v) => (label.startsWith("acl:") && typeof v === "string" ? v.replace(/^\{|\}$/g, "").split(",").sort().join(",") : v);
  const a = JSON.stringify(norm(strip(before.get(label))));
  const b = JSON.stringify(norm(strip(after.get(label))));
  if (a !== b) problems.push(`${label}:\n  before ${a.slice(0, 600)}\n  after  ${b.slice(0, 600)}`);
}

if (problems.length) {
  console.log(`FAIL (${problems.length} difference${problems.length > 1 ? "s" : ""})\n${problems.join("\n")}`);
  process.exit(1);
}
console.log(`PASS (${before.size} checks)`);
