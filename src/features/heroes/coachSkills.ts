import type { CounterEntry, HeroAbility } from "@/types/hero";
import { t } from "../../i18n/t.ts";

/**
 * hero_abilities.slot stores the game's skill index:
 * passive, 1-4; repeated forms use -ex / -ex2 suffixes for the same index.
 * Unknown values deliberately remain unmapped rather than guessed.
 */
export function coachSkillSlotLabel(slot: string): string | null {
  const value = slot.trim().toLowerCase();
  const match = value.match(/^(passive|[1-4])(-ex\d*)?$/);
  if (!match) return null;
  const label = match[1] === "passive" ? t("สกิลติดตัว") : t("สกิล ") + match[1];
  return label + (match[2] ? t(" (ร่างเสริม)") : "");
}

/** Compact, explicit skill facts shared by Hero Detail, Counter Pick and Matchup. */
export function buildCoachAbilities(abilities: readonly HeroAbility[], descriptionLimit = 120) {
  const rows = abilities
    .filter((ability) => ability.name.trim() !== "")
    .map((ability) => ({
      slot: ability.slot || null,
      slotLabel: coachSkillSlotLabel(ability.slot),
      name: ability.name,
      description: (ability.description ?? "").replace(/\s+/g, " ").trim().slice(0, descriptionLimit),
    }));
  return { skillsAvailable: rows.length > 0, abilities: rows };
}


/** Compact matchup facts already loaded for Hero Detail; no additional query. */
export function buildCoachCounterContext(entries: readonly CounterEntry[]) {
  return entries.map((entry) => ({
    hero: entry.heroNameTh ?? entry.heroSlug,
    strength: entry.strength,
    reason: entry.reason,
    laneTip: entry.laneTip,
  }));
}
