import { RARITY_TRAITS, SIZE_TRAITS, TRADITIONS, trophyDamageTypes } from "./constants.js";

/** Traits the creature had, minus rarity and size traits. */
export function defaultTraits(actor) {
  const excluded = new Set([...RARITY_TRAITS, ...SIZE_TRAITS]);
  return [...new Set(actor.system.traits?.value ?? [])].filter((t) => !excluded.has(t));
}

/**
 * Damage types the creature could deal with its Strikes or non-spellcasting abilities,
 * plus damage types it is immune to.
 */
export function defaultDamageTypes(actor) {
  const valid = new Set(trophyDamageTypes());
  const found = new Set();

  // Strikes: structured damage rolls.
  for (const strike of actor.itemTypes.melee ?? []) {
    for (const roll of Object.values(strike.system.damageRolls ?? {})) {
      if (valid.has(roll.damageType)) found.add(roll.damageType);
    }
  }

  // Non-spell abilities: parse @Damage[...] inline rolls in their descriptions.
  for (const action of actor.itemTypes.action ?? []) {
    for (const type of damageTypesInText(action.system.description?.value ?? "")) {
      if (valid.has(type)) found.add(type);
    }
  }

  // Damage immunities.
  for (const immunity of actor.system.attributes?.immunities ?? []) {
    if (valid.has(immunity.type)) found.add(immunity.type);
  }

  return [...found];
}

/** Pulls every damage-type word out of @Damage[...] enrichers. */
export function damageTypesInText(html) {
  const types = new Set();
  const enrichers = html.matchAll(/@Damage\[((?:[^\[\]]|\[[^\[\]]*\])*)\]/g);
  for (const [, body] of enrichers) {
    for (const [, group] of body.matchAll(/\[([a-z,\-\s]+)\]/g)) {
      for (const word of group.split(",")) types.add(word.trim());
    }
  }
  return types;
}

/**
 * Traditions per the playtest: the creature's tradition traits plus the traditions of any
 * spells it can cast; occult if it has neither.
 */
export function defaultTraditions(actor) {
  const found = new Set((actor.system.traits?.value ?? []).filter((t) => TRADITIONS.includes(t)));
  for (const entry of actor.itemTypes.spellcastingEntry ?? []) {
    const tradition = entry.system.tradition?.value;
    if (TRADITIONS.includes(tradition)) found.add(tradition);
  }
  return found.size ? [...found] : ["occult"];
}

export function deriveTrophyDefaults(actor) {
  return {
    traits: defaultTraits(actor),
    damageTypes: defaultDamageTypes(actor),
    traditions: defaultTraditions(actor),
  };
}
