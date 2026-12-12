import { localize } from "./constants.js";
import { isSlayer } from "./claim-trophy.js";
import { wardedArmor } from "./warded.js";

const SHELTER_EFFECT = "effect-armored-shelter";
const shelterEffects = (actor) => actor?.itemTypes?.effect.filter((e) => e.slug === SHELTER_EFFECT) ?? [];

async function endShelter(actor, reason) {
  const effects = shelterEffects(actor);
  if (!effects.length) return;
  await actor.deleteEmbeddedDocuments("Item", effects.map((e) => e.id));
  ui.notifications.info(localize(`Shelter.Ended.${reason}`, { actor: actor.name }));
}

const ATTACK_ROLLS = new Set(["attack-roll", "spell-attack-roll"]);
function isAttack(message) {
  const context = message.flags.pf2e?.context;
  if (!context) return false;
  if (ATTACK_ROLLS.has(context.type)) return true;
  return !!(context.traits?.includes?.("attack") || context.options?.includes?.("action:trait:attack"));
}

/**
 * Armored Shelter lasts until the end of your next turn (the playtest effect handles that), or until
 * you move from your space or use an attack action. This module handles the last two.
 */
export function registerArmoredShelter() {
  Hooks.on("updateToken", (token, changes, _options, userId) => {
    if (userId !== game.user.id || !("x" in changes || "y" in changes)) return;
    endShelter(token.actor, "Moved");
  });
  Hooks.on("createChatMessage", (message) => {
    if (message.author?.id !== game.user.id) return;
    const actor = message.actor;
    if (!actor || !shelterEffects(actor).length) return;
    if (isAttack(message)) endShelter(actor, "Attacked");
  });
  // Requirement: wearing the Warded Mail.
  Hooks.on("createChatMessage", (message) => {
    if (message.author?.id !== game.user.id) return;
    const item = message.item;
    if (item?.type !== "action" || item.slug !== "armored-shelter" || !isSlayer(item.actor)) return;
    const armor = wardedArmor(item.actor);
    if (!armor?.isEquipped) ui.notifications.warn(localize("Shelter.NotWorn", { actor: item.actor.name }));
  });
}
