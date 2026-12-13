import { MODULE_ID, localize } from "./constants.js";
import { isSlayer } from "./claim-trophy.js";
import { getTrophyData } from "./trophies.js";

/**
 * Arm Bloodburst Phial (feat 14): a secondary tool. The playtest feat has no rules. The Arsenal holds
 * the trophy and its non-physical damage type; the action card gets buttons to
 * - load the phial into a held weapon: an effect gives that weapon's next Strike this turn the
 *   splash trait, 12d6 persistent bleed (14d6 at 17th) and 12 bleed splash, plus 1d6 and 1 splash
 *   of the trophy type when reinforced; it ends after that weapon's damage roll or at turn end;
 * - arm it as a bomb (needs a free hand): a temporary alchemical bomb in hand with the same damage,
 *   removed at the end of the turn if it wasn't thrown.
 */
export const PHIAL_TAG = "arm-bloodburst-phial";
const LOADED_FLAG = "bloodburstLoaded";
const BOMB_FLAG = "bloodburstBomb";
const PHYSICAL = new Set(["bludgeoning", "piercing", "slashing"]);
const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));

const DEFAULT_PHIAL = { trophyId: null, damageType: null, locked: false };

export function getPhial(actor) {
  return { ...DEFAULT_PHIAL, ...(actor.getFlag(MODULE_ID, "phial") ?? {}) };
}

export function phialTrophy(actor) {
  const id = getPhial(actor).trophyId;
  const trophy = id ? actor.items.get(id) : null;
  return trophy && getTrophyData(trophy)?.attachedTo === PHIAL_TAG ? trophy : null;
}

/** The trophy's damage types that can reinforce the phial (non-physical only). */
export const phialTypes = (trophy) => (trophy ? getTrophyData(trophy).damageTypes.filter((t) => !PHYSICAL.has(t)) : []);

