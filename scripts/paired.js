import { MODULE_ID, localize } from "./constants.js";
import { getTrophyData } from "./trophies.js";
import { BLADE_TAG, getArsenal, hasFeat } from "./arsenal.js";

/**
 * Paired Bloodseeker (feat): a one-handed simple or martial weapon that gains the blade's initial
 * benefit with d4s. The playtest data ships "Effect: Paired Bloodseeker", which tags the chosen weapon
 * as a bloodseeking blade (so Bloody Fuller, Honed Strike and the rest apply) and shrinks the extra dice
 * to d4. This module manages that effect from the Arsenal and can give the paired weapon its own
 * damage type, from the blade's trophy or a trophy of its own.
 */
export const PAIRED_TAG = "paired-bloodseeker";
export const SHARED = "shared";
const PAIRED_EFFECT_UUID = "Compendium.pf2e-playtest-data.rr-playtest-effects.Item.uCzopTPhAXrFEGTD";
const PAIRED_EFFECT_SLUG = "effect-paired-bloodseeker";

const DEFAULT_PAIRED = { weaponId: null, trophyId: SHARED, damageType: null, locked: false };

export function getPaired(actor) {
  return { ...DEFAULT_PAIRED, ...(actor.getFlag(MODULE_ID, "paired") ?? {}) };
}
export const setPaired = (actor, changes) => actor.setFlag(MODULE_ID, "paired", { ...getPaired(actor), ...changes });

export const pairedFeat = (actor) => actor.itemTypes.feat.find((f) => f.slug === PAIRED_TAG) ?? null;
const pairedEffects = (actor) => actor.itemTypes.effect.filter((e) => e.slug === PAIRED_EFFECT_SLUG);

/** One-handed simple or martial weapons (advanced too with Peculiar Weaponry), other than the blade. */
export function eligiblePaired(actor) {
  const bladeId = getArsenal(actor).weaponId;
  const categories = hasFeat(actor, "peculiar-weaponry") ? ["simple", "martial", "advanced"] : ["simple", "martial"];
  return actor.itemTypes.weapon.filter((w) => {
    if (w.id === bladeId) return false;
    if (w._source.system.traits.otherTags?.includes(BLADE_TAG)) return false;
    if (w.system.traits.value.includes("consumable") || w.system.traits.value.includes("bomb")) return false;
    if (!categories.includes(w.category)) return false;
    return w.getRollOptions("item").includes("item:usage:hands:1");
  });
}

export const pairedWeapon = (actor) => actor.items.get(getPaired(actor).weaponId) ?? null;

/** The trophy whose damage types the paired weapon can use: its own, or the blade's. */
export function pairedTrophy(actor, trophyId = getPaired(actor).trophyId) {
  if (!trophyId || trophyId === SHARED) {
    const blade = getArsenal(actor).trophyId;
    return blade ? actor.items.get(blade) ?? null : null;
  }
  const trophy = actor.items.get(trophyId);
  return trophy && [PAIRED_TAG, null, undefined].includes(getTrophyData(trophy)?.attachedTo) ? trophy : null;
}

/** The damage type the paired weapon's d4s deal: its own pick, or the blade's. */
export function pairedDamageType(actor) {
  return getPaired(actor).damageType ?? getArsenal(actor).damageType ?? null;
}

async function syncPairedEffect(actor, weapon, damageType) {
  const existing = pairedEffects(actor);
  if (existing.length) await actor.deleteEmbeddedDocuments("Item", existing.map((e) => e.id));
  if (!weapon) return;
  const source = await fromUuid(PAIRED_EFFECT_UUID);
  if (!source) throw new Error(localize("Paired.Error.NoEffect"));
  const data = source.toObject();
  delete data._id;
  // Pre-select the weapon so the ChoiceSet doesn't prompt.
  // Its filter only allows simple or martial weapons, so narrow it to this weapon (which may be advanced
  // with Peculiar Weaponry); the module already checked eligibility.
  data.system.rules = data.system.rules.map((r) =>
    r.key === "ChoiceSet" && r.flag === "weapon"
      ? { ...r, selection: weapon.id, choices: { ...r.choices, predicate: [`item:id:${weapon.id}`] } }
      : r,
  );
  data.flags = foundry.utils.mergeObject(data.flags ?? {}, {
    pf2e: { rulesSelections: { weapon: weapon.id } },
    [MODULE_ID]: { paired: true },
  });
  data.system.duration = { value: -1, unit: "unlimited", expiry: null, sustained: false };
  data.system.tokenIcon = { show: false };
  // Peculiar Weaponry: treat an advanced paired weapon as martial for proficiency, like the blade.
  if (weapon.category === "advanced" && hasFeat(actor, "peculiar-weaponry"))
    data.system.rules.push({ key: "MartialProficiency", slug: "paired-bloodseeker", definition: [`item:id:${weapon.id}`], sameAs: "martial", label: weapon.name });
  // Its own damage type, if it differs from the blade's.
  if (damageType && damageType !== getArsenal(actor).damageType)
    data.system.rules.push({
      key: "DamageAlteration",
      mode: "override",
      property: "damage-type",
      selectors: [`${weapon.id}-damage`],
      slug: "bloody-fuller",
      value: damageType,
    });
  await actor.createEmbeddedDocuments("Item", [data]);
}

export async function reinforcePaired(actor, { weaponId, trophyId, damageType }) {
  const weapon = actor.items.get(weaponId);
  if (!weapon || !eligiblePaired(actor).includes(weapon)) throw new Error(localize("Paired.Error.Weapon"));
  trophyId ||= SHARED;
  const trophy = pairedTrophy(actor, trophyId);
  if (trophy && damageType && !getTrophyData(trophy).damageTypes.includes(damageType))
    throw new Error(localize("Arsenal.Error.DamageType"));
  if (!trophy) damageType = null;

  // Attach an own trophy; return a previously attached one.
  const paired = getPaired(actor);
  const updates = [];
  if (paired.trophyId && paired.trophyId !== SHARED && paired.trophyId !== trophyId && actor.items.has(paired.trophyId))
    updates.push({ _id: paired.trophyId, [`flags.${MODULE_ID}.trophy.attachedTo`]: null });
  if (trophyId !== SHARED && trophy) updates.push({ _id: trophy.id, [`flags.${MODULE_ID}.trophy.attachedTo`]: PAIRED_TAG });
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);

  await setPaired(actor, { weaponId: weapon.id, trophyId, damageType, locked: true });
  await syncPairedEffect(actor, weapon, damageType);

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${localize("Paired.Chat.Reinforced", {
      actor: actor.name,
      weapon: weapon.name,
      type: game.i18n.localize(CONFIG.PF2E.damageTypes[pairedDamageType(actor)] ?? "PF2E_SLH.Paired.NoType"),
    })}</p>`,
  });
}

export function registerPaired() {
  // Removing the feat removes the managed effect.
  Hooks.on("deleteItem", (item, _options, userId) => {
    if (item.type !== "feat" || item.slug !== PAIRED_TAG || !item.actor || userId !== game.user.id) return;
    const effects = pairedEffects(item.actor);
    if (effects.length) item.actor.deleteEmbeddedDocuments("Item", effects.map((e) => e.id));
  });
}
