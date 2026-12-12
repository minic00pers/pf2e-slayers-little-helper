import { MODULE_ID, localize } from "./constants.js";
import { getTrophyData } from "./trophies.js";

export const VIALS_TAG = "chymists-vials";
export const IGNITION_OPTION = "ignition-vial-reinforced";
const PHYSICAL = new Set(["bludgeoning", "piercing", "slashing", "bleed"]);

const DEFAULT_VIALS = { trophyId: null, locked: false };

export function getVials(actor) {
  return { ...DEFAULT_VIALS, ...(actor.getFlag(MODULE_ID, "vials") ?? {}) };
}
export const setVials = (actor, changes) => actor.setFlag(MODULE_ID, "vials", { ...getVials(actor), ...changes });

export const ignitionAction = (actor) => actor.itemTypes.action.find((a) => a.slug === "ignition-vial") ?? null;
export const toolkit = (actor) => {
  const feat = actor.itemTypes.feat.find((f) => f.slug === "chymists-vials");
  return actor.items.get(feat?.flags.pf2e?.itemGrants?.chymistsVials?.id) ?? null;
};

export function vialsTrophy(actor) {
  const id = getVials(actor).trophyId;
  const trophy = id ? actor.items.get(id) : null;
  return trophy && getTrophyData(trophy)?.attachedTo === VIALS_TAG ? trophy : null;
}

/** Ignition Vial damage types the trophy allows: its non-physical types, or fire alone. */
export function ignitionTypes(actor) {
  const trophy = vialsTrophy(actor);
  const types = trophy ? getTrophyData(trophy).damageTypes.filter((t) => !PHYSICAL.has(t)) : [];
  return types.length ? types : ["fire"];
}

/** Sets the playtest toggle: fire is the unreinforced default, anything else switches the toggle on. */
export async function setIgnitionType(actor, type) {
  const action = ignitionAction(actor);
  if (!action) return;
  const choices = (action.system.rules.find((r) => r.option === IGNITION_OPTION)?.suboptions ?? []).map((s) => s.value);
  const on = type !== "fire" && choices.includes(type);
  await actor.toggleRollOption("all", IGNITION_OPTION, action.id, on, on ? type : null);
}

export function currentIgnitionType(actor) {
  const action = ignitionAction(actor);
  if (!action || !actor.rollOptions.all?.[IGNITION_OPTION]) return "fire";
  return action.flags.pf2e?.rulesSelections?.ignitionVialReinforced ?? "fire";
}

export async function reinforceVials(actor, { trophyId }) {
  const vials = getVials(actor);
  const trophy = trophyId ? actor.items.get(trophyId) : null;
  const updates = [];
  if (vials.trophyId && vials.trophyId !== trophyId && actor.items.has(vials.trophyId))
    updates.push({ _id: vials.trophyId, [`flags.${MODULE_ID}.trophy.attachedTo`]: null });
  if (trophy) updates.push({ _id: trophy.id, [`flags.${MODULE_ID}.trophy.attachedTo`]: VIALS_TAG });
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
  await setVials(actor, { trophyId: trophy?.id ?? null, locked: true });
  await setIgnitionType(actor, ignitionTypes(actor)[0]);

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${localize(trophy ? "Vials.Chat.Reinforced" : "Vials.Chat.Plain", { actor: actor.name, trophy: trophy?.name ?? "" })}</p>`,
  });
}
