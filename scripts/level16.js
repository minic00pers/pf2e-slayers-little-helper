import { localize } from "./constants.js";
import { isSlayer } from "./claim-trophy.js";

/**
 * Level 16 signature-tool feats. The playtest data already covers:
 * - Impenetrable Shelter: +2 circumstance to Fortitude and Will vs area effects in Armored Shelter.
 * - Unerring Edge: Honed Strike's bonus becomes +3.
 * Gaps filled here:
 * - Unerring Edge: a note on Honed Strike attacks that hidden and concealed are ignored (no flat check).
 * - Inferno Vial: the Ignition Vial card keeps its 15-foot cone link; it's switched to 30 feet.
 * - Vicious Spike: a failed Hunting Spike Strike gets a button that rolls the hit damage with every
 *   die treated as a 1.
 */
const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));
const hasFeat = (actor, slug) => !!actor?.itemTypes?.feat.some((f) => f.slug === slug);
const rootOf = (html) => (html instanceof HTMLElement ? html : html?.[0]);

/**
 * Inferno Vial: point the Ignition Vial card's cone at 30 feet. PF2e 8.x renders the area as
 * <a class="effect-area" data-type="cone" data-distance="15">; PF2e 7.x (Foundry v13) as
 * <span data-pf2-effect-area="cone" data-pf2-distance="15">. Handle both.
 */
const INFERNO_LINKS = [
  ["a.effect-area[data-type=cone][data-distance='15']", "distance"],
  ["[data-pf2-effect-area=cone][data-pf2-distance='15']", "pf2Distance"],
];
function inferno(message, html) {
  const item = message.item;
  if (item?.slug !== "ignition-vial" || !hasFeat(item.actor, "inferno-vial")) return;
  const root = rootOf(html);
  for (const [selector, key] of INFERNO_LINKS) {
    for (const link of root?.querySelectorAll(selector) ?? []) {
      link.dataset[key] = "30";
      const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) node.textContent = node.textContent.replace("15", "30");
      link.dataset.tooltip = localize("Level16.Inferno");
    }
  }
}

/** Replace every "XdY" in a damage formula with X (each die counts as a 1). */
export const minimizeFormula = (formula) => formula.replace(/(\d*)d(\d+)/g, (_m, n) => String(Number(n || 1)));

async function rollMinimumDamage(message) {
  const strike = message._strike;
  if (!strike) return ui.notifications.warn(localize("Level16.NoStrike"));
  const DamageRoll = CONFIG.Dice.rolls.find((r) => r.name === "DamageRoll");
  const hook = Hooks.on("preCreateChatMessage", (msg) => {
    if (msg.flags.pf2e?.context?.type !== "damage-roll" || msg.author?.id !== game.user.id) return;
    Hooks.off("preCreateChatMessage", hook);
    const rolls = msg.rolls.map((roll) => {
      const min = new DamageRoll(minimizeFormula(roll._formula ?? roll.formula), {}, foundry.utils.deepClone(roll.options));
      min.evaluateSync();
      return JSON.stringify(min.toJSON());
    });
    msg.updateSource({ rolls, flavor: `${msg.flavor ?? ""}<p><strong>${esc(localize("Level16.ViciousFlavor"))}</strong></p>` });
  });
  try {
    await strike.damage({});
  } finally {
    setTimeout(() => Hooks.off("preCreateChatMessage", hook), 5000);
  }
}

/** Vicious Spike: a button on failed Hunting Spike attack cards. */
function vicious(message, html) {
  const context = message.flags.pf2e?.context;
  if (context?.type !== "attack-roll" || context.outcome !== "failure") return;
  if (!(context.domains ?? []).includes("hunting-spike-attack-roll")) return;
  const actor = message.actor;
  if (!isSlayer(actor) || !hasFeat(actor, "vicious-spike")) return;
  const content = rootOf(html)?.querySelector(".message-content");
  if (!content || content.querySelector(".slh-vicious")) return;
  const bar = document.createElement("div");
  bar.className = "slh-ignition slh-vicious";
  bar.innerHTML = `<button type="button" ${actor.isOwner ? "" : "disabled"}><i class="fa-solid fa-droplet"></i> ${esc(localize("Level16.ViciousButton"))}</button>`;
  bar.querySelector("button").addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    if (actor.isOwner) rollMinimumDamage(message);
  });
  content.append(bar);
}

/** Unerring Edge: Honed Strike attacks ignore hidden and concealed; make that visible on the card. */
function unerring(message, html) {
  const context = message.flags.pf2e?.context;
  if (context?.type !== "attack-roll" || !(context.options ?? []).includes("honed-strike")) return;
  if (!hasFeat(message.actor, "unerring-edge")) return;
  const content = rootOf(html)?.querySelector(".message-content");
  if (!content || content.querySelector(".slh-unerring")) return;
  const note = document.createElement("p");
  note.className = "slh-unerring";
  note.innerHTML = `<strong>${esc(localize("Level16.UnerringTitle"))}</strong> ${esc(localize("Level16.UnerringNote"))}`;
  content.append(note);
}

export function registerLevel16() {
  Hooks.on("renderChatMessageHTML", (message, html) => {
    inferno(message, html);
    vicious(message, html);
    unerring(message, html);
  });
}
