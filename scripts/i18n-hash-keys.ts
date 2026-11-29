// Build-time transform for src/i18n/en/*.ts (spec §6.2): replaces each Thai key of `const pack: Pack = { … }`
// with hashKey(key) and adds `export const hashed = true`, so loadPacks registers it as prehashed.
// Values (strings and functions) are left exactly as written. Used by vite.config.ts and tests/i18n/hash.test.ts.
import ts from "typescript";
import { hashKey } from "../src/i18n/hash.ts";

export function hashPackKeys(source: string, fileName = "pack.ts"): string {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let pack: ts.ObjectLiteralExpression | undefined;
  for (const stmt of sf.statements) {
    if (!ts.isVariableStatement(stmt)) continue;
    for (const d of stmt.declarationList.declarations) {
      if (ts.isIdentifier(d.name) && d.name.text === "pack" && d.initializer && ts.isObjectLiteralExpression(d.initializer)) pack = d.initializer;
    }
  }
  if (!pack) throw new Error(`${fileName}: no \`const pack = { … }\` to hash`);
  const edits: { start: number; end: number; text: string }[] = [];
  for (const prop of pack.properties) {
    if (!ts.isPropertyAssignment(prop) || !(ts.isStringLiteral(prop.name) || ts.isIdentifier(prop.name))) {
      throw new Error(`${fileName}: unsupported pack entry at ${sf.getLineAndCharacterOfPosition(prop.getStart(sf)).line + 1}`);
    }
    edits.push({ start: prop.name.getStart(sf), end: prop.name.getEnd(), text: JSON.stringify(hashKey(prop.name.text)) });
  }
  let out = source;
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return `${out}\nexport const hashed = true;\n`;
}
