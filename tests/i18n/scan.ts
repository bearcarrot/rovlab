// Source scanner for the bilingual UI (plan Task 3): finds Thai UI strings, works out which English pack each file
// belongs to, and reads the packs. Used by tests/i18n/coverage.test.ts and scripts/i18n-report.ts.
import ts from "typescript";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { normalizeKey, packKey, type Pack } from "../../src/i18n/t.ts";

export type ThaiString = { file: string; line: number; key: string; kind: "literal" | "t-arg" | "jsx-text" | "jsx-attr" | "template" };

const THAI = /[฀-๿]/;
const EXTS = [".ts", ".tsx", "/index.ts", "/index.tsx"];

const posix = (p: string) => p.split(sep).join("/");

export function inScope(path: string): boolean {
  const p = posix(path);
  if (!p.startsWith("src/") || !/\.tsx?$/.test(p) || p.endsWith(".d.ts")) return false;
  if (p.startsWith("src/i18n/") || p.startsWith("src/features/admin/") || p.startsWith("src/data/")) return false;
  return !/^src\/pages\/Admin[^/]*\.tsx$/.test(p);
}

function parse(path: string, source: string): ts.SourceFile {
  return ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

const isTCall = (n: ts.Node): n is ts.CallExpression =>
  ts.isCallExpression(n) && ts.isIdentifier(n.expression) && (n.expression.text === "t" || n.expression.text === "tr");

const FUNCTION_LIKE = (n: ts.Node) =>
  ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n) ||
  ts.isConstructorDeclaration(n) || ts.isGetAccessorDeclaration(n) || ts.isSetAccessorDeclaration(n) ||
  ts.isClassDeclaration(n) || ts.isClassExpression(n);

function skippedLiteral(n: ts.Node): boolean {
  const p = n.parent;
  if (!p) return false;
  if ((ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) && p.moduleSpecifier === n) return true;
  if (ts.isExternalModuleReference(p) || ts.isLiteralTypeNode(p)) return true;
  if (ts.isCallExpression(p) && p.expression.kind === ts.SyntaxKind.ImportKeyword) return true;
  if ((ts.isPropertyAssignment(p) || ts.isPropertySignature(p) || ts.isEnumMember(p)) && p.name === n) return true;
  return false;
}

export function scanFile(path: string, source: string): { strings: ThaiString[]; moduleScopeT: number[] } {
  const sf = parse(path, source);
  const lines = source.split("\n");
  const strings: ThaiString[] = [];
  const moduleScopeT: number[] = [];
  const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const ignored = (n: ts.Node) => (lines[lineOf(n) - 1] ?? "").includes("i18n-ignore");
  const add = (n: ts.Node, key: string, kind: ThaiString["kind"]) => {
    if (!ignored(n)) strings.push({ file: path, line: lineOf(n), key, kind });
  };

  const visit = (n: ts.Node, inFunction: boolean) => {
    if (isTCall(n) && !inFunction && !ignored(n)) moduleScopeT.push(lineOf(n));
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && THAI.test(n.text) && !skippedLiteral(n)) {
      const p = n.parent;
      if (p && isTCall(p) && p.arguments[0] === n) {
        const ctx = p.arguments[2];
        add(n, packKey(n.text, ctx && ts.isStringLiteralLike(ctx) ? ctx.text : undefined), "t-arg");
      } else if (p && ts.isJsxAttribute(p)) add(n, normalizeKey(n.text), "jsx-attr");
      else add(n, normalizeKey(n.text), "literal");
    } else if (ts.isJsxText(n) && THAI.test(n.text)) {
      add(n, normalizeKey(n.text), "jsx-text");
    } else if (ts.isTemplateExpression(n)) {
      const text = n.head.text + n.templateSpans.map((s, i) => `{${i}}${s.literal.text}`).join("");
      if (THAI.test(text)) add(n, normalizeKey(text), "template");
    }
    ts.forEachChild(n, (c) => visit(c, inFunction || FUNCTION_LIKE(n)));
  };
  visit(sf, false);
  return { strings, moduleScopeT };
}

export function listSourceFiles(root: string, dir = "src"): string[] {
  const out: string[] = [];
  const walk = (rel: string) => {
    const abs = join(root, rel);
    if (!existsSync(abs)) return;
    for (const name of readdirSync(abs)) {
      const r = `${rel}/${name}`;
      if (statSync(join(root, r)).isDirectory()) walk(r);
      else if (/\.tsx?$/.test(name) && !name.endsWith(".d.ts")) out.push(r);
    }
  };
  walk(dir);
  return out.sort();
}

