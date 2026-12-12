import { MODULE_ID } from "./constants.js";
const QUARRY_SLUG = "quarry";
const QUARRY_EFFECT = "effect-mark-quarry";

/**
 * True if the token is this Slayer's marked quarry. "Effect: Mark Quarry" can end up in two places:
 * on the Slayer (its TokenMark rule records the targeted token), or on the foe itself (applied
 * from the Mark Quarry action card), with the Slayer as the effect's origin. Accept either.
 */
export function isMarkedQuarry(slayer, tokenDoc) {
  if (!slayer || !tokenDoc) return false;
  const marks = slayer.synthetics?.tokenMarks;
  if ([marks?.get(tokenDoc.uuid) ?? []].flat().includes(QUARRY_SLUG)) return true;

  const foe = tokenDoc.actor;
  return !!foe?.itemTypes?.effect?.some((effect) => {
    const marksQuarry =
      effect.slug === QUARRY_EFFECT || effect.system.rules.some((r) => r.key === "TokenMark" && r.slug === QUARRY_SLUG);
    if (!marksQuarry) return false;
    const origin = effect.system.context?.origin?.actor;
    return !origin || origin === slayer.uuid;
  });
}

/**
 * "Effect: Mark Quarry" applied to the foe (the usual flow from the action card) leaves the Slayer
 * without a TokenMark, so playtest rules keyed on origin:mark:quarry (Fortified Plate, Safeguard
 * Charms) never fire. Mirror it: give the Slayer a managed TokenMark effect pointing at the foe's token.
 */
const MIRROR_FLAG = "quarryMirror";
const isQuarryEffect = (item) =>
  item?.type === "effect" &&
  (item.slug === QUARRY_EFFECT || item.system.rules.some((r) => r.key === "TokenMark" && r.slug === QUARRY_SLUG));

function responsibleFor(actor) {
  const gm = game.users.activeGM;
  return gm ? gm.isSelf : actor.isOwner;
}

async function mirrorQuarry(effect) {
  const foe = effect.parent;
  const originUuid = effect.system.context?.origin?.actor;
  if (!foe || !originUuid || originUuid === foe.uuid) return;
  const slayer = fromUuidSync(originUuid);
  if (slayer?.type !== "character" || slayer.class?.slug !== "slayer" || !responsibleFor(slayer)) return;
  const token = foe.token ?? foe.getActiveTokens(true, true)[0];
  if (!token || [slayer.synthetics?.tokenMarks?.get(token.uuid) ?? []].flat().includes(QUARRY_SLUG)) return;
  await slayer.createEmbeddedDocuments("Item", [
    {
      type: "effect",
      name: game.i18n.format("PF2E_SLH.Quarry.MirrorName", { name: token.name }),
      img: effect.img,
      system: {
        rules: [{ key: "TokenMark", slug: QUARRY_SLUG, uuid: token.uuid }],
        duration: { value: -1, unit: "unlimited", expiry: null, sustained: false },
        description: { value: `<p>${game.i18n.localize("PF2E_SLH.Quarry.MirrorDescription")}</p>` },
      },
      flags: { [MODULE_ID]: { [MIRROR_FLAG]: effect.uuid } },
    },
  ]);
}

async function unmirrorQuarry(effect) {
  for (const actor of game.actors.filter((a) => a.type === "character")) {
    const mirrors = actor.itemTypes.effect.filter((e) => e.getFlag(MODULE_ID, MIRROR_FLAG) === effect.uuid);
    if (mirrors.length && responsibleFor(actor)) await actor.deleteEmbeddedDocuments("Item", mirrors.map((e) => e.id));
  }
}

export function registerQuarryMirror() {
  Hooks.on("createItem", (item) => {
    if (isQuarryEffect(item) && !item.getFlag(MODULE_ID, MIRROR_FLAG)) mirrorQuarry(item);
  });
  Hooks.on("deleteItem", (item) => {
    if (isQuarryEffect(item) && !item.getFlag(MODULE_ID, MIRROR_FLAG)) unmirrorQuarry(item);
  });
  // Deleting an unlinked token removes its effects without a deleteItem hook, so clean up by token.
  Hooks.on("deleteToken", async (token) => {
    for (const actor of game.actors.filter((a) => a.type === "character")) {
      const mirrors = actor.itemTypes.effect.filter(
        (e) => e.getFlag(MODULE_ID, MIRROR_FLAG) && e.system.rules.some((r) => r.uuid === token.uuid),
      );
      if (mirrors.length && responsibleFor(actor)) await actor.deleteEmbeddedDocuments("Item", mirrors.map((e) => e.id));
    }
  });
}
