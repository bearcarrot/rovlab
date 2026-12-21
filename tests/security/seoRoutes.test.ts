import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path: string) => readFile(new URL(path, import.meta.url), "utf8");

test("sitemap contains the public tool routes and no private app routes", async () => {
  const xml = await read("../../public/sitemap.xml");
  const urls = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1]);
  assert.equal(new Set(urls).size, urls.length, "sitemap URLs must be unique");
  for (const route of ["/", "/heroes", "/build", "/game-data", "/contact", "/tier-list", "/stats"]) {
    assert.ok(urls.includes(`https://rovlab.app${route}`), `missing public route ${route}`);
  }
  for (const route of ["/admin", "/profile", "/settings", "/matches", "/find-friend", "/login", "/register", "/notifications"]) {
    assert.equal(urls.some((url) => url.includes(route)), false, `private route ${route} must not be indexed`);
  }
  assert.ok(urls.every((url) => url.startsWith("https://rovlab.app/")));
});

test("robots.txt excludes private routes from crawling", async () => {
  const robots = await read("../../public/robots.txt");
  for (const route of ["/admin", "/profile", "/settings", "/matches", "/find-friend", "/login", "/register", "/build/edit", "/learn/edit"]) {
    assert.ok(robots.includes(`Disallow: ${route}`), `missing robots rule for ${route}`);
  }
});
