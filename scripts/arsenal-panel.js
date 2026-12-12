import { MODULE_ID, localize } from "./constants.js";
import { isSlayer } from "./claim-trophy.js";
import { getTrophyData } from "./trophies.js";
import { canShift, weaponConfigurations } from "./shifting-hunt.js";
import {
  RUNES, attachableTrophies, eligibleWeapons, getArsenal, hasFeat, hasSpecializedArsenal, reinforce,
  signatureTools, unlock, weaponDice,
} from "./arsenal.js";
import { VIALS_TAG, getVials, ignitionTypes, reinforceVials, toolkit, vialsTrophy } from "./vials.js";

const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));
const dmgLabel = (t) => game.i18n.localize(CONFIG.PF2E.damageTypes[t] ?? t);
const option = (value, label, selected) =>
  `<option value="${esc(value)}" ${selected ? "selected" : ""}>${esc(label)}</option>`;

function lockedView(actor, arsenal) {
  const weapon = actor.items.get(arsenal.weaponId);
  const trophy = actor.items.get(arsenal.trophyId);
  const rows = [
    [localize("Arsenal.Weapon"), weapon?.name ?? "—"],
    [localize("Arsenal.Trophy"), trophy?.name ?? localize("Arsenal.NoTrophy")],
  ];
  if (trophy) {
    const config = weaponConfigurations(weapon);
    const spent = arsenal.fullerSpent ? ` · ${localize("Arsenal.SpentThisTurn")}` : "";
    if (arsenal.damageTypeAlt && config)
      rows.push([
        `${localize("Arsenal.BloodyFuller")} (${config.primary}/${config.alt})`,
        `${dmgLabel(arsenal.damageType)}/${dmgLabel(arsenal.damageTypeAlt)}${spent}`,
      ]);
    else rows.push([localize("Arsenal.BloodyFuller"), `${dmgLabel(arsenal.damageType)}${spent}`]);
  }
  if (arsenal.rune) rows.push([localize("Arsenal.Rune"), game.i18n.localize(`PF2E.WeaponPropertyRune.${arsenal.rune}.Name`)]);
  if (weapon) rows.push([localize("Arsenal.IgnoreResistance"), localize(hasSpecializedArsenal(actor) ? "Arsenal.IgnoreAll" : "Arsenal.IgnorePhysical", { amount: 1 + weaponDice(weapon) })]);
  return rows
    .map(([k, v]) => `<div class="slh-arsenal__row"><span class="slh-arsenal__label">${esc(k)}</span><span class="slh-arsenal__value">${esc(v)}</span></div>`)
    .join("");
}

function editView(actor, arsenal) {
  const weapons = eligibleWeapons(actor);
  const trophies = attachableTrophies(actor);  // blade
  const selectedWeapon = actor.items.get(arsenal.weaponId) ?? weapons.find((w) => w.system.traits.otherTags?.includes("bloodseeking-blade")) ?? weapons[0];
  const selectedTrophy = actor.items.get(arsenal.trophyId) ?? null;
  const trophyTypes = selectedTrophy ? getTrophyData(selectedTrophy).damageTypes : [];
  const shifting = canShift(actor, selectedWeapon);
  const config = weaponConfigurations(selectedWeapon);

  const typeSelect = (name, current) =>
    `<select name="${name}" ${selectedTrophy ? "" : "disabled"}>${trophyTypes.map((t) => option(t, dmgLabel(t), t === current)).join("")}</select>`;

  const row = (label, control) =>
    `<label class="slh-arsenal__row"><span class="slh-arsenal__label">${esc(label)}</span><span class="slh-arsenal__control">${control}</span></label>`;
  const fullerLabel = shifting
    ? `${localize("Arsenal.BloodyFuller")} (${config.primary}/${config.alt})`
    : localize("Arsenal.BloodyFuller");
  const fullerControl = shifting
    ? `${typeSelect("damageType", arsenal.damageType)}<span class="slh-arsenal__sep">/</span>${typeSelect("damageTypeAlt", arsenal.damageTypeAlt ?? arsenal.damageType)}`
    : typeSelect("damageType", arsenal.damageType);

  return [
    row(localize("Arsenal.Weapon"), `<select name="weaponId">${weapons.map((w) => option(w.id, w.name, w.id === selectedWeapon?.id)).join("")}</select>`),
    row(localize("Arsenal.Trophy"), `<select name="trophyId">${option("", localize("Arsenal.NoTrophy"), !selectedTrophy)}${trophies.map((t) => option(t.id, t.name, t.id === selectedTrophy?.id)).join("")}</select>`),
    row(fullerLabel, fullerControl),
    hasSpecializedArsenal(actor)
      ? row(localize("Arsenal.Rune"), `<select name="rune">${RUNES.map((r) => option(r, game.i18n.localize(`PF2E.WeaponPropertyRune.${r}.Name`), r === arsenal.rune)).join("")}</select>`)
      : "",
    `<p class="slh-arsenal__help">${esc(localize("Arsenal.Help"))}</p>`,
  ].join("");
}

