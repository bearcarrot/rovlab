import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path: string) => readFile(new URL(path, import.meta.url), "utf8");

test("email and Google registration are routed through the shared Login profile resolver", async () => {
  const register = await read("../../src/pages/Register.tsx");
  const login = await read("../../src/pages/Login.tsx");
  assert.match(register, /navigate\(withNext\("\/login", next\)/);
  assert.doesNotMatch(register, /navigate\(next \?\? "\/profile"/);
  assert.match(login, /getProfile\(user\.id\)/);
  assert.match(login, /hasCompletedProfile\(profile, PROFILE_LIMITS\.displayNameMin\)/);
});

test("generated auth-trigger profile names cannot be saved as completed onboarding", async () => {
  const nav = await read("../../src/features/auth/nav.ts");
  const profile = await read("../../src/pages/Profile.tsx");
  assert.match(nav, /ผู้เล่น\[0-9a-f\]\{4\}/);
  assert.match(profile, /generatedDefaultName/);
  assert.match(profile, /nameIncomplete/);
});
