import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Run: node --experimental-strip-types --test tests/maintenance/service.test.ts
// STATIC CHECKS: these files import the Supabase client / React via the "@/" alias, so they cannot be executed here.
const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
const service = read("src/services/maintenance.ts");
const store = read("src/features/maintenance/store.ts");
const app = read("src/App.tsx");
const admin = read("src/pages/AdminMaintenance.tsx");

test("MS1 visitors read the edge copy and correct its server time with the Age header", () => {
  // first from the announcement snapshot (one request for both; Age applied there), then the maintenance-only endpoint
  const pub = service.slice(service.indexOf("export async function fetchPublicMaintenance"));
  assert.ok(pub.indexOf("fetchSnapshotMaintenance()") < pub.indexOf('fetch("/api/sb?t=maintenance_snapshot"'));
  assert.ok(service.includes('fetch("/api/sb?t=maintenance_snapshot"'));
  assert.match(service, /serverNowWithAge\(result\.serverNow,\s*response\.headers\.get\("age"\)\)/);
  assert.match(store, /fetchConfig:\s*fetchPublicMaintenance/);
});

test("MS2 admins, dev and a failed edge read go straight to rpc get_maintenance", () => {
  const pub = service.slice(service.indexOf("export async function fetchPublicMaintenance"));
  assert.match(pub, /if \(!import\.meta\.env\.PROD \|\| isCacheBypassed\(\)\) return fetchMaintenance\(\);/);
  assert.match(pub, /catch \{\s*return fetchMaintenance\(\);/);
  assert.match(admin, /useAsync\(\(\) => fetchMaintenance\(\)/); // the admin tab never reads the cached copy
});

test("MS3 every admin save/disable purges the edge copy, only after the RPC succeeded", () => {
  for (const fn of ["saveMaintenance", "disableMaintenance"]) {
    const body = service.slice(service.indexOf(`export async function ${fn}`)).split(/\nexport /)[0];
    const err = body.indexOf("if (error) throw");
    const purge = body.indexOf('queueEdgePurge(["maintenance"])');
    assert.ok(err > 0 && purge > err, `${fn}: purge after the error check`);
  }
});

test("MS4 the gate wraps every route again", () => {
  assert.ok(app.includes('import { MaintenanceGate } from "@/features/maintenance/MaintenanceGate"'));
  assert.match(app, /<MaintenanceGate>\s*<Routes>[\s\S]*<\/Routes>\s*<\/MaintenanceGate>/);
});