const senseText = (trophy) =>
  (getTrophyData(trophy).senses ?? []).map((x) => (x.range ? `${x.label} ${x.range} ft` : x.label)).join(", ") || "—";

function vialsLockedView(actor) {
  const kit = toolkit(actor);
  const trophy = vialsTrophy(actor);
  const rows = [
    [localize("Vials.Toolkit"), kit?.name ?? "—"],
    [localize("Arsenal.Trophy"), trophy?.name ?? localize("Arsenal.NoTrophy")],
    [localize("Vials.Ignition"), ignitionTypes(actor).map(dmgLabel).join(", ")],
  ];
  if (trophy) rows.push([localize("Vials.Eye"), senseText(trophy)]);
  return rows
    .map(([k, v]) => `<div class="slh-arsenal__row"><span class="slh-arsenal__label">${esc(k)}</span><span class="slh-arsenal__value">${esc(v)}</span></div>`)
    .join("");
}

function vialsEditView(actor) {
  const kit = toolkit(actor);
  const current = vialsTrophy(actor);
  const trophies = attachableTrophies(actor, VIALS_TAG);
  const row = (label, control) =>
    `<label class="slh-arsenal__row"><span class="slh-arsenal__label">${esc(label)}</span><span class="slh-arsenal__control">${control}</span></label>`;
  return [
    `<div class="slh-arsenal__row"><span class="slh-arsenal__label">${esc(localize("Vials.Toolkit"))}</span><span class="slh-arsenal__value">${esc(kit?.name ?? "—")}</span></div>`,
    row(localize("Arsenal.Trophy"), `<select name="trophyId">${option("", localize("Arsenal.NoTrophy"), !current)}${trophies.map((t) => option(t.id, t.name, t.id === current?.id)).join("")}</select>`),
    `<p class="slh-arsenal__help">${esc(localize("Vials.Help"))}</p>`,
  ].join("");
}

