import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { adminProfilePath, recentCommentPath, recentContentPath, splitContactLinks } from "../../src/features/admin/userDetailLinks.ts";
import { uuidToShortId } from "../../src/features/share/shareId.ts";

// #540: link mapping and permissions for Admin → User Detail.

const ID = "3f2a9c1e-7b44-4d0a-9e1f-0c5d8a6b2e71";
const USER = "0a1b2c3d-1111-4222-8333-444455556666";

test("adminProfilePath: /@handle when valid, /players/:id otherwise", () => {
  assert.equal(adminProfilePath({ id: USER, handle: "nova_01" }), "/@nova_01");
  assert.equal(adminProfilePath({ id: USER, handle: "@nova_01" }), "/@nova_01");
  assert.equal(adminProfilePath({ id: USER, handle: null }), `/players/${USER}`);
  assert.equal(adminProfilePath({ id: USER, handle: "ab" }), `/players/${USER}`, "too short to be a handle");
  assert.equal(adminProfilePath({ id: USER, handle: "bad handle!" }), `/players/${USER}`);
});

test("splitContactLinks: only official https links become icons, the rest stay inert text", () => {
  const { openable, unverified } = splitContactLinks([
    { app: "line", url: "https://line.me/ti/p/~nova" },
    { app: "facebook", url: "https://www.facebook.com/nova.gg" },
    { app: "line", url: "http://line.me/ti/p/~nova" },
    { app: "discord", url: "https://evil.example/invite" },
    { app: "myspace", url: "https://myspace.com/nova" },
    { app: "tiktok", url: "javascript:alert(1)" },
  ]);
  assert.deepEqual(openable.map((l) => l.app), ["line", "facebook"]);
  assert.ok(openable.every((l) => l.url.startsWith("https://")));
  assert.deepEqual(unverified.map((l) => l.app), ["line", "discord", "myspace", "tiktok"]);
  assert.deepEqual(splitContactLinks([]), { openable: [], unverified: [] });
});

test("recentContentPath: published, visible Build / Draft / Tier List get their detail routes", () => {
  const ok = { isPublic: true, hidden: false, id: ID };
  assert.equal(recentContentPath({ ...ok, kind: "build" }), `/build/view/${ID}`);
  assert.equal(recentContentPath({ ...ok, kind: "draft" }), `/draft/${uuidToShortId(ID)}`);
  assert.equal(recentContentPath({ ...ok, kind: "tier_list" }), `/tier-list/${ID}`);
});

test("recentContentPath: private, hidden, Combo and malformed ids are never linked", () => {
  for (const kind of ["build", "draft", "tier_list"] as const) {
    assert.equal(recentContentPath({ kind, id: ID, isPublic: false, hidden: false }), null, `${kind} private`);
    assert.equal(recentContentPath({ kind, id: ID, isPublic: true, hidden: true }), null, `${kind} hidden`);
    assert.equal(recentContentPath({ kind, id: "../admin", isPublic: true, hidden: false }), null, `${kind} bad id`);
  }
  assert.equal(recentContentPath({ kind: "combo", id: ID, isPublic: true, hidden: false }), null, "no Combo detail route");
});

test("recentCommentPath: Hero Detail with the ?c= deep link; hidden or hero-less comments stay text", () => {
  assert.equal(recentCommentPath({ id: ID, heroSlug: "arduin", hidden: false }), `/heroes/arduin?c=${ID}`);
  assert.equal(recentCommentPath({ id: ID, heroSlug: "y-bneth", hidden: false }), `/heroes/y-bneth?c=${ID}`);
  assert.equal(recentCommentPath({ id: ID, heroSlug: "arduin", hidden: true }), null);
  assert.equal(recentCommentPath({ id: ID, heroSlug: null, hidden: false }), null);
  assert.equal(recentCommentPath({ id: ID, heroSlug: "../x?y=1", hidden: false }), null);
  assert.equal(recentCommentPath({ id: "not-a-uuid", heroSlug: "arduin", hidden: false }), null);
});

test("AdminUsers wires the helpers: profile button, shared contact view, linked content and comments", () => {
  const src = readFileSync(fileURLToPath(new URL("../../src/pages/AdminUsers.tsx", import.meta.url)), "utf8");
  assert.ok(src.includes("adminProfilePath(d)"), "profile link");
  assert.ok(src.includes("<ContactLinksView links={contacts.openable} />"), "same contact component as Public Profile");
  assert.ok(src.includes("recentContentPath(c)") && src.includes("recentCommentPath(c)"));
  assert.ok(!src.includes("<span className=\"text-text-faint\">{l.app}: </span>"), "contacts are no longer plain app: url text only");
});
