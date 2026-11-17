import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCoachAbilities, buildCoachCounterContext, coachSkillSlotLabel } from "../../src/features/heroes/coachSkills.ts";

test("maps base skill slots and passive to player-facing labels", () => {
  assert.equal(coachSkillSlotLabel("1"), "สกิล 1");
  assert.equal(coachSkillSlotLabel("2"), "สกิล 2");
  assert.equal(coachSkillSlotLabel("3"), "สกิล 3");
  assert.equal(coachSkillSlotLabel("4"), "สกิล 4");
  assert.equal(coachSkillSlotLabel("passive"), "สกิลติดตัว");
});

test("marks extra forms as variants of their original slot", () => {
  assert.equal(coachSkillSlotLabel("1-ex"), "สกิล 1 (ร่างเสริม)");
  assert.equal(coachSkillSlotLabel("2-ex2"), "สกิล 2 (ร่างเสริม)");
  assert.equal(coachSkillSlotLabel("passive-ex"), "สกิลติดตัว (ร่างเสริม)");
});

test("does not guess unknown slots and keeps names even when slot is unknown", () => {
  assert.equal(coachSkillSlotLabel("ultimate"), null);
  const context = buildCoachAbilities([
    { slot: "3-ex", name: "Example Skill", description: "  Long   description  ", effectTags: [] },
    { slot: "unknown", name: "Mystery", description: "", effectTags: [] },
    { slot: "1", name: "", description: "", effectTags: [] },
  ]);
  assert.equal(context.skillsAvailable, true);
  assert.deepEqual(context.abilities, [
    { slot: "3-ex", slotLabel: "สกิล 3 (ร่างเสริม)", name: "Example Skill", description: "Long description" },
    { slot: "unknown", slotLabel: null, name: "Mystery", description: "" },
  ]);
});

test("marks missing skill data explicitly", () => {
  assert.deepEqual(buildCoachAbilities([]), { skillsAvailable: false, abilities: [] });
});


test("preserves hero counter direction and supporting details for Coach AI", () => {
  const entries = [{
    heroSlug: "aleister",
    heroNameTh: "Aleister",
    strength: "best" as const,
    reason: "ล็อกเป้าหมายที่เคลื่อนที่เร็วได้",
    laneTip: "รอจังหวะเข้าป่า",
  }];
  assert.deepEqual(buildCoachCounterContext(entries), [{
    hero: "Aleister",
    strength: "best",
    reason: "ล็อกเป้าหมายที่เคลื่อนที่เร็วได้",
    laneTip: "รอจังหวะเข้าป่า",
  }]);
  assert.deepEqual(buildCoachCounterContext([]), []);
});
