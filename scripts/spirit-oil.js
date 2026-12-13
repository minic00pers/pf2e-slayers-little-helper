import { MODULE_ID, localize } from "./constants.js";
import { isSlayer } from "./claim-trophy.js";
import { getTrophyData } from "./trophies.js";

/**
 * Apply Spirit Oil (feat 4): the oil pot is a secondary tool. The playtest effect already adds the
 * deadly step and the reinforced 1d4 persistent damage on a crit, but asks for the weapon, whether
 * it's reinforced and the damage type (any type) each time. Here the Arsenal holds the trophy and
 * type, and the feat's chat card gets one button per wielded weapon that applies the effect directly.
 */
export const OIL_TAG = "apply-spirit-oil";
const OIL_EFFECT_UUID = "Compendium.pf2e-playtest-data.rr-playtest-effects.Item.S5xVqvYkCGViyooc";
const OIL_EFFECT_SLUG = "effect-apply-spirit-oil";

const DEFAULT_OIL = { trophyId: null, damageType: null, locked: false };
const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));

export function getOil(actor) {
  return { ...DEFAULT_OIL, ...(actor.getFlag(MODULE_ID, "oil") ?? {}) };
}
export const setOil = (actor, changes) => actor.setFlag(MODULE_ID, "oil", { ...getOil(actor), ...changes });

export function oilTrophy(actor) {
  const id = getOil(actor).trophyId;
  const trophy = id ? actor.items.get(id) : null;
  return trophy && getTrophyData(trophy)?.attachedTo === OIL_TAG ? trophy : null;
}

export async function reinforceOil(actor, { trophyId, damageType }) {
  const trophy = trophyId ? actor.items.get(trophyId) : null;
  if (trophy && !getTrophyData(trophy).damageTypes.includes(damageType)) throw new Error(localize("Arsenal.Error.DamageType"));
  const oil = getOil(actor);
  const updates = [];
  if (oil.trophyId && oil.trophyId !== trophyId && actor.items.has(oil.trophyId))
    updates.push({ _id: oil.trophyId, [`flags.${MODULE_ID}.trophy.attachedTo`]: null });
  if (trophy) updates.push({ _id: trophy.id, [`flags.${MODULE_ID}.trophy.attachedTo`]: OIL_TAG });
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
  await setOil(actor, { trophyId: trophy?.id ?? null, damageType: trophy ? damageType : null, locked: true });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${localize(trophy ? "Oil.Chat.Reinforced" : "Oil.Chat.Plain", {
      actor: actor.name,
      trophy: trophy?.name ?? "",
      type: game.i18n.localize(CONFIG.PF2E.damageTypes[damageType] ?? damageType ?? ""),
    })}</p>`,
  });
}

const wieldedWeapons = (actor) =>
  actor.itemTypes.weapon.filter((w) => w.system.equipped?.carryType === "held" && !w.system.traits.value.includes("consumable"));

/** Creates the playtest effect with every choice already made. */
export async function applySpiritOil(actor, weapon) {
  if ((actor.handsFree ?? 1) < 1) ui.notifications.warn(localize("Oil.NoHand", { actor: actor.name }));
  const source = await fromUuid(OIL_EFFECT_UUID);
  if (!source) return ui.notifications.error(localize("Oil.NoEffect"));
  const oil = getOil(actor);
  const reinforced = !!(oilTrophy(actor) && oil.damageType);
  const data = source.toObject();
  delete data._id;
  data.system.rules = data.system.rules.map((r) => {
    if (r.key !== "ChoiceSet") return r;
    if (r.flag === "weapon") return { ...r, selection: weapon.id };
    if (r.rollOption === "apply-spirit-oil") return { ...r, selection: reinforced ? "reinforced" : "not-reinforced" };
    if (r.flag === "damageType") return { ...r, selection: oil.damageType ?? "fire" };
    return r;
  });
  data.flags = foundry.utils.mergeObject(data.flags ?? {}, {
    pf2e: { rulesSelections: { weapon: weapon.id, applySpiritOil: reinforced ? "reinforced" : "not-reinforced", ...(reinforced ? { damageType: oil.damageType } : {}) } },
  });
  data.name = `${data.name} (${weapon.name})`;
  const existing = actor.itemTypes.effect.filter((e) => e.slug === OIL_EFFECT_SLUG);
  if (existing.length) await actor.deleteEmbeddedDocuments("Item", existing.map((e) => e.id));
  await actor.createEmbeddedDocuments("Item", [data]);
}

function decorateOilCard(message, html) {
  const item = message.item;
  if (item?.slug !== OIL_TAG) return;
  const actor = item.actor;
  if (!isSlayer(actor)) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const content = root?.querySelector(".message-content");
  if (!content || content.querySelector(".slh-ignition")) return;
  const weapons = wieldedWeapons(actor);
  if (!weapons.length) return;
  const bar = document.createElement("div");
  bar.className = "slh-ignition";
  bar.innerHTML = `<span>${esc(localize("Oil.ApplyTo"))}</span>${weapons
    .map((w) => `<button type="button" data-weapon="${w.id}" ${actor.isOwner ? "" : "disabled"}>${esc(w.name)}</button>`)
    .join("")}`;
  bar.addEventListener("click", async (ev) => {
    const button = ev.target.closest("button[data-weapon]");
    if (!button || !actor.isOwner) return;
    ev.preventDefault();
    ev.stopPropagation();
    const weapon = actor.items.get(button.dataset.weapon);
    if (weapon) await applySpiritOil(actor, weapon);
  });
  content.append(bar);
}

export function registerSpiritOil() {
  Hooks.on("renderChatMessageHTML", decorateOilCard);
}
