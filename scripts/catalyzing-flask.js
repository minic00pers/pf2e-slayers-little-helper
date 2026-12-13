import { MODULE_ID, localize } from "./constants.js";
import { getTrophyData } from "./trophies.js";

/**
 * Catalyzing Flask (feat 8, needs Chymist's Vials): a secondary tool holding an alchemical elixir.
 * House rules (by request): any alchemical elixir of the Slayer's level or lower, usable twice; each
 * Reinforce Arsenal can swap the elixir and refills the flask. With a trophy, drinking it adds the
 * playtest "Effect: Catalyzing Flask (Reinforced)", whose ChoiceSet lets the player pick
 * Fortitude, Reflex or Will for the +1 status bonus (1 minute).
 *
 * The flask is a real consumable on the actor (a copy of the elixir with 2 uses), so the normal
 * inventory Use button drinks it. Its consume message (flags.pf2e.origin.uuid) triggers the effect.
 */
export const FLASK_TAG = "catalyzing-flask";
const FLASK_USES = 2;
const EFFECT_UUID = "Compendium.pf2e-playtest-data.rr-playtest-effects.Item.usg85pETUqE6EwP5";
const EFFECT_SLUG = "effect-catalyzing-flask-reinforced";
const ELIXIR_PACK = "pf2e.equipment-srd";

const DEFAULT_FLASK = { itemId: null, elixirUuid: null, trophyId: null, locked: false };

export function getFlask(actor) {
  return { ...DEFAULT_FLASK, ...(actor.getFlag(MODULE_ID, "flask") ?? {}) };
}
const setFlask = (actor, changes) => actor.setFlag(MODULE_ID, "flask", { ...getFlask(actor), ...changes });

export function flaskTrophy(actor) {
  const id = getFlask(actor).trophyId;
  const trophy = id ? actor.items.get(id) : null;
  return trophy && getTrophyData(trophy)?.attachedTo === FLASK_TAG ? trophy : null;
}

export const flaskItem = (actor) => {
  const item = actor.items.get(getFlask(actor).itemId);
  return item?.getFlag(MODULE_ID, "catalyzingFlask") ? item : null;
};

/** Every alchemical elixir in the system compendium, loaded once (sorted by level, then name). */
let elixirIndex = null;
export async function loadElixirs() {
  if (elixirIndex) return elixirIndex;
  const pack = game.packs.get(ELIXIR_PACK);
  if (!pack) return (elixirIndex = []);
  const index = await pack.getIndex({ fields: ["system.traits.value", "system.traits.rarity", "system.level.value"] });
  elixirIndex = index
    .filter((e) => e.type === "consumable" && e.system?.traits?.value?.includes("elixir") && e.system.traits.value.includes("alchemical"))
    .map((e) => ({ uuid: e.uuid, name: e.name, level: e.system.level?.value ?? 0, rarity: e.system.traits.rarity ?? "common" }))
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  return elixirIndex;
}

/** Elixirs of the actor's level or lower; null while the compendium index is still loading. */
export const elixirChoices = (actor) => elixirIndex?.filter((e) => e.level <= actor.level) ?? null;

export async function reinforceFlask(actor, { elixirUuid, trophyId }) {
  const elixir = elixirUuid ? await fromUuid(elixirUuid) : null;
  if (!elixir) throw new Error(localize("Flask.Error.NoElixir"));
  if (elixir.level > actor.level) throw new Error(localize("Flask.Error.Level", { name: elixir.name }));
  const trophy = trophyId ? actor.items.get(trophyId) : null;
  const flask = getFlask(actor);

  // Swap trophies.
  const updates = [];
  if (flask.trophyId && flask.trophyId !== trophyId && actor.items.has(flask.trophyId))
    updates.push({ _id: flask.trophyId, [`flags.${MODULE_ID}.trophy.attachedTo`]: null });
  if (trophy) updates.push({ _id: trophy.id, [`flags.${MODULE_ID}.trophy.attachedTo`]: FLASK_TAG });
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);

  // Replace the flask contents (this also refills it).
  const old = actor.items.filter((i) => i.getFlag(MODULE_ID, "catalyzingFlask"));
  if (old.length) await actor.deleteEmbeddedDocuments("Item", old.map((i) => i.id));
  const data = elixir.toObject();
  delete data._id;
  data.name = localize("Flask.ItemName", { elixir: elixir.name });
  data.system.quantity = 1;
  data.system.uses = { value: FLASK_USES, max: FLASK_USES, autoDestroy: true };
  data.system.price = { value: {} };
  data.flags = foundry.utils.mergeObject(data.flags ?? {}, {
    core: { sourceId: elixir.uuid },
    [MODULE_ID]: { catalyzingFlask: true },
  });
  const [created] = await actor.createEmbeddedDocuments("Item", [data]);

  await setFlask(actor, { itemId: created.id, elixirUuid: elixir.uuid, trophyId: trophy?.id ?? null, locked: true });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${localize(trophy ? "Flask.Chat.Reinforced" : "Flask.Chat.Plain", {
      actor: actor.name,
      elixir: elixir.name,
      trophy: trophy?.name ?? "",
    })}</p>`,
  });
}

/** When the flask is drunk with a trophy attached, add the playtest save-bonus effect. */
async function onConsume(message) {
  if (message.author?.id !== game.user.id) return;
  const originUuid = message.flags.pf2e?.origin?.uuid;
  if (!originUuid || message.flags.pf2e?.origin?.type !== "consumable") return;
  const parts = foundry.utils.parseUuid(originUuid);
  const itemId = parts?.id ?? originUuid.split(".").at(-1);
  const actor = message.actor ?? ChatMessage.getSpeakerActor(message.speaker);
  if (!actor?.isOwner) return;
  const flask = getFlask(actor);
  if (!flask.itemId || flask.itemId !== itemId) return;
  if (!flaskTrophy(actor)) return;

  const source = await fromUuid(EFFECT_UUID);
  if (!source) return ui.notifications.error(localize("Flask.NoEffect"));
  const existing = actor.itemTypes.effect.filter((e) => e.slug === EFFECT_SLUG);
  if (existing.length) await actor.deleteEmbeddedDocuments("Item", existing.map((e) => e.id));
  const data = source.toObject();
  delete data._id;
  // The effect's ChoiceSet asks which save gets the +1, so the player chooses.
  await actor.createEmbeddedDocuments("Item", [data]);
}

export function registerCatalyzingFlask() {
  Hooks.on("createChatMessage", onConsume);
  Hooks.once("ready", () => loadElixirs());
}