export async function reinforcePhial(actor, { trophyId, damageType }) {
  const trophy = trophyId ? actor.items.get(trophyId) : null;
  if (trophy && !phialTypes(trophy).includes(damageType)) throw new Error(localize("Phial.Error.Type"));
  const phial = getPhial(actor);
  const updates = [];
  if (phial.trophyId && phial.trophyId !== trophyId && actor.items.has(phial.trophyId))
    updates.push({ _id: phial.trophyId, [`flags.${MODULE_ID}.trophy.attachedTo`]: null });
  if (trophy) updates.push({ _id: trophy.id, [`flags.${MODULE_ID}.trophy.attachedTo`]: PHIAL_TAG });
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
  await actor.setFlag(MODULE_ID, "phial", { trophyId: trophy?.id ?? null, damageType: trophy ? damageType : null, locked: true });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${localize(trophy ? "Phial.Chat.Reinforced" : "Phial.Chat.Plain", {
      actor: actor.name,
      trophy: trophy?.name ?? "",
      type: game.i18n.localize(CONFIG.PF2E.damageTypes[damageType] ?? damageType ?? ""),
    })}</p>`,
  });
}

export const bleedDice = (actor) => (actor.level >= 17 ? 14 : 12);
const reinforcedType = (actor) => (phialTrophy(actor) ? getPhial(actor).damageType : null);
const typeLabel = (t) => game.i18n.localize(CONFIG.PF2E.damageTypes[t] ?? t);

/** Damage rules for a selector (a weapon's or the bomb's damage). */
function damageRules(actor, selector) {
  const label = localize("Phial.ToolName");
  const rules = [];
  rules.push(
    { key: "DamageDice", selector, label, diceNumber: bleedDice(actor), dieSize: "d6", damageType: "bleed", category: "persistent" },
    { key: "FlatModifier", selector, label, value: 12, damageType: "bleed", damageCategory: "splash" },
  );
  const type = reinforcedType(actor);
  // PF2e folds the bleed splash into the persistent bleed on the main target; spell it out for the others.
  rules.push({
    key: "Note",
    selector,
    title: label,
    text: localize(type ? "Phial.SplashNoteTyped" : "Phial.SplashNote", { type: type ? typeLabel(type) : "" }),
  });
  if (type) {
    rules.push(
      { key: "DamageDice", selector, label: `${label} (${typeLabel(type)})`, diceNumber: 1, dieSize: "d6", damageType: type },
      { key: "FlatModifier", selector, label: `${label} (${typeLabel(type)})`, value: 1, damageType: type, damageCategory: "splash" },
    );
  }
  return rules;
}

const heldWeapons = (actor) =>
  actor.itemTypes.weapon.filter((w) => w.isHeld && !w.system.traits.value.includes("consumable") && !w.getFlag(MODULE_ID, BOMB_FLAG));

const endOfTurn = { value: 0, unit: "rounds", expiry: "turn-end", sustained: false };

/** Load the phial into a held weapon: an effect for that weapon's next Strike. */
export async function loadPhial(actor, weapon) {
  await clearPhial(actor);
  const selector = `${weapon.id}-damage`;
  await actor.createEmbeddedDocuments("Item", [
    {
      type: "effect",
      name: localize("Phial.LoadedName", { weapon: weapon.name }),
      img: "icons/consumables/potions/bottle-round-corked-red.webp",
      system: {
        rules: [
          { key: "AdjustStrike", mode: "add", property: "weapon-traits", value: "splash", definition: [`item:id:${weapon.id}`] },
          ...damageRules(actor, selector),
        ],
        duration: endOfTurn,
        description: { value: `<p>${localize("Phial.LoadedDescription", { dice: bleedDice(actor) })}</p>` },
      },
      flags: { [MODULE_ID]: { [LOADED_FLAG]: weapon.id } },
    },
  ]);
}

/** Arm the phial as a bomb: a temporary alchemical bomb in a free hand. */
export async function armBomb(actor) {
  if ((actor.handsFree ?? 1) < 1) return ui.notifications.warn(localize("Phial.NoHand", { actor: actor.name }));
  await clearPhial(actor);
  const pack = game.packs.get("pf2e.equipment-srd");
  const entry = (await pack?.getIndex())?.find((i) => i.name === "Acid Flask (Lesser)");
  const base = entry ? (await pack.getDocument(entry._id)).toObject() : null;
  if (!base) return ui.notifications.error(localize("Phial.NoBase"));
  delete base._id;
  base.name = localize("Phial.BombName");
  base.img = "icons/consumables/potions/bottle-round-corked-red.webp";
  base.system.slug = "bloodburst-phial";
  base.system.level = { value: actor.level };
  base.system.price = { value: {} };
  base.system.quantity = 1;
  base.system.traits.value = ["alchemical", "bomb", "consumable", "splash"];
  // A bomb with no base dice drops other damage rules, so a reinforced phial uses the trophy type as
  // its base damage (1d6, with 1 splash of that type) and adds the 12 bleed splash as a rule.
  const type = reinforcedType(actor);
  const persistent = { faces: 6, number: bleedDice(actor), type: "bleed" };
  base.system.damage = type ? { damageType: type, dice: 1, die: "d6", persistent } : { damageType: "bleed", dice: 0, die: "", persistent };
  base.system.splashDamage = { value: type ? 1 : 12 };
  base.system.equipped = { carryType: "held", handsHeld: 1, invested: null };
  base.system.description = { value: `<p>${localize("Phial.BombDescription")}</p>` };
  base.system.rules = [
    ...(type ? [{ key: "FlatModifier", selector: "{item|_id}-damage", label: localize("Phial.ToolName"), value: 12, damageType: "bleed", damageCategory: "splash" }] : []),
    { key: "Note", selector: "{item|_id}-damage", title: localize("Phial.ToolName"), text: localize(type ? "Phial.SplashNoteTyped" : "Phial.SplashNote", { type: type ? typeLabel(type) : "" }) },
  ];
  base.flags = { core: { sourceId: null }, [MODULE_ID]: { [BOMB_FLAG]: true } };
  await actor.createEmbeddedDocuments("Item", [base]);
}

/** Remove a loaded-phial effect and an unthrown bomb. */
export async function clearPhial(actor) {
  const ids = actor.items.filter((i) => i.getFlag(MODULE_ID, LOADED_FLAG) || i.getFlag(MODULE_ID, BOMB_FLAG)).map((i) => i.id);
  if (ids.length) await actor.deleteEmbeddedDocuments("Item", ids);
}

/** The loaded effect ends after that weapon's damage roll. */
async function onDamage(message) {
  if (message.author?.id !== game.user.id || message.flags.pf2e?.context?.type !== "damage-roll") return;
  const item = message.item;
  const actor = item?.actor;
  if (!actor) return;
  const loaded = actor.itemTypes.effect.filter((e) => e.getFlag(MODULE_ID, LOADED_FLAG) === item.id);
  if (loaded.length) await actor.deleteEmbeddedDocuments("Item", loaded.map((e) => e.id));
}

/** At turn change, drop the phial of the combatant whose turn ended. */
async function onTurnEnd(combat, changes) {
  if (!("turn" in changes || "round" in changes) || game.user !== game.users.activeGM) return;
  for (const combatant of combat.combatants) {
    const actor = combatant.actor;
    if (actor && actor !== combat.combatant?.actor) await clearPhial(actor);
  }
}

function decorateCard(message, html) {
  const item = message.item;
  if (item?.slug !== PHIAL_TAG) return;
  const actor = item.actor;
  if (!isSlayer(actor)) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const content = root?.querySelector(".message-content");
  if (!content || content.querySelector(".slh-phial")) return;
  const owner = actor.isOwner ? "" : "disabled";
  const bar = document.createElement("div");
  bar.className = "slh-spike slh-phial";
  bar.innerHTML = `
    <div class="slh-spike__row"><span>${esc(localize("Phial.LoadInto"))}</span>${heldWeapons(actor)
      .map((w) => `<button type="button" data-weapon="${w.id}" ${owner}>${esc(w.name)}</button>`)
      .join("") || `<span>${esc(localize("Phial.NoWeapon"))}</span>`}</div>
    <div class="slh-spike__row"><span>${esc(localize("Phial.OrBomb"))}</span><button type="button" data-bomb ${owner}>${esc(localize("Phial.ArmBomb"))}</button></div>`;
  bar.addEventListener("click", async (ev) => {
    const button = ev.target.closest("button");
    if (!button || !actor.isOwner) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (button.dataset.weapon) {
      const weapon = actor.items.get(button.dataset.weapon);
      if (weapon) await loadPhial(actor, weapon);
    } else if (button.hasAttribute("data-bomb")) await armBomb(actor);
  });
  content.append(bar);
}

export function registerPhial() {
  Hooks.on("renderChatMessageHTML", decorateCard);
  Hooks.on("createChatMessage", onDamage);
  Hooks.on("updateCombat", onTurnEnd);
}