function resolveImport(root: string, fromRel: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = join(root, "src", spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(join(root, dirname(fromRel)), spec);
  else return null;
  const candidates = /\.tsx?$/.test(base) ? [base] : EXTS.map((e) => base + e);
  for (const c of candidates) if (existsSync(c) && statSync(c).isFile()) return posix(relative(root, c));
  return null;
}

function importsOf(root: string, rel: string): string[] {
  const sf = parse(rel, readFileSync(join(root, rel), "utf8"));
  const specs: string[] = [];
  const visit = (n: ts.Node) => {
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) specs.push(n.moduleSpecifier.text);
    else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) specs.push(n.arguments[0].text);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return specs.map((s) => resolveImport(root, rel, s)).filter((r): r is string => r !== null);
}

/** file (root-relative, posix) → pack name. Shared or shell-reachable files → "shell". Unreached files are absent. */
export function packOwners(root: string, opts: { app?: string; main?: string } = {}): Map<string, string> {
  const app = opts.app ?? "src/App.tsx";
  const main = opts.main ?? "src/main.tsx";
  const appSource = readFileSync(join(root, app), "utf8");
  const routeRoots = new Map<string, string | null>(); // file → pack (null = route without a pack, e.g. AdminHub)
  for (const m of appSource.matchAll(/lazyNamed\(\(\) => import\("([^"]+)"\), "\w+"(?:, "(\w+)")?\)/g)) {
    const file = resolveImport(root, app, m[1]);
    if (file && !routeRoots.has(file)) routeRoots.set(file, m[2] ?? null);
  }
  const graph = new Map<string, string[]>();
  const edges = (f: string) => {
    let e = graph.get(f);
    if (!e) graph.set(f, (e = importsOf(root, f)));
    return e;
  };
  const owners = new Map<string, Set<string>>();
  const walk = (starts: string[], owner: string) => {
    const seen = new Set<string>();
    const queue = [...starts];
    while (queue.length) {
      const f = queue.shift()!;
      if (seen.has(f)) continue;
      seen.add(f);
      (owners.get(f) ?? owners.set(f, new Set()).get(f)!).add(owner);
      for (const next of edges(f)) if (!routeRoots.has(next) || starts.includes(next)) queue.push(next);
    }
  };
  const byPack = new Map<string, string[]>();
  for (const [file, pack] of routeRoots) if (pack) byPack.set(pack, [...(byPack.get(pack) ?? []), file]);
  for (const [pack, files] of byPack) walk(files, pack);
  walk([main], "shell");
  const result = new Map<string, string>();
  for (const [file, set] of owners) {
    // shell: reached from main.tsx (the first render needs it); common: shared by several lazy routes only.
    const [only] = set;
    result.set(file, set.has("shell") ? "shell" : set.size === 1 ? only : "common");
  }
  return result;
}

export async function readPacks(root: string): Promise<Map<string, Pack>> {
  const dir = join(root, "src/i18n/en");
  const packs = new Map<string, Pack>();
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".ts")).sort()) {
    const mod = (await import(pathToFileURL(join(dir, name)).href)) as { default: Pack };
    packs.set(name.slice(0, -3), mod.default);
  }
  return packs;
}

/** Everything the coverage test and the report need, computed once. */
export async function scanRepo(root: string) {
  const files = listSourceFiles(root).filter(inScope);
  const scans = new Map(files.map((f) => [f, scanFile(f, readFileSync(join(root, f), "utf8"))] as const));
  const owners = packOwners(root);
  const packs = await readPacks(root);
  // key → packs of the reached files that use it
  const usedBy = new Map<string, Set<string>>();
  for (const [file, scan] of scans) {
    const owner = owners.get(file);
    for (const s of scan.strings) {
      if (s.kind === "template") continue;
      const set = usedBy.get(s.key) ?? usedBy.set(s.key, new Set()).get(s.key)!;
      if (owner) set.add(owner);
    }
  }
  const targetPack = (key: string) => {
    const set = usedBy.get(key);
    if (!set || set.size === 0 || set.has("shell")) return "shell";
    if (set.size > 1) return "common";
    const [only] = set;
    return only;
  };
  // A route file can read its own pack, common (loaded with every route) and shell; shell files only shell.
  const hasEnglish = (key: string, owner: string) =>
    (owner !== "shell" && (key in (packs.get(owner) ?? {}) || key in (packs.get("common") ?? {}))) || key in (packs.get("shell") ?? {});
  return { files, scans, owners, packs, usedBy, targetPack, hasEnglish };
}
