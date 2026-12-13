import { MODULE_ID, localize, toolSpecialized } from "./constants.js";
import { getTrophyData, getTrophies } from "./trophies.js";
import { canShift, syncShiftingHunt } from "./shifting-hunt.js";

/** Tag the playtest-data rules use to find the Bloodseeking Blade weapon. */
export const BLADE_TAG = "bloodseeking-blade";
export const FULLER_OPTION = "bloody-fuller-reinforced";
export const RUNE_OPTION = "bloodseeking-blade-specialized-arsenal";
export const RUNES = ["fearsome", "returning", "shifting"];

const DEFAULT_ARSENAL = {
  weaponId: null,
  trophyId: null,
  damageType: null,
  damageTypeAlt: null,
  rune: null,
  locked: false,
  fullerSpent: null,
};

export function getArsenal(actor) {
  return { ...DEFAULT_ARSENAL, ...(actor.getFlag(MODULE_ID, "arsenal") ?? {}) };
}

export async function setArsenal(actor, changes) {
  return actor.setFlag(MODULE_ID, "arsenal", { ...getArsenal(actor), ...changes });
}

export const bladeFeat = (actor) => actor.itemTypes.feat.find((f) => f.slug === "bloodseeking-blade") ?? null;
export const hasFeat = (actor, slug) => actor.itemTypes.feat.some((f) => f.slug === slug);
/** Specialized Arsenal for the blade (not when the blade came from Expanded Arsenal). */
export const hasSpecializedArsenal = (actor) => toolSpecialized(actor, "bloodseeking-blade");

export const SUPPORTED_TOOLS = ["bloodseeking-blade", "chymists-vials", "consecrated-panoply", "warded-mail"];
/** Secondary tools granted by class feats, with the name shown in the Arsenal. */
export const SECONDARY_TOOLS = { "paired-bloodseeker": "Paired.ToolName", "spiked-surcoat": "Spikes.ToolName", "apply-spirit-oil": "Oil.ToolName", "catalyzing-flask": "Flask.ToolName", "share-insight": "Insight.ToolName", "spectral-lenses": "Lenses.ToolName", "arm-bloodburst-phial": "Phial.ToolName" };

/** Slayer's Arsenal pick first, then the Expanded Arsenal pick, then tools from feats or elsewhere. */
const TOOL_ORDER = ["slayers-arsenal", "expanded-arsenal"];
function toolRank(feat) {
  const index = TOOL_ORDER.indexOf(feat.grantedBy?.slug);
  return index === -1 ? TOOL_ORDER.length : index;
}

/** Every signature tool the Slayer has (a second one arrives with Expanded Arsenal at 11th level). */
export function signatureTools(actor) {
  const signature = actor.itemTypes.feat
    .filter((f) => f.system.traits.otherTags?.includes("slayer-signature-tool") || SUPPORTED_TOOLS.includes(f.slug))
    .filter((f) => f.system.category === "classfeature")
    .sort((a, b) => toolRank(a) - toolRank(b))
    .map((feat) => ({ feat, slug: feat.slug, label: feat.name, supported: SUPPORTED_TOOLS.includes(feat.slug) }));
  const secondary = actor.itemTypes.feat
    .filter((f) => f.slug in SECONDARY_TOOLS)
    .map((feat) => ({ feat, slug: feat.slug, label: localize(SECONDARY_TOOLS[feat.slug]), supported: true }));
  return [...signature, ...secondary];
}

/** @deprecated use signatureTools */
export function signatureTool(actor) {
  return signatureTools(actor)[0] ?? { feat: null, slug: null, supported: false };
}

/** The weapon currently carrying the Bloodseeking Blade tag. */
export function currentBlade(actor) {
  return actor.itemTypes.weapon.find((w) => w.system.traits.otherTags?.includes(BLADE_TAG)) ?? null;
}

/** Simple or martial weapons, or advanced ones with Peculiar Weaponry. Consumables don't count. */
export function eligibleWeapons(actor) {
  const advanced = hasFeat(actor, "peculiar-weaponry");
  const pairedId = actor.getFlag(MODULE_ID, "paired")?.weaponId;
  return actor.itemTypes.weapon.filter((w) => {
    if (w.id === pairedId) return false;
    if (w.system.traits.value.includes("consumable") || w.system.traits.value.includes("bomb")) return false;
    if (["simple", "martial"].includes(w.category)) return true;
    return advanced && w.category === "advanced";
  });
}

/** Trophies a tool can take: unused ones plus whatever is already attached to that tool. */
export function attachableTrophies(actor, tag = BLADE_TAG) {
  return getTrophies(actor).filter((t) => {
    const attachedTo = getTrophyData(t).attachedTo;
    return !attachedTo || attachedTo === tag;
  });
}

