import { MODULE_ID, localize } from "./constants.js";
import { BLADE_TAG, hasFeat } from "./arsenal.js";

/**
 * Describes a weapon's two configurations for Shifting Hunt, or null if it has none.
 * "primary" is the weapon's default configuration; "alt" is the one the extra choice covers.
 * altPredicate is the PF2e roll-option test that is true while the weapon is in its alt configuration.
 */
export function weaponConfigurations(weapon) {
  if (!weapon) return null;
  const traits = weapon.system.traits.value;
  if (traits.includes("combination"))
    return { kind: "combination", primary: localize("Shifting.Ranged"), alt: localize("Shifting.Melee"), altPredicate: ["item:melee"] };
  if (traits.some((t) => t.startsWith("modular"))) {
    const base = weapon._source.system.damage.damageType;
    const label = game.i18n.localize(CONFIG.PF2E.damageTypes[base] ?? base);
    return {
      kind: "modular",
      primary: localize("Shifting.ModularBase", { type: label }),
      alt: localize("Shifting.ModularOther"),
      altPredicate: [{ not: `item:damage:type:${base}` }],
    };
  }
  if (traits.some((t) => t.startsWith("two-hand")))
    return { kind: "two-hand", primary: localize("Shifting.OneHand"), alt: localize("Shifting.TwoHands"), altPredicate: ["item:hands-held:2"] };
  return null;
}

export const canShift = (actor, weapon) => hasFeat(actor, "shifting-hunt") && !!weaponConfigurations(weapon);

const isShiftEffect = (item) => !!item.getFlag(MODULE_ID, "shiftingHunt");

/**
 * Keeps one hidden effect on the Slayer that switches Bloody Fuller's damage type to the alt choice
 * while the blade is in its alt configuration. Removed when there's nothing to switch.
 */
export async function syncShiftingHunt(actor, { weapon, damageType, damageTypeAlt }) {
  const existing = actor.itemTypes.effect.filter(isShiftEffect);
  const config = weaponConfigurations(weapon);
  const needed = canShift(actor, weapon) && damageTypeAlt && damageType && damageTypeAlt !== damageType && config;
  if (!needed) {
    if (existing.length) await actor.deleteEmbeddedDocuments("Item", existing.map((e) => e.id));
    return;
  }
  const rules = [
    {
      key: "DamageAlteration",
      mode: "override",
      property: "damage-type",
      selectors: ["strike-damage"],
      slug: "bloody-fuller",
      value: damageTypeAlt,
      predicate: [`item:tag:${BLADE_TAG}`, `item:id:${weapon.id}`, ...config.altPredicate],
    },
  ];
  const data = {
    type: "effect",
    name: localize("Shifting.EffectName"),
    img: "icons/skills/melee/weapons-crossed-swords-yellow.webp",
    system: {
      rules,
      tokenIcon: { show: false },
      duration: { value: -1, unit: "unlimited", expiry: null, sustained: false },
      description: { value: `<p>${localize("Shifting.EffectDescription", { primary: config.primary, alt: config.alt })}</p>` },
    },
    flags: { [MODULE_ID]: { shiftingHunt: true } },
  };
  if (existing.length) {
    const [keep, ...extra] = existing;
    await keep.update({ name: data.name, "system.rules": rules, "system.description": data.system.description });
    if (extra.length) await actor.deleteEmbeddedDocuments("Item", extra.map((e) => e.id));
  } else {
    await actor.createEmbeddedDocuments("Item", [data]);
  }
}
