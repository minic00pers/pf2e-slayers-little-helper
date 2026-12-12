import { MODULE_ID, localize } from "./constants.js";
import { getTrophyData } from "./trophies.js";

export const WARDED_TAG = "warded-mail";
export const PLATE_OPTION = "fortified-plate-reinforced";

const DEFAULT_WARDED = { armorId: null, trophyId: null, damageType: null, locked: false };

export function getWarded(actor) {
  return { ...DEFAULT_WARDED, ...(actor.getFlag(MODULE_ID, "warded") ?? {}) };
}
export const setWarded = (actor, changes) => actor.setFlag(MODULE_ID, "warded", { ...getWarded(actor), ...changes });

export const wardedFeat = (actor) => actor.itemTypes.feat.find((f) => f.slug === WARDED_TAG) ?? null;
export const hasSpecialized = (actor) => actor.itemTypes.feat.some((f) => f.slug === "specialized-arsenal");

/** The armor the playtest rules treat as Warded Mail (their resistances check armor:id:<this>). */
export function wardedArmor(actor) {
  const id = actor.flags.pf2e?.trackedItems?.wardedMail ?? wardedFeat(actor)?.flags.pf2e?.itemGrants?.wardedMail?.id;
  return id ? actor.items.get(id) ?? null : null;
}

export const eligibleArmor = (actor) => actor.itemTypes.armor;

export function wardedTrophy(actor) {
  const id = getWarded(actor).trophyId;
  const trophy = id ? actor.items.get(id) : null;
  return trophy && getTrophyData(trophy)?.attachedTo === WARDED_TAG ? trophy : null;
}

/** Fortified Plate: 2 + potency against the quarry (physical, or all damage with Specialized Arsenal). */
export const plateValue = (armor) => 2 + (armor?.system.runes?.potency ?? 0);
export const reinforcedValue = (actor) => 1 + Math.floor(actor.level / 2);

/** Re-points the playtest grant and tracked item, which every Warded Mail rule keys on. */
async function designateArmor(actor, armor) {
  const feat = wardedFeat(actor);
  if (!feat || !armor) return;
  if (feat.flags.pf2e?.itemGrants?.wardedMail?.id !== armor.id)
    await feat.update({ "flags.pf2e.itemGrants.wardedMail.id": armor.id });
  if (actor.flags.pf2e?.trackedItems?.wardedMail !== armor.id)
    await actor.update({ "flags.pf2e.trackedItems.wardedMail": armor.id });
}

export async function reinforceWarded(actor, { armorId, trophyId, damageType }) {
  const armor = actor.items.get(armorId);
  if (!armor || armor.type !== "armor") throw new Error(localize("Warded.Error.Armor"));
  const trophy = trophyId ? actor.items.get(trophyId) : null;
  if (trophy && !getTrophyData(trophy).damageTypes.includes(damageType)) throw new Error(localize("Arsenal.Error.DamageType"));

  const warded = getWarded(actor);
  await designateArmor(actor, armor);

  const updates = [];
  if (warded.trophyId && warded.trophyId !== trophyId && actor.items.has(warded.trophyId))
    updates.push({ _id: warded.trophyId, [`flags.${MODULE_ID}.trophy.attachedTo`]: null });
  if (trophy) updates.push({ _id: trophy.id, [`flags.${MODULE_ID}.trophy.attachedTo`]: WARDED_TAG });
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);

  const feat = wardedFeat(actor);
  if (feat) await actor.toggleRollOption("all", PLATE_OPTION, feat.id, !!trophy, trophy ? damageType : null);

  await setWarded(actor, { armorId: armor.id, trophyId: trophy?.id ?? null, damageType: trophy ? damageType : null, locked: true });

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${localize(trophy ? "Warded.Chat.Reinforced" : "Warded.Chat.Plain", {
      actor: actor.name,
      armor: armor.name,
      trophy: trophy?.name ?? "",
      value: reinforcedValue(actor),
      type: game.i18n.localize(CONFIG.PF2E.damageTypes[damageType] ?? damageType ?? ""),
    })}</p>`,
  });
}