/** Weapon damage dice including striking runes. */
export function weaponDice(weapon) {
  return (weapon.system.damage?.dice ?? 1) + (weapon.system.runes?.striking ?? 0);
}

/**
 * Moves the playtest-data Bloodseeking Blade designation to another weapon. The playtest rules tag
 * whichever item the feat's "bloodseekingBlade" grant points at, so re-pointing it moves every effect.
 */
async function designateWeapon(actor, weapon) {
  const feat = bladeFeat(actor);
  if (!feat || !weapon) return;
  if (feat.flags.pf2e?.itemGrants?.bloodseekingBlade?.id !== weapon.id) {
    await feat.update({ "flags.pf2e.itemGrants.bloodseekingBlade.id": weapon.id });
    await actor.update({ "flags.pf2e.trackedItems.bloodseekingBlade": weapon.id });
  }
  // The original grant also wrote the tag into the weapon's stored data, so move it there too.
  const updates = [];
  for (const w of actor.itemTypes.weapon) {
    const tags = w._source.system.traits.otherTags ?? [];
    const has = tags.includes(BLADE_TAG);
    if (w.id === weapon.id && !has) updates.push({ _id: w.id, "system.traits.otherTags": [...tags, BLADE_TAG] });
    if (w.id !== weapon.id && has) updates.push({ _id: w.id, "system.traits.otherTags": tags.filter((t) => t !== BLADE_TAG) });
  }
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
}

async function setToggle(actor, option, value, suboption) {
  const feat = bladeFeat(actor);
  if (!feat) return;
  await actor.toggleRollOption("all", option, feat.id, value, suboption ?? null);
}

/** Reinforce Arsenal: designate the weapon, attach the trophy, set Bloody Fuller's type, then lock. */
export async function reinforce(actor, { weaponId, trophyId, damageType, damageTypeAlt = null, rune = null }) {
  const weapon = actor.items.get(weaponId);
  if (!weapon || !eligibleWeapons(actor).includes(weapon)) throw new Error(localize("Arsenal.Error.Weapon"));
  const trophy = trophyId ? actor.items.get(trophyId) : null;
  if (trophy) {
    const types = getTrophyData(trophy).damageTypes;
    if (!types.includes(damageType)) throw new Error(localize("Arsenal.Error.DamageType"));
    if (damageTypeAlt && !types.includes(damageTypeAlt)) throw new Error(localize("Arsenal.Error.DamageType"));
  }

  const arsenal = getArsenal(actor);
  await designateWeapon(actor, weapon);

  // Return the previous trophy to the case, then attach the new one.
  const updates = [];
  if (arsenal.trophyId && arsenal.trophyId !== trophyId && actor.items.has(arsenal.trophyId))
    updates.push({ _id: arsenal.trophyId, [`flags.${MODULE_ID}.trophy.attachedTo`]: null });
  if (trophy) updates.push({ _id: trophy.id, [`flags.${MODULE_ID}.trophy.attachedTo`]: BLADE_TAG });
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);

  await setToggle(actor, FULLER_OPTION, !!trophy, trophy ? damageType : undefined);
  if (!canShift(actor, weapon)) damageTypeAlt = null;
  await syncShiftingHunt(actor, { weapon, damageType: trophy ? damageType : null, damageTypeAlt: trophy ? damageTypeAlt : null });
  if (hasSpecializedArsenal(actor) && rune) await setToggle(actor, RUNE_OPTION, true, rune);

  await setArsenal(actor, {
    weaponId: weapon.id,
    trophyId: trophy?.id ?? null,
    damageType: trophy ? damageType : null,
    damageTypeAlt: trophy ? damageTypeAlt : null,
    rune: hasSpecializedArsenal(actor) ? rune : null,
    locked: true,
    fullerSpent: null,
  });

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${localize(trophy ? "Arsenal.Chat.Reinforced" : "Arsenal.Chat.Designated", {
      actor: actor.name,
      weapon: weapon.name,
      trophy: trophy?.name ?? "",
      type: game.i18n.localize(CONFIG.PF2E.damageTypes[damageType] ?? damageType ?? ""),
    })}</p>`,
  });
}

export async function unlock(actor, reason) {
  const arsenal = getArsenal(actor);
  const others = ["vials", "panoply", "warded", "spikes", "paired", "oil", "flask", "insight", "lenses", "phial"].map((key) => [key, actor.getFlag(MODULE_ID, key)]).filter(([, f]) => f?.locked);
  if (!arsenal.locked && !others.length) return;
  if (arsenal.locked) await setArsenal(actor, { locked: false });
  for (const [key, flag] of others) await actor.setFlag(MODULE_ID, key, { ...flag, locked: false });
  if (reason) ui.notifications.info(localize(`Arsenal.Unlocked.${reason}`, { name: actor.name }));
}
