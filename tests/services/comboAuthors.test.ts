import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { AUTHOR_BATCH_SIZE, applyPublicAuthors, chunkOwnerIds } from "../../src/services/comboAuthors.ts";

// #541: creator identity on the Admin Combo list. Pure helpers are tested directly; the wiring is checked at source level.

type ComboRow = Parameters<typeof applyPublicAuthors>[0][number];
type AuthorRow = Parameters<typeof applyPublicAuthors>[1][number];

const combo = (over: Record<string, unknown>): ComboRow => ({
  id: "c1", ownerId: "u1", name: "n", note: "", heroIds: ["a", "b"], isPublic: true, hidden: false, isFeatured: false,
  publishedAt: null, updatedAt: "2026-12-01T00:00:00Z", author: null, authorId: null, authorHandle: null, authorAvatarUrl: null,
  authorVerifiedCategory: null, authorVerifiedRank: null, authorRankCode: null, authorIsSupporter: false, likes: 0, dislikes: 0, myValue: 0,
  ...over,
}) as unknown as ComboRow;

const author = (over: Record<string, unknown>): AuthorRow => ({
  id: "u1", handle: "nova", displayName: "Nova", avatarUrl: "https://assets.rovlab.app/a.webp", verifiedCategory: "creator",
  verifiedRank: "conqueror", rankCode: "conqueror", isSupporter: true,
  ...over,
}) as unknown as AuthorRow;

test("chunkOwnerIds: distinct non-null ids in batches of at most 100", () => {
  assert.deepEqual(chunkOwnerIds([]), []);
  assert.deepEqual(chunkOwnerIds([null, null]), [], "team-curated combos need no lookup");
  assert.deepEqual(chunkOwnerIds(["a", "b", "a", null, ""]), [["a", "b"]]);
  const many = Array.from({ length: 205 }, (_, i) => `u${i}`);
  const batches = chunkOwnerIds([...many, ...many]);
  assert.equal(AUTHOR_BATCH_SIZE, 100);
  assert.deepEqual(batches.map((b) => b.length), [100, 100, 5]);
  assert.equal(new Set(batches.flat()).size, 205);
});

test("applyPublicAuthors: fills the same creator fields the user list shows", () => {
  const [c] = applyPublicAuthors([combo({})], [author({})]);
  assert.equal(c.author, "Nova");
  assert.equal(c.authorId, "u1");
  assert.equal(c.authorHandle, "nova");
  assert.equal(c.authorAvatarUrl, "https://assets.rovlab.app/a.webp");
  assert.equal(c.authorVerifiedCategory, "creator");
  assert.equal(c.authorVerifiedRank, "conqueror");
  assert.equal(c.authorRankCode, "conqueror");
  assert.equal(c.authorIsSupporter, true);
});

test("applyPublicAuthors: private and hidden combos keep their rows and get their owner", () => {
  const rows = [combo({ id: "p", isPublic: false }), combo({ id: "h", hidden: true }), combo({ id: "f", isFeatured: true })];
  const out = applyPublicAuthors(rows, [author({})]);
  assert.deepEqual(out.map((c) => c.id), ["p", "h", "f"]);
  assert.ok(out.every((c) => c.authorHandle === "nova"));
  assert.deepEqual(out.map((c) => [c.isPublic, c.hidden, c.isFeatured]), [[false, false, false], [true, true, false], [true, false, true]]);
});

test("applyPublicAuthors: owner_id null stays unattributed and is never matched to someone else", () => {
  const [c] = applyPublicAuthors([combo({ ownerId: null })], [author({})]);
  assert.equal(c.ownerId, null);
  assert.equal(c.authorId, null);
  assert.equal(c.authorHandle, null);
  assert.equal(c.author, null);
});

test("applyPublicAuthors: an owner with no author row is left as it was; no authors returns the same list", () => {
  const rows = [combo({ ownerId: "u2" })];
  assert.equal(applyPublicAuthors(rows, []), rows);
  const [c] = applyPublicAuthors(rows, [author({ id: "u1" })]);
  assert.equal(c.authorId, null);
  assert.equal(c.authorHandle, null);
});

test("listAllCombos fetches authors in batches (no per-combo request) and degrades instead of failing", () => {
  const src = readFileSync(fileURLToPath(new URL("../../src/services/combos.ts", import.meta.url)), "utf8");
  const body = src.slice(src.indexOf("export async function listAllCombos"), src.indexOf("export interface SaveComboArgs"));
  assert.match(body, /getAdminComboAuthors\(combos\)/);
  assert.match(body, /applyPublicAuthors\(/);
  assert.doesNotMatch(body, /combos\.map\(\s*async/, "no async per-combo lookups");
  assert.ok(!body.includes("withMeta"), "the user-side meta RPC (public rows only) is not used for the admin list");
  const helper = src.slice(src.indexOf("async function getAdminComboAuthors"), src.indexOf("export async function listAllCombos"));
  assert.match(helper, /chunkOwnerIds\(/);
  assert.match(helper, /catch/, "a failed author call must not fail the whole list");
});
