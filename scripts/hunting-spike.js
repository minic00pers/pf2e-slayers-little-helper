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

/** Melee and thrown usages of the current spike form (a dart is thrown only; a shortsword is melee only). */
function spikeUsages(actor) {
  const strike = spikeStrike(actor);
  if (!strike) return {};
  const usages = [strike, ...(strike.altUsages ?? [])];
  return { melee: usages.find((u) => u.item?.isMelee), thrown: usages.find((u) => u.item?.isRanged) };
}

/** Rolls the Hunting Spike strike: mode "melee" or "thrown", map 0-2. */
export async function huntingSpike(actor, { mode = "melee", map = 0, event = null } = {}) {
  if (!hasFreeHand(actor)) return warnNoHand(actor);
  if (!spikeStrike(actor)) return ui.notifications.warn(localize("Spike.NoStrike"));
  const variant = spikeUsages(actor)[mode]?.variants?.[map];
  if (!variant) return;
  return variant.roll({ event });
}

/** Expansive Panoply: spikes can be clubs, darts or shortswords instead of daggers (playtest toggle). */
export const FORM_OPTION = "expansive-panoply";
export const SPIKE_FORMS = ["dagger", "club", "dart", "shortsword"];
export const expansiveFeat = (actor) => actor.itemTypes.feat.find((f) => f.slug === "expansive-panoply") ?? null;
export const spikeForm = (actor) =>
  (actor.rollOptions.all?.[FORM_OPTION] && expansiveFeat(actor)?.flags.pf2e?.rulesSelections?.expansivePanoply) || "dagger";
export const formLabel = (form) => game.i18n.localize(`PF2E.Weapon.Base.${form}`);

export async function setSpikeForm(actor, form) {
  const feat = expansiveFeat(actor);
  if (!feat || !SPIKE_FORMS.includes(form)) return;
  const on = form !== "dagger";
  await actor.toggleRollOption("all", FORM_OPTION, feat.id, on, on ? form : null);
}

function variantButtons(usage, mode, disabled) {
  return (usage?.variants ?? [])
    // Labels like "+5 (MAP -4)" wrap in the chat column, so show the bonus and put the MAP in the tooltip.
    .map((v, i) => `<button type="button" data-mode="${mode}" data-map="${i}" data-tooltip="${esc(v.label)}" ${disabled ? "disabled" : ""}>${esc(v.label.split(" (")[0])}</button>`)
    .join("");
}

function barHTML(actor) {
  const { melee, thrown } = spikeUsages(actor);
  const disabled = !actor.isOwner;
  const range = thrown?.item?.range?.increment ?? 10;
  const form = spikeForm(actor);
  const forms = expansiveFeat(actor)
    ? `<div class="slh-spike__row slh-spike__forms"><span>${esc(localize("Spike.Form"))}</span>${SPIKE_FORMS.map(
        (f) => `<button type="button" data-form="${f}" class="${f === form ? "active" : ""}" ${disabled ? "disabled" : ""}>${esc(formLabel(f))}</button>`,
      ).join("")}</div>`
    : "";
  return `${forms}
    ${melee ? `<div class="slh-spike__row"><span>${esc(localize("Spike.Melee"))}</span>${variantButtons(melee, "melee", disabled)}</div>` : ""}
    ${thrown ? `<div class="slh-spike__row"><span>${esc(localize("Spike.Thrown", { range }))}</span>${variantButtons(thrown, "thrown", disabled)}</div>` : ""}`;
}

/** Adds a form picker (with Expansive Panoply) and Melee/Thrown Strike buttons to Hunting Spike cards. */
function decorateSpikeCard(message, html) {
  const item = message.item;
  if (item?.type !== "action" || item.slug !== "hunting-spike") return;
  const actor = item.actor;
  if (!isSlayer(actor)) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const content = root?.querySelector(".message-content");
  if (!content || content.querySelector(".slh-spike")) return;
  if (!spikeStrike(actor)) return;

  const bar = document.createElement("div");
  bar.className = "slh-spike";
  bar.innerHTML = barHTML(actor);
  bar.addEventListener("click", async (ev) => {
    const button = ev.target.closest("button[data-mode], button[data-form]");
    if (!button || !actor.isOwner) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (button.dataset.form) {
      await setSpikeForm(actor, button.dataset.form);
      bar.innerHTML = barHTML(actor); // new form, new attack bonuses and usages
      return;
    }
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
