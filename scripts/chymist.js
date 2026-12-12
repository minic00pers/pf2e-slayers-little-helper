import { MODULE_ID, localize } from "./constants.js";
import { isSlayer } from "./claim-trophy.js";
import { getTrophyData } from "./trophies.js";
import { currentIgnitionType, ignitionTypes, setIgnitionType, vialsTrophy } from "./vials.js";

const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));
const dmgLabel = (t) => game.i18n.localize(CONFIG.PF2E.damageTypes[t] ?? t);
const EYE_IMG = "icons/creatures/eyes/slime-single-red.webp";
const isEyeEffect = (item) => !!item.getFlag(MODULE_ID, "chymistsEye");

/**
 * Chymist's Eye: pick one of the trophy's senses (if reinforced) and add a 10-minute effect.
 * Only senses PF2e knows get a Sense rule; free-text ones (cloudsight) are recorded in the effect.
 */
export async function chymistsEye(actor) {
  const trophy = vialsTrophy(actor);
  const senses = trophy ? getTrophyData(trophy).senses ?? [] : [];

  let sense = null;
  if (senses.length) {
    const options = senses
      .map((s, i) => `<label class="slh-radio"><input type="radio" name="sense" value="${i}" ${i === 0 ? "checked" : ""}> ${esc(s.range ? `${s.label} ${s.range} ft` : s.label)}</label>`)
      .join("");
    const index = await foundry.applications.api.DialogV2.prompt({
      window: { title: localize("Eye.Title"), icon: "fa-solid fa-eye" },
      content: `<p>${esc(localize("Eye.Prompt", { trophy: trophy.name }))}</p><div class="slh-radios">${options}</div>
        <p class="slh-warning"><i class="fa-solid fa-triangle-exclamation"></i> ${esc(localize("Eye.Warning"))}</p>`,
      ok: { label: localize("Eye.Drink"), icon: "fa-solid fa-flask", callback: (_ev, button) => button.form.elements.sense.value },
      rejectClose: false,
    });
    if (index === null || index === undefined) return;
    sense = senses[Number(index)];
  }

  const rules = sense && !sense.custom && CONFIG.PF2E.senses[sense.key]
    ? [{ key: "Sense", selector: sense.key, acuity: sense.acuity ?? "precise", ...(sense.range ? { range: sense.range } : {}) }]
    : [];
  const name = sense ? localize("Eye.EffectNameSense", { sense: sense.label }) : localize("Eye.EffectName");
  const description = [
    `<p>${localize("Eye.Base")}</p>`,
    sense ? `<p>${localize("Eye.Reinforced", { sense: esc(sense.label), trophy: esc(trophy.name) })}</p>` : "",
    `<p><strong>${localize("Eye.WarningLabel")}</strong> ${localize("Eye.Warning")}</p>`,
  ].join("");

  const existing = actor.itemTypes.effect.filter(isEyeEffect).map((e) => e.id);
  if (existing.length) await actor.deleteEmbeddedDocuments("Item", existing);
  await actor.createEmbeddedDocuments("Item", [
    {
      type: "effect",
      name,
      img: EYE_IMG,
      system: {
        rules,
        duration: { value: 10, unit: "minutes", expiry: "turn-start", sustained: false },
        description: { value: description },
      },
      flags: { [MODULE_ID]: { chymistsEye: sense?.key ?? true } },
    },
  ]);
  ui.notifications.warn(localize("Eye.Warning"));
}

/** Adds damage-type buttons to Ignition Vial chat cards when the trophy offers more than one type. */
function decorateIgnitionCard(message, html) {
  const item = message.item;
  if (item?.slug !== "ignition-vial") return;
  const actor = item.actor;
  if (!isSlayer(actor)) return;
  const types = ignitionTypes(actor);
  if (types.length < 2) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const content = root?.querySelector(".message-content");
  if (!content || content.querySelector(".slh-ignition")) return;

  const current = currentIgnitionType(actor);
  const bar = document.createElement("div");
  bar.className = "slh-ignition";
  bar.innerHTML = `<span>${esc(localize("Vials.IgnitionType"))}</span>${types
    .map((t) => `<button type="button" data-type="${esc(t)}" class="${t === current ? "active" : ""}" ${actor.isOwner ? "" : "disabled"}>${esc(dmgLabel(t))}</button>`)
    .join("")}`;
  bar.addEventListener("click", async (ev) => {
    const button = ev.target.closest("button[data-type]");
    if (!button || !actor.isOwner) return;
    ev.preventDefault();
    ev.stopPropagation();
    bar.querySelectorAll("button").forEach((b) => (b.disabled = true));
    await setIgnitionType(actor, button.dataset.type);
    // The card's damage link and traits are baked into the message, so rebuild its content.
    const fresh = await item.toMessage(null, { create: false });
    const content = fresh?.content ?? fresh?._source?.content;
    if (content && (message.isOwner || game.user.isGM)) await message.update({ content });
    else ui.chat?.updateMessage?.(message);
  });
  content.append(bar);
}

export function registerChymist() {
  Hooks.on("createChatMessage", (message) => {
    if (message.author?.id !== game.user.id) return;
    const item = message.item;
    if (item?.slug !== "chymists-eye" || !isSlayer(item.actor)) return;
    chymistsEye(item.actor);
  });
  Hooks.on("renderChatMessageHTML", decorateIgnitionCard);
}
