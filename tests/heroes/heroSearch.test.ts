import { test } from "node:test";
import assert from "node:assert/strict";
import { heroQueryScore, sortHeroesByQueryMatch } from "../../src/lib/heroSearch.ts";

type SearchHero = { name: string; nameTh: string; thaiName: string };
const hero = (name: string): SearchHero => ({ name, nameTh: name, thaiName: name });

test("exact hero-name matches outrank names that only contain the query", () => {
  const results = sortHeroesByQueryMatch([hero("Zata"), hero("Natalya"), hero("Ata")], "ata");
  assert.deepEqual(results.map((item) => item.name), ["Ata", "Zata", "Natalya"]);
});

test("name prefixes are prioritized for short draft searches", () => {
  const results = sortHeroesByQueryMatch([hero("Eland'orr"), hero("Evita"), hero("Evil"), hero("Zill")], "evi");
  assert.deepEqual(results.map((item) => item.name), ["Evita", "Evil", "Eland'orr"]);
});

test("hero search matching remains case- and punctuation-insensitive", () => {
  assert.equal(heroQueryScore(hero("Azzen'Ka"), "azzenka"), 0);
  assert.equal(heroQueryScore(hero("Zata"), "ATA"), 2);
});
