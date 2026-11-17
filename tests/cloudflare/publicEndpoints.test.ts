import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bangkokDayWindow,
  parsePublicAccounts,
  parsePublicSponsors,
  parsePublicVisitors,
} from "../../cloudflare/request-proxy/src/index.ts";

const ID = "0b6f5d4e-3c1a-4e8b-9f21-7a5c2d9e1b30";
const sponsor = {
  id: ID,
  name: "Acme Gaming",
  tagline: "Gear for gamers",
  logo_url: "https://assets.rovlab.app/sponsors/acme.webp",
  link_url: "https://acme.example/rov",
};

function visitors(...ips: string[]) {
  return {
    data: {
      viewer: {
        zones: [{
          httpRequestsAdaptiveGroups: ips.map((clientIP) => ({ dimensions: { clientIP } })),
        }],
      },
    },
  };
}

test("public visitors: counts distinct client IP groups and rejects malformed or capped analytics results", () => {
  assert.equal(parsePublicVisitors(visitors("1.1.1.1", "2.2.2.2")), 2);
  assert.equal(parsePublicVisitors(visitors()), 0);
  assert.equal(parsePublicVisitors({ errors: [{ message: "denied" }] }), null);
  assert.equal(parsePublicVisitors({ data: { viewer: { zones: [{}] } } }), null);
  assert.equal(parsePublicVisitors(visitors("1.1.1.1", "")), null);
  assert.equal(parsePublicVisitors(visitors(...Array.from({ length: 10_000 }, (_, i) => \`10.0.0.\${i}\`))), null);
});

test("public visitors: uses the exact Bangkok calendar-day boundary", () => {
  assert.deepEqual(bangkokDayWindow(Date.parse("2026-11-03T17:00:00.000Z")), {
    day: "2026-11-04",
    start: "2026-11-03T17:00:00.000Z",
    end: "2026-11-03T17:00:00.000Z",
  });
});

test("public stats: accepts only safe non-negative integer counts", () => {
  assert.equal(parsePublicAccounts(1200), 1200);
  assert.equal(parsePublicAccounts(0), 0);
  assert.equal(parsePublicAccounts(-1), null);
  assert.equal(parsePublicAccounts(1.5), null);
  assert.equal(parsePublicAccounts(Number.MAX_SAFE_INTEGER + 1), null);
  assert.equal(parsePublicAccounts("1200"), null);
});

test("public sponsors: strips unapproved fields, rejects unsafe links and restricts logos to R2", () => {
  const parsed = parsePublicSponsors([
    { ...sponsor, created_by: "must-not-leak", status: "published" },
    { ...sponsor, id: "not-a-uuid" },
    { ...sponsor, link_url: "javascript:alert(1)" },
    { ...sponsor, link_url: "http://acme.example" },
    { ...sponsor, logo_url: "https://evil.example/logo.png" },
    { ...sponsor, logo_url: "https://assets.rovlab.app/logo.svg" },
    null,
  ]);
  assert.deepEqual(parsed, [
    sponsor,
    { ...sponsor, logo_url: null },
    { ...sponsor, logo_url: null },
  ]);
  assert.equal(parsePublicSponsors([])?.length, 0);
});

test("public sponsors: caps the response at six validated rows", () => {
  const rows = Array.from({ length: 9 }, (_, i) => ({
    ...sponsor,
    id: \`0b6f5d4e-3c1a-4e8b-9f21-7a5c2d9e1b\${i}\`,
  }));
  assert.equal(parsePublicSponsors(rows)?.length, 6);
});
