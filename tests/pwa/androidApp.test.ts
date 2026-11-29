import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { ANDROID_APP_PACKAGE, detectAndroidApp, stripSourceParam } from "../../src/features/pwa/androidApp.ts";

// Run: node --experimental-strip-types --test tests/pwa/androidApp.test.ts
const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const twa = JSON.parse(read("android/twa-manifest.json")) as Record<string, unknown> & {
  shortcuts: { url: string; chosenIconUrl: string }[];
  signingKey: { path: string; alias: string };
};
const web = JSON.parse(read("public/manifest.webmanifest")) as Record<string, unknown> & {
  shortcuts: { url: string }[];
};

test("detects the Google Play app from the start URL marker, the app referrer or the stored session flag", () => {
  assert.equal(detectAndroidApp("?source=twa", "", null), true);
  assert.equal(detectAndroidApp("?tab=x&source=twa", "", null), true);
  assert.equal(detectAndroidApp("", "android-app://app.rovlab", null), true);
  assert.equal(detectAndroidApp("", "android-app://app.rovlab/", null), true);
  assert.equal(detectAndroidApp("", "", "1"), true);
});

test("normal web visits are not the app", () => {
  assert.equal(detectAndroidApp("", "", null), false);
  assert.equal(detectAndroidApp("?source=web", "https://www.google.com/", null), false);
  assert.equal(detectAndroidApp("", "android-app://com.facebook.katana/", null), false);
  assert.equal(detectAndroidApp("", "android-app://app.rovlabfake/", null), false);
  assert.equal(detectAndroidApp("", "", "0"), false);
});

test("the source marker is removed from the address bar, other params and the hash stay", () => {
  assert.equal(stripSourceParam("/", "?source=twa", ""), "/");
  assert.equal(stripSourceParam("/tier-list", "?source=twa&tab=s", "#top"), "/tier-list?tab=s#top");
  assert.equal(stripSourceParam("/login", "?next=%2Fdraft&source=twa", ""), "/login?next=%2Fdraft");
  assert.equal(stripSourceParam("/", "", ""), null);
  assert.equal(stripSourceParam("/", "?source=web", ""), null);
});

test("the flag lives in sessionStorage only (a TWA shares localStorage with Chrome)", () => {
  const src = read("src/features/pwa/androidApp.ts");
  assert.match(src, /sessionStorage/);
  assert.doesNotMatch(src, /localStorage\./);
  assert.match(read("src/main.tsx"), /initAndroidApp\(\);[\s\S]*createRoot/);
});

test("Ko-fi is hidden in the app, sponsors and the install button logic know about it", () => {
  const support = read("src/features/home/SupportSection.tsx");
  assert.match(support, /const showKofi = Boolean\(KOFI_URL\) && !isAndroidApp\(\);/);
  assert.match(support, /\{showKofi && <DonateLogoLink href=\{KOFI_URL\}/);
  assert.doesNotMatch(support, /\{KOFI_URL && \(/);
  assert.match(read("src/features/pwa/InstallApp.tsx"), /if \(isAndroidApp\(\)\) return true;/);
});

test("twa-manifest.json matches the web app", () => {
  assert.equal(twa.packageId, ANDROID_APP_PACKAGE);
  assert.equal(twa.host, "rovlab.app");
  assert.equal(twa.fullScopeUrl, "https://rovlab.app/");
  assert.equal(twa.webManifestUrl, "https://rovlab.app/manifest.webmanifest");
  assert.equal(twa.startUrl, "/?source=twa");
  assert.equal(twa.display, web.display);
  assert.equal(String(twa.themeColor).toLowerCase(), web.theme_color);
  assert.equal(String(twa.backgroundColor).toLowerCase(), web.background_color);
  assert.equal(twa.enableNotifications, true);
  assert.equal(twa.fallbackType, "customtabs");
  // android-browser-helper 2.8 (Bubblewrap 1.28) needs API 24; Bubblewrap still defaults to 21 and the build fails
  assert.ok(Number(twa.minSdkVersion) >= 24);
  assert.deepEqual(twa.signingKey, { path: "./upload-keystore.jks", alias: "upload" });
  assert.equal(twa.appVersion, JSON.parse(read("package.json")).version);
});

test("app icons and shortcuts point at files and routes that exist", () => {
  for (const key of ["iconUrl", "maskableIconUrl"]) {
    const url = new URL(String(twa[key]));
    assert.equal(url.origin, "https://rovlab.app", key);
    assert.ok(existsSync(new URL(`public${url.pathname}`, root)), `${key} ${url.pathname}`);
  }
  assert.deepEqual(
    twa.shortcuts.map((s) => new URL(s.url).pathname),
    web.shortcuts.map((s) => s.url),
    "same shortcuts, same order as public/manifest.webmanifest"
  );
  for (const s of twa.shortcuts) {
    const url = new URL(s.url);
    assert.equal(url.origin, "https://rovlab.app");
    assert.equal(url.searchParams.get("source"), "twa", "shortcut launches are tagged as app sessions");
    assert.ok(existsSync(new URL(`public${new URL(s.chosenIconUrl).pathname}`, root)));
  }
});

test("workflow pins Bubblewrap, never prints signing secrets and keeps real keys off pull requests", () => {
  const wf = read(".github/workflows/android.yml");
  assert.match(wf, /BUBBLEWRAP_VERSION: "\d+\.\d+\.\d+"/);
  assert.match(wf, /permissions:\n {2}contents: read/);
  assert.match(wf, /github\.event_name == 'workflow_dispatch' && secrets\.ANDROID_KEYSTORE_BASE64/);
  assert.match(wf, /::add-mask::\$pass/);
  assert.doesNotMatch(wf, /echo "\$pass"|echo \$pass|cat .*PASSWORD|set -x/);
  assert.match(wf, /retention-days: 1/);
});

test("assetlinks.json, once added, links rovlab.app to this package with SHA-256 fingerprints", () => {
  const url = new URL("public/.well-known/assetlinks.json", root);
  if (!existsSync(url)) return; // added after Play Console shows the app signing key
  const links = JSON.parse(readFileSync(url, "utf8")) as {
    relation: string[];
    target: { namespace: string; package_name: string; sha256_cert_fingerprints: string[] };
  }[];
  const app = links.find((l) => l.target.namespace === "android_app");
  assert.ok(app);
  assert.ok(app.relation.includes("delegate_permission/common.handle_all_urls"));
  assert.equal(app.target.package_name, ANDROID_APP_PACKAGE);
  assert.ok(app.target.sha256_cert_fingerprints.length > 0);
  for (const fp of app.target.sha256_cert_fingerprints) assert.match(fp, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
});
