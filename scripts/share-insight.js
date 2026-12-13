import { MODULE_ID, localize } from "./constants.js";
import { isSlayer } from "./claim-trophy.js";
import { isMarkedQuarry } from "./quarry.js";
import { signatureTools } from "./arsenal.js";

/**
 * Share Insight (feat 10). The playtest data has "Effect: Share Insight", but it asks for the benefit
 * each time, needs a manual "against my quarry" toggle, and then applies the save bonus and the
 * resistance against everything. Here:
 * - the daily benefit is picked in the Arsenal when reinforcing (flag insight {benefit, locked});
 * - the action card gets a button that gives every ally within 30 feet a 1-minute effect;
 * - the effect carries a TokenMark ("shared-quarry") on the Slayer's quarry, so each benefit is
 *   keyed to that creature: saves (origin:mark), resistance (origin:mark), resistance ignoring
 *   (tagged damage rolls, applied by the Bloody Fuller applyDamage patch);
 * - Chymist's Vials gives low-light vision, or darkvision to allies that already have it.
 * Players can't edit other actors, so the effects are created by the active GM over the socket.
 */
export const INSIGHT_TAG = "share-insight";
export const BENEFITS = ["bloodseeking-blade", "chymists-vials", "consecrated-panoply", "warded-mail"];
const EFFECT_UUID = "Compendium.pf2e-playtest-data.rr-playtest-effects.Item.Xwo4jfTkwTLW2RHQ";
const EFFECT_FLAG = "shareInsight";
const MARK = "shared-quarry";
const RANGE = 30;
const SOCKET = `module.${MODULE_ID}`;
const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));

const DEFAULT_INSIGHT = { benefit: null, locked: false };
export function getInsight(actor) {
  return { ...DEFAULT_INSIGHT, ...(actor.getFlag(MODULE_ID, "insight") ?? {}) };
}

/** Benefits the Slayer can pick: one per signature tool they have. */
export const benefitChoices = (actor) => {
  const tools = new Set(signatureTools(actor).map((t) => t.slug));
  return BENEFITS.filter((b) => tools.has(b));
};
export const benefitLabel = (benefit) => localize(`Insight.Benefit.${benefit}`);

export async function reinforceInsight(actor, { benefit }) {
  if (!benefitChoices(actor).includes(benefit)) throw new Error(localize("Insight.Error.Benefit"));
  await actor.setFlag(MODULE_ID, "insight", { benefit, locked: true });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${localize("Insight.Chat.Reinforced", { actor: actor.name, benefit: benefitLabel(benefit) })}</p>`,
  });
}

/** The Slayer's quarry tokens on the current scene (two with Double Quarry). */
function quarryTokens(actor) {
  return canvas.scene?.tokens.filter((t) => t.actor !== actor && isMarkedQuarry(actor, t)) ?? [];
}

/** Allies (same alliance, not the Slayer) whose tokens are within 30 feet of the Slayer's token. */
export function alliesInRange(actor) {
  const token = actor.getActiveTokens(true, false)[0];
  if (!token) return [];
  const alliance = actor.alliance;
  return canvas.tokens.placeables.filter((t) => {
    const other = t.actor;
    if (!other || other === actor || t === token || !alliance || other.alliance !== alliance) return false;
    if (!["character", "npc", "familiar"].includes(other.type)) return false;
    return token.distanceTo(t) <= RANGE;
  });
}

/** Rules for the chosen benefit. */
function benefitRules(benefit, ally, quarryUuids) {
  const rules = [{ key: "RollOption", option: `share-insight:${benefit}` }];
  for (const uuid of quarryUuids) rules.push({ key: "TokenMark", slug: MARK, uuid });
  const vsQuarry = [`origin:mark:${MARK}`];
  switch (benefit) {
    case "bloodseeking-blade":
      rules.push({
        key: "Note",
        selector: ["strike-damage", "damage"],
        predicate: [`target:mark:${MARK}`],
        title: "{item|name}",
        text: localize("Insight.BladeNote"),
      });
      break;
    case "chymists-vials": {
      const senses = ally.system.perception?.senses ?? ally.perception?.senses ?? [];
      const hasLowLight = [...senses].some((s) => s.type === "low-light-vision");
      rules.push({ key: "Sense", selector: hasLowLight ? "darkvision" : "low-light-vision" });
      break;
    }
    case "consecrated-panoply":
      rules.push({ key: "FlatModifier", selector: ["saving-throw"], type: "status", value: 1, predicate: vsQuarry });
      break;
    case "warded-mail":
      rules.push({ key: "Resistance", type: "all-damage", value: 5, predicate: vsQuarry });
      break;
  }
  return rules;
}

/** Builds the per-ally effect sources. */
async function effectSources(slayer, benefit, allies, quarryUuids) {
  const source = await fromUuid(EFFECT_UUID);
  const base = source?.toObject() ?? { type: "effect", name: localize("Insight.EffectName"), img: "icons/magic/perception/eye-ringed-glow-yellow.webp", system: {} };
  delete base._id;
  return allies.map((ally) => {
    const data = foundry.utils.deepClone(base);
    data.name = `${data.name} (${benefitLabel(benefit)})`;
    data.system.rules = benefitRules(benefit, ally, quarryUuids);
    data.system.duration = { value: 1, unit: "minutes", expiry: "turn-start", sustained: false };
    data.system.context = {
      origin: { actor: slayer.uuid, token: slayer.getActiveTokens(true, true)[0]?.uuid ?? null, item: null, spellcasting: null, rollOptions: [] },
      target: null,
      roll: null,
    };
    data.flags = foundry.utils.mergeObject(data.flags ?? {}, {
      [MODULE_ID]: { [EFFECT_FLAG]: { benefit, slayer: slayer.uuid, quarries: quarryUuids } },
    });
    return { actorUuid: ally.uuid, data };
  });
}

/** Creates the effects (GM side, or locally when the user owns every ally). */
async function createEffects(entries) {
  for (const { actorUuid, data } of entries) {
    const actor = await fromUuid(actorUuid);
    if (!actor) continue;
    const old = actor.itemTypes.effect.filter((e) => e.getFlag(MODULE_ID, EFFECT_FLAG));
    if (old.length) await actor.deleteEmbeddedDocuments("Item", old.map((e) => e.id));
    await actor.createEmbeddedDocuments("Item", [data]);
  }
}

export async function shareInsight(actor) {
  actor ??= canvas.tokens?.controlled[0]?.actor ?? game.user.character;
  if (!actor || !isSlayer(actor)) return ui.notifications.warn(localize("Combo.NoActor"));
  const { benefit } = getInsight(actor);
  if (!benefit) return ui.notifications.warn(localize("Insight.NoBenefit", { actor: actor.name }));
  const allies = alliesInRange(actor).map((t) => t.actor);
  if (!allies.length) return ui.notifications.warn(localize("Insight.NoAllies", { actor: actor.name }));
  const quarries = quarryTokens(actor);
  if (!quarries.length && benefit !== "chymists-vials") ui.notifications.warn(localize("Insight.NoQuarry", { actor: actor.name }));

  const entries = await effectSources(actor, benefit, allies, quarries.map((t) => t.uuid));
  if (allies.every((a) => a.isOwner)) await createEffects(entries);
  else if (game.users.activeGM) game.socket.emit(SOCKET, { type: "shareInsight", entries });
  else return ui.notifications.warn(localize("Insight.NoGM"));

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${localize("Insight.Chat.Shared", {
      actor: actor.name,
      benefit: benefitLabel(benefit),
      allies: allies.map((a) => esc(a.name)).join(", "),
    })}</p>${quarries.length ? `<p>${localize(benefit === "chymists-vials" ? "Insight.Chat.VialsSense" : "Insight.Chat.Quarry", { quarry: quarries.map((t) => esc(t.name)).join(", ") })}</p>` : ""}`,
  });
}

