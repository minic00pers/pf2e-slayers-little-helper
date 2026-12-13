import { localize } from "./constants.js";
import { isSlayer } from "./claim-trophy.js";
import { BLADE_TAG } from "./arsenal.js";

const HONED_OPTION = "honed-strike";
const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));

/** Strikes that count as a bloodseeking blade: the blade and, with Paired Bloodseeker, the paired weapon. */
const bladeStrikes = (actor) =>
  (actor.system.actions ?? [])
    .filter((s) => s.item?.system?.traits?.otherTags?.includes(BLADE_TAG) && s.ready !== false)
    // Combination weapons (like a triggerbrand) list the ranged mode first: offer the melee mode.
    .map((s) => (s.item.isRanged ? s.altUsages?.find((u) => u.item?.isMelee) ?? s : s));

/** Adds a row of Strike buttons per blade weapon to Honed Strike cards; each roll gets the +2. */
function decorateHonedCard(message, html) {
  const item = message.item;
  if (item?.type !== "action" || item.slug !== "honed-strike") return;
  const actor = item.actor;
  if (!isSlayer(actor)) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const content = root?.querySelector(".message-content");
  if (!content || content.querySelector(".slh-spike")) return;
  const strikes = bladeStrikes(actor);
  if (!strikes.length) return;
  const disabled = actor.isOwner ? "" : "disabled";

  const bar = document.createElement("div");
  bar.className = "slh-spike";
  bar.innerHTML = strikes
    .map(
      (s, si) => `<div class="slh-spike__row"><span>${esc(s.item.name)}</span>${s.variants
        .map((v, i) => `<button type="button" data-strike="${si}" data-map="${i}" data-tooltip="${esc(v.label)}" ${disabled}>${esc(v.label.split(" (")[0])}</button>`)
        .join("")}</div>`,
    )
    .join("");
  bar.addEventListener("click", async (ev) => {
    const button = ev.target.closest("button[data-strike]");
    if (!button || !actor.isOwner) return;
    ev.preventDefault();
    ev.stopPropagation();
    // Look the strike up again: the actor may have been re-prepared since the card rendered.
    const strike = bladeStrikes(actor)[Number(button.dataset.strike)];
    const variant = strike?.variants[Number(button.dataset.map)];
    if (!variant) return;
    // The playtest +2 keys on the action's "honed-strike" toggle: switch it on for this roll only.
    const was = !!actor.rollOptions.all?.[HONED_OPTION];
    if (!was) await actor.toggleRollOption("all", HONED_OPTION, item.id, true);
    try {
      await bladeStrikes(actor)[Number(button.dataset.strike)]?.variants[Number(button.dataset.map)]?.roll({ event: ev });
    } finally {
      if (!was) await actor.toggleRollOption("all", HONED_OPTION, item.id, false);
    }
  });
  content.append(bar);
}

export function registerHonedStrike() {
  Hooks.on("renderChatMessageHTML", decorateHonedCard);
}
