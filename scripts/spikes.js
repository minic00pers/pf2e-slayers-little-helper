import { MODULE_ID, localize } from "./constants.js";
import { getTrophyData } from "./trophies.js";

/** Spiked Surcoat (feat) gives a secondary tool, shown in the Arsenal as "Armor Spikes". */
export const SPIKES_TAG = "spiked-surcoat";
export const SPIKES_OPTION = "spiked-surcoat-reinforced";
const EFFECT_FLAG = "armorSpikes";

const DEFAULT_SPIKES = { trophyId: null, damageType: null, locked: false };

export function getSpikes(actor) {
  return { ...DEFAULT_SPIKES, ...(actor.getFlag(MODULE_ID, "spikes") ?? {}) };
}
export const setSpikes = (actor, changes) => actor.setFlag(MODULE_ID, "spikes", { ...getSpikes(actor), ...changes });

export const spikesFeat = (actor) => actor.itemTypes.feat.find((f) => f.slug === SPIKES_TAG) ?? null;

export function spikesTrophy(actor) {
  const id = getSpikes(actor).trophyId;
  const trophy = id ? actor.items.get(id) : null;
  return trophy && getTrophyData(trophy)?.attachedTo === SPIKES_TAG ? trophy : null;
}

/** The armor whose potency rune counts: the worn armor, which the playtest rule reads as @armor. */
export const wornArmor = (actor) => actor.wornArmor ?? actor.itemTypes.armor.find((a) => a.isEquipped) ?? null;
export const spikeDamage = (actor) => 1 + (wornArmor(actor)?.system.runes?.potency ?? 0);

const isSpikesEffect = (item) => !!item.getFlag(MODULE_ID, EFFECT_FLAG);

function effectDescription() {
  // The playtest feat adds the potency rune and the reinforced damage to inline rolls with this option.
  const roll = `@Damage[1[piercing]|options:spiked-surcoat]{${localize("Spikes.RollLabel")}}`;
  return `<p>${localize("Spikes.EffectText", { roll })}</p><p><em>${localize("Spikes.EffectHint")}</em></p>`;
}

/** Keeps one "Armor Spikes" effect on a Slayer who has Spiked Surcoat, and none otherwise. */
export async function syncSpikesEffect(actor) {
  if (!actor?.isOwner) return;
  const existing = actor.itemTypes.effect.filter(isSpikesEffect);
  const feat = spikesFeat(actor);
  if (!feat) {
    if (existing.length) await actor.deleteEmbeddedDocuments("Item", existing.map((e) => e.id));
    return;
  }
  const data = {
    type: "effect",
    name: localize("Spikes.EffectName"),
    img: feat.img ?? "icons/equipment/chest/breastplate-banded-steel-spiked.webp",
    system: {
      rules: [],
      duration: { value: -1, unit: "unlimited", expiry: null, sustained: false },
      description: { value: effectDescription() },
      tokenIcon: { show: false },
    },
    flags: { [MODULE_ID]: { [EFFECT_FLAG]: true } },
  };
  if (existing.length) {
    const [keep, ...extra] = existing;
    if (extra.length) await actor.deleteEmbeddedDocuments("Item", extra.map((e) => e.id));
    if (keep.system.description.value !== data.system.description.value)
      await keep.update({ "system.description.value": data.system.description.value });
    return;
  }
  await actor.createEmbeddedDocuments("Item", [data]);
}

export async function reinforceSpikes(actor, { trophyId, damageType }) {
  const trophy = trophyId ? actor.items.get(trophyId) : null;
  if (trophy && !getTrophyData(trophy).damageTypes.includes(damageType)) throw new Error(localize("Arsenal.Error.DamageType"));

  const spikes = getSpikes(actor);
  const updates = [];
  if (spikes.trophyId && spikes.trophyId !== trophyId && actor.items.has(spikes.trophyId))
    updates.push({ _id: spikes.trophyId, [`flags.${MODULE_ID}.trophy.attachedTo`]: null });
  if (trophy) updates.push({ _id: trophy.id, [`flags.${MODULE_ID}.trophy.attachedTo`]: SPIKES_TAG });
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);

  const feat = spikesFeat(actor);
  if (feat) await actor.toggleRollOption("all", SPIKES_OPTION, feat.id, !!trophy, trophy ? damageType : null);
  await setSpikes(actor, { trophyId: trophy?.id ?? null, damageType: trophy ? damageType : null, locked: true });
  await syncSpikesEffect(actor);

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${localize(trophy ? "Spikes.Chat.Reinforced" : "Spikes.Chat.Plain", {
      actor: actor.name,
      trophy: trophy?.name ?? "",
      type: game.i18n.localize(CONFIG.PF2E.damageTypes[damageType] ?? damageType ?? ""),
    })}</p>`,
  });
}

export function registerSpikes() {
  const onFeat = (item, _options, userId) => {
    if (item.type !== "feat" || item.slug !== SPIKES_TAG || !item.actor) return;
    const gm = game.users.activeGM;
    if (gm ? gm.isSelf : userId === game.user.id) syncSpikesEffect(item.actor);
  };
  Hooks.on("createItem", onFeat);
  Hooks.on("deleteItem", onFeat);
  // Catch characters that took the feat before this module was updated.
  Hooks.once("ready", () => {
    if (!game.user.isActiveGM) return;
    for (const actor of game.actors.filter((a) => a.type === "character")) {
      const hasFeat = !!spikesFeat(actor);
      const hasEffect = actor.itemTypes.effect.some(isSpikesEffect);
      if (hasFeat !== hasEffect) syncSpikesEffect(actor);
    }
  });
}
