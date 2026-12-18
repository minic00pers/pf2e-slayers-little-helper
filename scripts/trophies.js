import { MODULE_ID, localize } from "./constants.js";

/** Trophy data stored on a trophy item. */
export const getTrophyData = (item) => item?.getFlag(MODULE_ID, "trophy") ?? null;
export const isTrophy = (item) => !!getTrophyData(item);
export const isTrophyCase = (item) => !!item?.getFlag(MODULE_ID, "trophyCase");

export function getTrophies(actor) {
  return actor.items.filter(isTrophy);
}

/** Trophies not currently reinforcing a hunting tool. */
export function getUnusedTrophies(actor) {
  return getTrophies(actor).filter((t) => !getTrophyData(t).attachedTo);
}

export function getTrophyCase(actor) {
  return actor.itemTypes.backpack.find(isTrophyCase) ?? null;
}

export async function ensureTrophyCase(actor) {
  const existing = getTrophyCase(actor);
  if (existing) return existing;
  const [created] = await actor.createEmbeddedDocuments("Item", [
    {
      type: "backpack",
      name: localize("TrophyCase.Name"),
      img: "icons/containers/chest/chest-reinforced-steel-brown.webp",
      system: {
        bulk: { value: 0.1, capacity: 1, ignored: 0 },
        price: { value: {} },
        level: { value: 0 },
        description: { value: `<p>${localize("TrophyCase.Description")}</p>` },
      },
      flags: { [MODULE_ID]: { trophyCase: true } },
    },
  ]);
  return created;
}

const label = (dict, key) => game.i18n.localize(dict?.[key] ?? key);

export function trophyDescription(data) {
  const traits = data.traits.map((t) => label(CONFIG.PF2E.creatureTraits, t)).join(", ");
  const damage = data.damageTypes.map((t) => label(CONFIG.PF2E.damageTypes, t)).join(", ");
  const traditions = data.traditions.map((t) => label(CONFIG.PF2E.magicTraditions, t)).join(", ");
  const senses = (data.senses ?? []).map((s) => (s.range ? `${s.label} ${s.range} ft` : s.label)).join(", ");
  return [
    `<p>${localize(data.starting ? "Trophy.StartingFrom" : "Trophy.ClaimedFrom", { name: data.sourceName })}</p>`,
    "<ul>",
    `<li><strong>${localize("Claim.Traits")}:</strong> ${traits || "—"}</li>`,
    `<li><strong>${localize("Claim.DamageTypes")}:</strong> ${damage || "—"}</li>`,
    `<li><strong>${localize("Claim.Traditions")}:</strong> ${traditions || "—"}</li>`,
    `<li><strong>${localize("Claim.Senses")}:</strong> ${foundry.utils.escapeHTML(senses) || "—"}</li>`,
    "</ul>",
  ].join("");
}

/**
 * Creates the trophy item in the Slayer's trophy case and records the foe as claimed.
 * Pass foeToken for a claim from a creature on the canvas, or source for a starting trophy
 * (a creature actor from a compendium or the sidebar, with no token and no claim record).
 * @param {object} params
 * @param {Actor} params.slayer
 * @param {TokenDocument} [params.foeToken]
 * @param {{actor: Actor, name: string}} [params.source]
 * @param {{traits: string[], damageTypes: string[], traditions: string[], senses: object[]}} params.choices
 * @param {string|null} params.discardId  trophy to delete, if the player chose to discard one
 */
export async function createTrophy({ slayer, foeToken = null, source = null, choices, discardId = null }) {
  const foe = foeToken?.actor ?? source.actor;
  const name = foeToken?.name ?? source.name ?? foe.name;
  const trophyCase = await ensureTrophyCase(slayer);
  const data = {
    sourceName: name,
    sourceActorUuid: foe.uuid,
    sourceTokenUuid: foeToken?.uuid ?? null,
    sourceLevel: foe.level,
    claimedAt: game.time.worldTime,
    starting: !foeToken,
    attachedTo: null,
    ...choices,
  };
  const img = foe.img && !foe.img.includes("mystery-man") ? foe.img : "icons/svg/skull.svg";

  const [trophy] = await slayer.createEmbeddedDocuments("Item", [
    {
      type: "equipment",
      name: localize("Trophy.Name", { name }),
      img,
      system: {
        bulk: { value: 0 },
        price: { value: {} },
        level: { value: 0 },
        containerId: trophyCase.id,
        description: { value: trophyDescription(data) },
        traits: { value: [], rarity: "common", otherTags: ["slayer-trophy"] },
      },
      flags: { [MODULE_ID]: { trophy: data } },
    },
  ]);

  if (foeToken) {
    const claimed = slayer.getFlag(MODULE_ID, "claimedFoes") ?? [];
    await slayer.setFlag(MODULE_ID, "claimedFoes", [...claimed, ...claimKeys(foeToken)]);
  }

  if (discardId) await slayer.deleteEmbeddedDocuments("Item", [discardId]);
  return trophy;
}

/** Identifiers that mark a foe as already claimed: the token, plus the actor if linked. */
export function claimKeys(foeToken) {
  return foeToken.actorLink ? [foeToken.uuid, foeToken.actor.uuid] : [foeToken.uuid];
}

export function isAlreadyClaimed(slayer, foeToken) {
  const claimed = new Set(slayer.getFlag(MODULE_ID, "claimedFoes") ?? []);
  return claimKeys(foeToken).some((k) => claimed.has(k));
}
