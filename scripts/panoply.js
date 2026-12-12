import { MODULE_ID, localize } from "./constants.js";
import { getTrophyData } from "./trophies.js";

export const PANOPLY_TAG = "consecrated-panoply";
export const TRAIT_OPTION = "hunting-spike-trait";
export const MATERIAL_OPTION = "hunting-spike-material";
export const CHARMS_OPTION = "safeguard-charms-reinforced";
export const SANCTIFICATIONS = ["holy", "unholy"];

const DEFAULT_PANOPLY = { trophyId: null, sanctification: "holy", material: null, locked: false };

export function getPanoply(actor) {
  return { ...DEFAULT_PANOPLY, ...(actor.getFlag(MODULE_ID, "panoply") ?? {}) };
}
export const setPanoply = (actor, changes) => actor.setFlag(MODULE_ID, "panoply", { ...getPanoply(actor), ...changes });

export const panoplyFeat = (actor) => actor.itemTypes.feat.find((f) => f.slug === PANOPLY_TAG) ?? null;
export const spikeAction = (actor) => actor.itemTypes.action.find((a) => a.slug === "hunting-spike") ?? null;
export const spikeStrike = (actor) => actor.system.actions?.find((s) => s.slug === "hunting-spike") ?? null;

/** Materials offered by Specialized Arsenal: cold iron or silver from 7th level, adamantine from 19th. */
export function materialChoices(actor) {
  if (!actor.itemTypes.feat.some((f) => f.slug === "specialized-arsenal") || actor.level < 7) return [];
  return actor.level >= 19 ? ["cold-iron", "silver", "adamantine"] : ["cold-iron", "silver"];
}

export const materialLabel = (m) =>
  game.i18n.localize({ "cold-iron": "PF2E.PreciousMaterialColdIron", silver: "PF2E.PreciousMaterialSilver", adamantine: "PF2E.PreciousMaterialAdamantine" }[m] ?? m);
export const sanctificationLabel = (s) => game.i18n.localize(s === "unholy" ? "PF2E.TraitUnholy" : "PF2E.TraitHoly");

/** Rune levels the playtest data applies to the spikes (ItemAlteration on the feat). */
export function spikeRunes(actor) {
  if (!materialChoices(actor).length) return null;
  const level = actor.level >= 19 ? 3 : actor.level >= 13 ? 2 : 1;
  return { potency: level, striking: ["", "striking", "greater striking", "major striking"][level] };
}

export function panoplyTrophy(actor) {
  const id = getPanoply(actor).trophyId;
  const trophy = id ? actor.items.get(id) : null;
  return trophy && getTrophyData(trophy)?.attachedTo === PANOPLY_TAG ? trophy : null;
}

const isCharmsEffect = (item) => !!item.getFlag(MODULE_ID, "safeguardCharms");

/**
 * Safeguard Charms (reinforced): +1 status to saves against creatures with any of the trophy's traits,
 * and against spells of any of its traditions. The playtest's own toggle applies to every save, so we
 * keep it off and use a predicated modifier instead. Status bonuses don't stack with the quarry one.
 */
async function syncCharms(actor, trophy) {
  const existing = actor.itemTypes.effect.filter(isCharmsEffect).map((e) => e.id);
  if (existing.length) await actor.deleteEmbeddedDocuments("Item", existing);
  const option = actor.rollOptions.all?.[CHARMS_OPTION];
  const feat = panoplyFeat(actor);
  if (option && feat) await actor.toggleRollOption("all", CHARMS_OPTION, feat.id, false);
  if (!trophy) return;

  const data = getTrophyData(trophy);
  const traits = data.traits ?? [];
  const traditions = data.traditions ?? [];
  const any = [
    ...traits.map((t) => `origin:trait:${t}`),
    // Saves against a spell carry the spell's options unprefixed (item:type:spell, item:trait:<tradition>).
    ...(traditions.length
      ? [{ and: ["item:type:spell", { or: traditions.flatMap((t) => [`item:trait:${t}`, `spellcasting:tradition:${t}`]) }] }]
      : []),
  ];
  if (!any.length) return;

  const traitText = traits.map((t) => game.i18n.localize(CONFIG.PF2E.creatureTraits[t] ?? t)).join(", ");
  const tradText = traditions.map((t) => game.i18n.localize(CONFIG.PF2E.magicTraditions[t] ?? t)).join(", ");
  await actor.createEmbeddedDocuments("Item", [
    {
      type: "effect",
      name: localize("Panoply.EffectName", { trophy: trophy.name }),
      img: "icons/magic/holy/meditation-chi-focus-blue.webp",
      system: {
        rules: [
          {
            key: "FlatModifier",
            selector: "saving-throw",
            type: "status",
            value: 1,
            label: localize("Panoply.EffectLabel"),
            predicate: [{ or: any }],
          },
        ],
        duration: { value: -1, unit: "unlimited", expiry: null, sustained: false },
        description: {
          value: `<p>${localize("Panoply.EffectDescription", { traits: traitText || "—", traditions: tradText || "—" })}</p>`,
        },
      },
      flags: { [MODULE_ID]: { safeguardCharms: trophy.id } },
    },
  ]);
}

export async function reinforcePanoply(actor, { trophyId, sanctification, material }) {
  const panoply = getPanoply(actor);
  const trophy = trophyId ? actor.items.get(trophyId) : null;
  if (!SANCTIFICATIONS.includes(sanctification)) sanctification = "holy";
  const materials = materialChoices(actor);
  if (!materials.includes(material)) material = materials[0] ?? null;

  const updates = [];
  if (panoply.trophyId && panoply.trophyId !== trophyId && actor.items.has(panoply.trophyId))
    updates.push({ _id: panoply.trophyId, [`flags.${MODULE_ID}.trophy.attachedTo`]: null });
  if (trophy) updates.push({ _id: trophy.id, [`flags.${MODULE_ID}.trophy.attachedTo`]: PANOPLY_TAG });
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);

  const spike = spikeAction(actor);
  if (spike) await actor.toggleRollOption("all", TRAIT_OPTION, spike.id, true, sanctification);
  const feat = panoplyFeat(actor);
  if (feat && material) await actor.toggleRollOption("all", MATERIAL_OPTION, feat.id, true, material);

  await syncCharms(actor, trophy);
  await setPanoply(actor, { trophyId: trophy?.id ?? null, sanctification, material, locked: true });

  const extras = [sanctificationLabel(sanctification), material ? materialLabel(material) : null].filter(Boolean).join(", ");
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${localize(trophy ? "Panoply.Chat.Reinforced" : "Panoply.Chat.Plain", { actor: actor.name, trophy: trophy?.name ?? "", extras })}</p>`,
  });
}