/** Allies hitting the shared quarry ignore 3 of its resistance (same mechanism as Bloody Fuller). */
function onPreCreateChatMessage(message) {
  if (message.flags.pf2e?.context?.type !== "damage-roll") return;
  const actor = message.actor;
  const effect = actor?.itemTypes?.effect?.find((e) => e.getFlag(MODULE_ID, EFFECT_FLAG)?.benefit === "bloodseeking-blade");
  if (!effect) return;
  const flag = effect.getFlag(MODULE_ID, EFFECT_FLAG);
  const quarries = flag.quarries ?? [flag.quarry].filter(Boolean);
  const target = message.flags.pf2e?.context?.target?.token;
  if (!target || !quarries.includes(target)) return;
  if (message.rolls.some((r) => r.options?.[MODULE_ID]?.ignoreResistance)) return; // a Slayer's own blade
  const ignore = { amount: 3, allTypes: true, targetToken: target };
  const rolls = message.rolls.map((roll) => {
    roll.options[MODULE_ID] = { ignoreResistance: ignore };
    return JSON.stringify(roll.toJSON());
  });
  message.updateSource({ rolls, [`flags.${MODULE_ID}.ignoreResistance`]: ignore });
}

/** A "Share with allies" button on the Share Insight action card. */
function decorateCard(message, html) {
  const item = message.item;
  if (item?.slug !== INSIGHT_TAG) return;
  const actor = item.actor;
  if (!isSlayer(actor)) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const content = root?.querySelector(".message-content");
  if (!content || content.querySelector(".slh-insight")) return;
  const { benefit } = getInsight(actor);
  const bar = document.createElement("div");
  bar.className = "slh-ignition slh-insight";
  bar.innerHTML = benefit
    ? `<button type="button" ${actor.isOwner ? "" : "disabled"}><i class="fa-solid fa-eye"></i> ${esc(localize("Insight.Button", { benefit: benefitLabel(benefit) }))}</button>`
    : `<span>${esc(localize("Insight.NoBenefit", { actor: actor.name }))}</span>`;
  bar.querySelector("button")?.addEventListener("click", async (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    if (actor.isOwner) await shareInsight(actor);
  });
  content.append(bar);
}

export function registerShareInsight() {
  Hooks.on("renderChatMessageHTML", decorateCard);
  Hooks.on("preCreateChatMessage", onPreCreateChatMessage);
  Hooks.once("ready", () => {
    game.socket.on(SOCKET, (payload) => {
      if (payload?.type !== "shareInsight" || game.user !== game.users.activeGM) return;
      createEffects(payload.entries);
    });
  });
}