function toolBlock(actor, tool, editable) {
  const block = document.createElement("div");
  block.className = "slh-arsenal__tool";
  block.dataset.tool = tool.slug;
  const isBlade = tool.slug === "bloodseeking-blade";
  const locked = isBlade ? getArsenal(actor).locked : getVials(actor).locked;
  const state = locked ? localize("Arsenal.Locked") : localize("Arsenal.Unlocked.Label");

  let body;
  if (!tool.supported) body = `<p class="slh-arsenal__help">${esc(localize("Arsenal.Unsupported", { tool: tool.feat.name }))}</p>`;
  else if (locked || !editable) body = isBlade ? lockedView(actor, getArsenal(actor)) : vialsLockedView(actor);
  else body = isBlade ? editView(actor, getArsenal(actor)) : vialsEditView(actor);

  const buttons = [];
  if (tool.supported && editable && !locked) buttons.push(`<button type="button" data-slh="reinforce"><i class="fa-solid fa-hammer"></i> ${esc(localize("Arsenal.Reinforce"))}</button>`);
  if (tool.supported && locked && game.user.isGM) buttons.push(`<button type="button" data-slh="unlock"><i class="fa-solid fa-lock-open"></i> ${esc(localize("Arsenal.Unlock"))}</button>`);

  block.innerHTML = `
    <h4><span>${esc(tool.feat.name)}</span>${tool.supported ? `<span class="slh-arsenal__state">${esc(state)}</span>` : ""}</h4>
    <div class="slh-arsenal__body">${body}</div>
    ${buttons.length ? `<footer>${buttons.join("")}</footer>` : ""}`;

  const value = (n) => block.querySelector(`[name=${n}]`)?.value || null;
  block.querySelector("[data-slh=unlock]")?.addEventListener("click", () => unlock(actor, "GM"));

  if (!isBlade) {
    block.querySelector("[data-slh=reinforce]")?.addEventListener("click", async (ev) => {
      ev.currentTarget.disabled = true;
      try {
        await reinforceVials(actor, { trophyId: value("trophyId") });
      } catch (error) {
        ui.notifications.error(error.message);
        ev.currentTarget.disabled = false;
      }
    });
    return block;
  }

  block.querySelector("[name=trophyId]")?.addEventListener("change", (ev) => {
    // Re-render the damage-type choices from the newly picked trophy.
    const trophy = actor.items.get(ev.currentTarget.value);
    const types = trophy ? getTrophyData(trophy).damageTypes : [];
    for (const select of block.querySelectorAll("[name=damageType], [name=damageTypeAlt]")) {
      select.innerHTML = types.map((t) => option(t, dmgLabel(t), false)).join("");
      select.disabled = !trophy;
    }
  });
  block.querySelector("[name=weaponId]")?.addEventListener("change", async (ev) => {
    // Saving the draft weapon re-renders the sheet, which shows or hides the Shifting Hunt row.
    await actor.setFlag(MODULE_ID, "arsenal", { ...getArsenal(actor), weaponId: ev.currentTarget.value });
  });
  block.querySelector("[data-slh=reinforce]")?.addEventListener("click", async (ev) => {
    ev.currentTarget.disabled = true;
    try {
      await reinforce(actor, {
        weaponId: value("weaponId"),
        trophyId: value("trophyId"),
        damageType: value("damageType"),
        damageTypeAlt: value("damageTypeAlt"),
        rune: value("rune"),
      });
    } catch (error) {
      ui.notifications.error(error.message);
      ev.currentTarget.disabled = false;
    }
  });
  return block;
}

function renderArsenal(sheet, html) {
  const actor = sheet.actor;
  if (!isSlayer(actor)) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const inventory = root?.querySelector("section[data-inventory]");
  if (!inventory) return;
  inventory.querySelector(".slh-arsenal")?.remove();

  const tools = signatureTools(actor);
  const editable = actor.isOwner && sheet.isEditable;
  const panel = document.createElement("section");
  panel.className = "slh-arsenal";
  panel.innerHTML = `<header><h3>${esc(localize("Arsenal.Title"))}</h3></header>`;
  if (!tools.length) panel.insertAdjacentHTML("beforeend", `<p class="slh-arsenal__help">${esc(localize("Arsenal.NoTool"))}</p>`);
  for (const tool of tools) panel.append(toolBlock(actor, tool, editable));
  inventory.prepend(panel);
}

export function registerArsenalPanel() {
  Hooks.on("renderActorSheet", renderArsenal);
  Hooks.on("pf2e.restForTheNight", (actor) => {
    if (isSlayer(actor) && actor.isOwner) unlock(actor, "Rest");
  });
  Hooks.on(`${MODULE_ID}.trophyClaimed`, ({ slayer }) => unlock(slayer, "Claim"));
}
