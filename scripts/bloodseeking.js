import { MODULE_ID } from "./constants.js";
import { isSlayer } from "./claim-trophy.js";
import { isMarkedQuarry } from "./quarry.js";
import { BLADE_TAG, FULLER_OPTION, bladeFeat, getArsenal, hasSpecializedArsenal, setArsenal, weaponDice } from "./arsenal.js";

const APPLYING = Symbol("slh-applying");
const PHYSICAL_RESISTANCES = new Set(["physical", "bludgeoning", "piercing", "slashing", "all-damage"]);

const isDamageRoll = (message) => message.flags.pf2e?.context?.type === "damage-roll";
const isBladeStrike = (message) => {
  const item = message.item;
  return item?.type === "weapon" && item.system.traits.otherTags?.includes(BLADE_TAG) && isSlayer(item.actor);
};

/** The client that should write to this actor: an active owning player, otherwise the active GM. */
function isResponsibleClient(actor) {
  const players = game.users.filter((u) => u.active && !u.isGM && actor.testUserPermission(u, "OWNER"));
  const responsible = players.sort((a, b) => a.id.localeCompare(b.id))[0] ?? game.users.activeGM;
  return responsible?.id === game.user.id;
}

const turnKey = (combat) => `${combat.id}:${combat.round}:${combat.turn}`;
const inCombat = (actor, combat = game.combat) =>
  !!combat?.started && combat.combatants.some((c) => c.actorId === actor.id || c.actor === actor);

function quarryTargetUuid(message, actor) {
  const target = message.flags.pf2e?.context?.target?.token;
  if (!target) return null;
  const tokenDoc = fromUuidSync(target);
  return isMarkedQuarry(actor, tokenDoc) ? target : null;
}

/**
 * Bloody Fuller initial benefit: tag damage rolls against the quarry so that, when the damage is
 * applied, the quarry's resistance is lowered by 1 + the weapon's damage dice.
 */
function onPreCreateChatMessage(message) {
  if (!isDamageRoll(message) || !isBladeStrike(message)) return;
  const weapon = message.item;
  const actor = weapon.actor;
  const targetToken = quarryTargetUuid(message, actor);
  if (!targetToken) return;

  const ignore = {
    amount: 1 + weaponDice(weapon),
    allTypes: hasSpecializedArsenal(actor),
    targetToken,
  };
  const rolls = message.rolls.map((roll) => {
    roll.options[MODULE_ID] = { ignoreResistance: ignore };
    return JSON.stringify(roll.toJSON());
  });
  message.updateSource({ rolls, [`flags.${MODULE_ID}.ignoreResistance`]: ignore });
}

/** Bloody Fuller reinforced: once the extra dice have been rolled this turn, switch them off. */
async function onCreateChatMessage(message) {
  if (message.author?.id !== game.user.id) return;
  await spendFuller(message);
}

/** Switch Bloody Fuller's extra dice off for the rest of the turn if this damage roll used them. */
export async function spendFuller(message) {
  if (!isDamageRoll(message) || !isBladeStrike(message)) return;
  const actor = message.item.actor;
  if (!inCombat(actor)) return;
  const options = message.flags.pf2e?.context?.options ?? [];
  if (!options.includes(FULLER_OPTION)) return;
  const feat = bladeFeat(actor);
  if (!feat) return;
  await actor.toggleRollOption("all", FULLER_OPTION, feat.id, false);
  await setArsenal(actor, { fullerSpent: turnKey(game.combat) });
}

/** At every turn change, give each Slayer whose extra dice were spent their Bloody Fuller back. */
async function restoreFuller(combat) {
  for (const actor of game.actors.filter((a) => isSlayer(a))) {
    const arsenal = getArsenal(actor);
    if (!arsenal.fullerSpent || !arsenal.trophyId) continue;
    if (combat && arsenal.fullerSpent === turnKey(combat)) continue;
    if (!isResponsibleClient(actor)) continue;
    const feat = bladeFeat(actor);
    if (!feat) continue;
    await actor.toggleRollOption("all", FULLER_OPTION, feat.id, true, arsenal.damageType);
    await setArsenal(actor, { fullerSpent: null });
  }
}

/**
 * Lowers the quarry's matching resistances for the duration of one damage application, so the
 * system's own resistance math (crits, exceptions, doubling) stays intact.
 */
async function applyDamageWrapper(wrapped, params = {}) {
  const ignore = params.damage?.options?.[MODULE_ID]?.ignoreResistance;
  if (params[APPLYING]) return wrapped(params);
  const targetMatches = ignore && (params.token?.uuid === ignore.targetToken || this.token?.uuid === ignore.targetToken);
  const attributes = this.system?.attributes;
  if (!targetMatches || !attributes?.resistances?.length) return wrapped(params);

  const originalResistances = attributes.resistances;
  attributes.resistances = originalResistances.flatMap((r) => {
    if (!ignore.allTypes && !PHYSICAL_RESISTANCES.has(r.type)) return [r];
    const value = r.value - ignore.amount;
    if (value <= 0) return [];
    return [new r.constructor({ type: r.type, value, exceptions: r.exceptions, doubleVs: r.doubleVs, definition: r.definition, source: r.source })];
  });
  try {
    return await wrapped({ ...params, [APPLYING]: true });
  } finally {
    attributes.resistances = originalResistances;
  }
}

/**
 * Wrap applyDamage on every PF2e actor class. Other modules already wrap these per class, and
 * libWrapper then skips wrappers on the shared base class, so the base class alone isn't enough.
 */
function patchApplyDamage() {
  if (typeof libWrapper === "undefined") return console.warn(`${MODULE_ID} | libWrapper missing; resistance ignoring disabled`);
  for (const [key, cls] of Object.entries(CONFIG.PF2E?.Actor?.documentClasses ?? {})) {
    if (typeof cls?.prototype?.applyDamage !== "function") continue;
    libWrapper.register(MODULE_ID, `CONFIG.PF2E.Actor.documentClasses.${key}.prototype.applyDamage`, applyDamageWrapper, "WRAPPER");
  }
}

export function registerBloodseeking() {
  Hooks.on("preCreateChatMessage", onPreCreateChatMessage);
  Hooks.on("createChatMessage", onCreateChatMessage);
  Hooks.on("updateCombat", (combat, changes) => {
    if ("turn" in changes || "round" in changes) restoreFuller(combat);
  });
  Hooks.on("deleteCombat", () => restoreFuller(null));
  Hooks.once("setup", patchApplyDamage);
}
