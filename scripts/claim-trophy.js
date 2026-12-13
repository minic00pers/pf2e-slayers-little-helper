import { MODULE_ID, localize } from "./constants.js";
import { isAlreadyClaimed } from "./trophies.js";
import { isMarkedQuarry } from "./quarry.js";
import { isTemporaryQuarry } from "./quarry-limit.js";
import { ClaimTrophyDialog } from "./claim-dialog.js";

export const isSlayer = (actor) => actor?.type === "character" && actor.class?.slug === "slayer";

function inActiveEncounter(actor) {
  return game.combats.some((c) => c.started && c.combatants.some((cb) => cb.actorId === actor.id || cb.actor === actor));
}

function isDead(actor, tokenDoc) {
  if (actor.isDead) return true;
  if ((actor.hitPoints?.value ?? 1) <= 0) return true;
  if (actor.statuses?.has?.("dead")) return true;
  return !!tokenDoc.combatant?.defeated;
}

/**
 * Checks every requirement and returns the target token, or null after warning the user.
 * The GM skips the encounter check so they can claim on a player's behalf.
 */
export function validateClaim(slayer) {
  const warn = (key, data) => {
    ui.notifications.warn(localize(`Claim.Error.${key}`, data));
    return null;
  };
  if (!isSlayer(slayer)) return warn("NotSlayer");
  if (!slayer.isOwner) return warn("NotOwner");
  if (inActiveEncounter(slayer)) return warn("InCombat");

  const targets = [...game.user.targets];
  if (targets.length !== 1) return warn("OneTarget");
  const tokenDoc = targets[0].document;
  const foe = tokenDoc.actor;
  if (!foe || foe === slayer) return warn("OneTarget");
  if (!isDead(foe, tokenDoc)) return warn("NotDead", { name: tokenDoc.name });
  if (isTemporaryQuarry(slayer, tokenDoc)) return warn("TemporaryQuarry", { name: tokenDoc.name });
  if (!game.settings.get(MODULE_ID, "claimAnyCreature") && !isMarkedQuarry(slayer, tokenDoc))
    return warn("NotQuarry", { name: tokenDoc.name });
  if (isAlreadyClaimed(slayer, tokenDoc)) return warn("AlreadyClaimed", { name: tokenDoc.name });
  return tokenDoc;
}

/** Entry point: validate, then open the dialog. */
export function claimTrophy(slayer) {
  slayer ??= game.user.character ?? canvas.tokens.controlled[0]?.actor;
  if (!slayer) return ui.notifications.warn(localize("Claim.Error.NoActor"));
  const foeToken = validateClaim(slayer);
  if (!foeToken) return null;
  return new ClaimTrophyDialog({ slayer, foeToken }).render({ force: true });
}
