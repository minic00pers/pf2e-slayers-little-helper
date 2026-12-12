import { localize } from "./constants.js";
import { isSlayer } from "./claim-trophy.js";
import { spikeStrike } from "./panoply.js";

const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));

/** Hunting Spike needs a free hand (the spike is drawn as part of the action). */
export function hasFreeHand(actor) {
  return (actor.handsFree ?? 1) >= 1;
}

function warnNoHand(actor) {
  ui.notifications.warn(localize("Spike.NoHand", { actor: actor.name }));
}

/** Rolls the Hunting Spike strike: mode "melee" or "thrown", map 0-2. */
export async function huntingSpike(actor, { mode = "melee", map = 0, event = null } = {}) {
  if (!hasFreeHand(actor)) return warnNoHand(actor);
  const strike = spikeStrike(actor);
  if (!strike) return ui.notifications.warn(localize("Spike.NoStrike"));
  const usage = mode === "thrown" ? strike.altUsages?.find((u) => u.item?.isRanged) : strike;
  const variant = usage?.variants?.[map];
  if (!variant) return;
  return variant.roll({ event });
}

function variantButtons(usage, mode, disabled) {
  return (usage?.variants ?? [])
    // Labels like "+5 (MAP -4)" wrap in the chat column, so show the bonus and put the MAP in the tooltip.
    .map((v, i) => `<button type="button" data-mode="${mode}" data-map="${i}" data-tooltip="${esc(v.label)}" ${disabled ? "disabled" : ""}>${esc(v.label.split(" (")[0])}</button>`)
    .join("");
}

/** Adds Melee and Thrown Strike buttons to Hunting Spike action cards. */
function decorateSpikeCard(message, html) {
  const item = message.item;
  if (item?.type !== "action" || item.slug !== "hunting-spike") return;
  const actor = item.actor;
  if (!isSlayer(actor)) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const content = root?.querySelector(".message-content");
  if (!content || content.querySelector(".slh-spike")) return;
  const strike = spikeStrike(actor);
  if (!strike) return;
  const thrown = strike.altUsages?.find((u) => u.item?.isRanged);
  const disabled = !actor.isOwner;
  const range = thrown?.item?.range?.increment ?? 10;

  const bar = document.createElement("div");
  bar.className = "slh-spike";
  bar.innerHTML = `
    <div class="slh-spike__row"><span>${esc(localize("Spike.Melee"))}</span>${variantButtons(strike, "melee", disabled)}</div>
    ${thrown ? `<div class="slh-spike__row"><span>${esc(localize("Spike.Thrown", { range }))}</span>${variantButtons(thrown, "thrown", disabled)}</div>` : ""}`;
  bar.addEventListener("click", async (ev) => {
    const button = ev.target.closest("button[data-mode]");
    if (!button || !actor.isOwner) return;
    ev.preventDefault();
    ev.stopPropagation();
    await huntingSpike(actor, { mode: button.dataset.mode, map: Number(button.dataset.map), event: ev });
  });
  content.append(bar);
}

export function registerHuntingSpike() {
  Hooks.on("renderChatMessageHTML", decorateSpikeCard);
  Hooks.on("createChatMessage", (message) => {
    if (message.author?.id !== game.user.id) return;
    const item = message.item;
    if (item?.type !== "action" || item.slug !== "hunting-spike" || !isSlayer(item.actor)) return;
    if (!hasFreeHand(item.actor)) warnNoHand(item.actor);
  });
}
