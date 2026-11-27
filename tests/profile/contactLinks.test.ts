import { test } from "node:test";
import assert from "node:assert/strict";
import { parseContactLinks } from "../../src/features/profile/contactApps.ts";

test("stored contact links render only as https links", () => {
  const links = parseContactLinks([
    { app: "facebook", url: "https://www.facebook.com/rovlab" },
    { app: "line", url: "javascript:alert(1)" },
    { app: "discord", url: "data:text/html,hi" },
    { app: "tiktok", url: "http://www.tiktok.com/@rovlab.app" },
    { app: "unknown", url: "https://example.com/x" },
  ]);
  assert.deepEqual(links, [{ app: "facebook", url: "https://www.facebook.com/rovlab" }]);
  assert.deepEqual(parseContactLinks("not an array"), []);
});
