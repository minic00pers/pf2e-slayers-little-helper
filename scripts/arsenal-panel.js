import { MODULE_ID, localize } from "./constants.js";
import { isSlayer } from "./claim-trophy.js";
import { getTrophyData } from "./trophies.js";
import { canShift, weaponConfigurations } from "./shifting-hunt.js";
import {
  RUNES, attachableTrophies, eligibleWeapons, getArsenal, hasFeat, hasSpecializedArsenal, reinforce,
  signatureTools, unlock, weaponDice,
} from "./arsenal.js";
import { VIALS_TAG, getVials, ignitionTypes, reinforceVials, toolkit, vialsTrophy } from "./vials.js";
import {
  PANOPLY_TAG, SANCTIFICATIONS, getPanoply, materialChoices, materialLabel, panoplyTrophy, reinforcePanoply,
  sanctificationLabel, spikeRunes,
} from "./panoply.js";
import { SPIKE_FORMS, expansiveFeat, formLabel, setSpikeForm, spikeForm } from "./hunting-spike.js";
import {
  WARDED_TAG, eligibleArmor, getWarded, hasSpecialized, plateValue, reinforceWarded, reinforcedValue, wardedArmor, wardedTrophy,
} from "./warded.js";
import { PAIRED_TAG, SHARED, eligiblePaired, getPaired, pairedDamageType, pairedTrophy, pairedWeapon, reinforcePaired } from "./paired.js";
import { OIL_TAG, getOil, oilTrophy, reinforceOil } from "./spirit-oil.js";
import { FLASK_TAG, elixirChoices, flaskItem, flaskTrophy, getFlask, loadElixirs, reinforceFlask } from "./catalyzing-flask.js";
import { benefitChoices, benefitLabel, getInsight, reinforceInsight } from "./share-insight.js";
import { LENSES_TAG, getLenses, lensesTrophy, reinforceLenses, traitLabels } from "./lenses.js";
import { PHIAL_TAG, bleedDice, getPhial, phialTrophy, phialTypes, reinforcePhial } from "./phial.js";
import { addStartingTrophy, canAddStartingTrophy } from "./starting-trophy.js";
import { SPIKES_TAG, getSpikes, reinforceSpikes, spikeDamage, spikesTrophy } from "./spikes.js";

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
  const selectedWeapon = actor.items.get(arsenal.weaponId) ?? weapons.find((w) => w._source.system.traits.otherTags?.includes("bloodseeking-blade")) ?? weapons[0];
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

const valueRow = (k, v) =>
  `<div class="slh-arsenal__row"><span class="slh-arsenal__label">${esc(k)}</span><span class="slh-arsenal__value">${esc(v)}</span></div>`;
const controlRow = (label, control) =>
  `<label class="slh-arsenal__row"><span class="slh-arsenal__label">${esc(label)}</span><span class="slh-arsenal__control">${control}</span></label>`;

function charmsText(trophy) {
  if (!trophy) return localize("Panoply.CharmsQuarry");
  const data = getTrophyData(trophy);
  const traits = (data.traits ?? []).map((t) => game.i18n.localize(CONFIG.PF2E.creatureTraits[t] ?? t));
  const trads = (data.traditions ?? []).map((t) => game.i18n.localize(CONFIG.PF2E.magicTraditions[t] ?? t));
  return [
    localize("Panoply.CharmsQuarry"),
    traits.length ? localize("Panoply.CharmsTrophy", { traits: traits.join(", ") }) : null,
    trads.length ? localize("Panoply.CharmsSpells", { traditions: trads.join(", ") }) : null,
  ].filter(Boolean).join("; ");
}

/** Expansive Panoply: the spike form can change at any time, so it isn't locked by Reinforce. */
function formRow(actor) {
  if (!expansiveFeat(actor)) return "";
  const form = spikeForm(actor);
  const control = actor.isOwner
    ? `<select name="spikeForm" data-slh-live>${SPIKE_FORMS.map((f) => option(f, formLabel(f), f === form)).join("")}</select>`
    : esc(formLabel(form));
  return controlRow(localize("Spike.Form"), control);
}

function panoplyLockedView(actor) {
  const panoply = getPanoply(actor);
  const trophy = panoplyTrophy(actor);
  const runes = spikeRunes(actor);
  const spikes = [sanctificationLabel(panoply.sanctification), panoply.material ? materialLabel(panoply.material) : null].filter(Boolean).join(", ");
  return [
    valueRow(localize("Arsenal.Trophy"), trophy?.name ?? localize("Arsenal.NoTrophy")),
    valueRow(localize("Panoply.Charms"), charmsText(trophy)),
    valueRow(localize("Panoply.Sanctification"), spikes),
    runes ? valueRow(localize("Panoply.Runes"), localize("Panoply.RunesValue", { ...runes, form: formLabel(spikeForm(actor)).toLowerCase() })) : "",
    formRow(actor),
  ].join("");
}

function panoplyEditView(actor) {
  const panoply = getPanoply(actor);
  const current = panoplyTrophy(actor);
  const trophies = attachableTrophies(actor, PANOPLY_TAG);
  const materials = materialChoices(actor);
  return [
    controlRow(localize("Arsenal.Trophy"), `<select name="trophyId">${option("", localize("Arsenal.NoTrophy"), !current)}${trophies.map((t) => option(t.id, t.name, t.id === current?.id)).join("")}</select>`),
    formRow(actor),
    controlRow(localize("Panoply.Sanctification"), `<select name="sanctification">${SANCTIFICATIONS.map((v) => option(v, sanctificationLabel(v), v === panoply.sanctification)).join("")}</select>`),
    materials.length
      ? controlRow(localize("Panoply.Material"), `<select name="material">${materials.map((m) => option(m, materialLabel(m), m === panoply.material)).join("")}</select>`)
      : "",
    `<p class="slh-arsenal__help">${esc(localize("Panoply.Help"))}</p>`,
  ].join("");
}

function wardedLockedView(actor) {
  const warded = getWarded(actor);
  const armor = wardedArmor(actor);
  const trophy = wardedTrophy(actor);
  const worn = armor?.isEquipped && armor?.isWorn !== false;
  const rows = [
    valueRow(localize("Warded.Armor"), armor ? `${armor.name}${worn ? "" : ` (${localize("Warded.NotWorn")})`}` : "—"),
    valueRow(localize("Arsenal.Trophy"), trophy?.name ?? localize("Arsenal.NoTrophy")),
    valueRow(localize("Warded.Plate"), localize(hasSpecialized(actor) ? "Warded.PlateAll" : "Warded.PlatePhysical", { value: plateValue(armor) })),
  ];
  if (trophy && warded.damageType)
    rows.push(valueRow(localize("Warded.Reinforced"), localize("Warded.ReinforcedValue", { value: reinforcedValue(actor), type: dmgLabel(warded.damageType) })));
  return rows.join("");
}

function wardedEditView(actor) {
  const warded = getWarded(actor);
  const current = wardedArmor(actor);
  const trophy = wardedTrophy(actor);
  const trophies = attachableTrophies(actor, WARDED_TAG);
  const types = trophy ? getTrophyData(trophy).damageTypes : [];
  return [
    controlRow(localize("Warded.Armor"), `<select name="armorId">${eligibleArmor(actor).map((a) => option(a.id, a.name, a.id === current?.id)).join("")}</select>`),
    controlRow(localize("Arsenal.Trophy"), `<select name="trophyId">${option("", localize("Arsenal.NoTrophy"), !trophy)}${trophies.map((t) => option(t.id, t.name, t.id === trophy?.id)).join("")}</select>`),
    controlRow(localize("Warded.Reinforced"), `<select name="damageType" ${trophy ? "" : "disabled"}>${types.map((t) => option(t, dmgLabel(t), t === warded.damageType)).join("")}</select>`),
    `<p class="slh-arsenal__help">${esc(localize("Warded.Help"))}</p>`,
  ].join("");
}

function pairedLockedView(actor) {
  const paired = getPaired(actor);
  const trophy = pairedTrophy(actor);
  const type = pairedDamageType(actor);
  const shared = paired.trophyId === SHARED;
  return [
    valueRow(localize("Paired.Weapon"), pairedWeapon(actor)?.name ?? "—"),
    valueRow(localize("Arsenal.Trophy"), trophy ? (shared ? localize("Paired.SharedTrophy", { trophy: trophy.name }) : trophy.name) : localize("Arsenal.NoTrophy")),
    valueRow(localize("Arsenal.BloodyFuller"), type ? `${dmgLabel(type)} (d4)` : "—"),
  ].join("");
}

function pairedEditView(actor) {
  const paired = getPaired(actor);
  const weapons = eligiblePaired(actor);
  const current = pairedWeapon(actor) ?? weapons[0];
  const blade = pairedTrophy(actor, SHARED);
  const own = attachableTrophies(actor, PAIRED_TAG);
  const trophy = pairedTrophy(actor);
  const types = trophy ? getTrophyData(trophy).damageTypes : [];
  const type = pairedDamageType(actor);
  const trophyOptions = [
    option(SHARED, blade ? localize("Paired.SharedTrophy", { trophy: blade.name }) : localize("Paired.SharedNone"), paired.trophyId === SHARED),
    ...own.map((t) => option(t.id, t.name, t.id === paired.trophyId)),
  ].join("");
  return [
    controlRow(localize("Paired.Weapon"), weapons.length
      ? `<select name="weaponId">${weapons.map((w) => option(w.id, w.name, w.id === current?.id)).join("")}</select>`
      : `<span class="slh-arsenal__value">${esc(localize("Paired.NoWeapon"))}</span>`),
    controlRow(localize("Arsenal.Trophy"), `<select name="trophyId">${trophyOptions}</select>`),
    controlRow(localize("Arsenal.BloodyFuller"), `<select name="damageType" ${trophy ? "" : "disabled"}>${types.map((t) => option(t, dmgLabel(t), t === type)).join("")}</select>`),
    `<p class="slh-arsenal__help">${esc(localize("Paired.Help"))}</p>`,
  ].join("");
}

function oilLockedView(actor) {
  const oil = getOil(actor);
  const trophy = oilTrophy(actor);
  return [
    valueRow(localize("Arsenal.Trophy"), trophy?.name ?? localize("Arsenal.NoTrophy")),
    valueRow(localize("Oil.Persistent"), trophy && oil.damageType ? `1d4 ${dmgLabel(oil.damageType)}` : "—"),
  ].join("");
}

function oilEditView(actor) {
  const oil = getOil(actor);
  const trophy = oilTrophy(actor);
  const trophies = attachableTrophies(actor, OIL_TAG);
  const types = trophy ? getTrophyData(trophy).damageTypes : [];
  return [
    controlRow(localize("Arsenal.Trophy"), `<select name="trophyId">${option("", localize("Arsenal.NoTrophy"), !trophy)}${trophies.map((t) => option(t.id, t.name, t.id === trophy?.id)).join("")}</select>`),
    controlRow(localize("Oil.Persistent"), `<select name="damageType" ${trophy ? "" : "disabled"}>${types.map((t) => option(t, dmgLabel(t), t === oil.damageType)).join("")}</select>`),
    `<p class="slh-arsenal__help">${esc(localize("Oil.Help"))}</p>`,
  ].join("");
}

function flaskLockedView(actor) {
  const item = flaskItem(actor);
  const trophy = flaskTrophy(actor);
  const uses = item ? `${item.system.uses.value}/${item.system.uses.max}` : localize("Flask.Empty");
  return [
    valueRow(localize("Flask.Elixir"), fromUuidSync(getFlask(actor).elixirUuid)?.name ?? "—"),
    valueRow(localize("Flask.Uses"), uses),
    valueRow(localize("Arsenal.Trophy"), trophy?.name ?? localize("Arsenal.NoTrophy")),
    valueRow(localize("Flask.Bonus"), trophy ? localize("Flask.BonusValue") : "—"),
  ].join("");
}

function flaskEditView(actor) {
  const flask = getFlask(actor);
  const trophy = flaskTrophy(actor);
  const trophies = attachableTrophies(actor, FLASK_TAG);
  const elixirs = elixirChoices(actor);
  if (!elixirs) loadElixirs().then(() => actor.sheet?.render());
  const byLevel = Object.groupBy(elixirs ?? [], (e) => e.level);
  const elixirSelect = elixirs
    ? `<select name="elixirUuid">${Object.entries(byLevel)
        .sort(([a], [b]) => Number(b) - Number(a))
        .map(([level, list]) => `<optgroup label="${esc(localize("Flask.Level", { level }))}">${list
          .map((e) => option(e.uuid, e.rarity === "common" ? e.name : `${e.name} (${game.i18n.localize(CONFIG.PF2E.rarityTraits[e.rarity] ?? e.rarity)})`, e.uuid === flask.elixirUuid))
          .join("")}</optgroup>`)
        .join("")}</select>`
    : `<span class="slh-arsenal__value">${esc(localize("Flask.Loading"))}</span>`;
  return [
    controlRow(localize("Flask.Elixir"), elixirSelect),
    controlRow(localize("Arsenal.Trophy"), `<select name="trophyId">${option("", localize("Arsenal.NoTrophy"), !trophy)}${trophies.map((t) => option(t.id, t.name, t.id === trophy?.id)).join("")}</select>`),
    `<p class="slh-arsenal__help">${esc(localize("Flask.Help"))}</p>`,
  ].join("");
}

function insightLockedView(actor) {
  const { benefit } = getInsight(actor);
  return valueRow(localize("Insight.Benefit.Label"), benefit ? benefitLabel(benefit) : "—");
}

function insightEditView(actor) {
  const { benefit } = getInsight(actor);
  const choices = benefitChoices(actor);
  return [
    controlRow(localize("Insight.Benefit.Label"), `<select name="benefit">${choices.map((b) => option(b, benefitLabel(b), b === benefit)).join("")}</select>`),
    `<p class="slh-arsenal__help">${esc(localize("Insight.Help"))}</p>`,
  ].join("");
}

function lensesLockedView(actor) {
  const trophy = lensesTrophy(actor);
  return [
    valueRow(localize("Arsenal.Trophy"), trophy?.name ?? localize("Arsenal.NoTrophy")),
    valueRow(localize("Lenses.Traits"), trophy ? traitLabels(getTrophyData(trophy).traits ?? []) || "—" : "—"),
  ].join("");
}

function lensesEditView(actor) {
  const trophy = lensesTrophy(actor);
  const trophies = attachableTrophies(actor, LENSES_TAG);
  const traitsOf = (t) => traitLabels(getTrophyData(t).traits ?? []);
  return [
    controlRow(localize("Arsenal.Trophy"), `<select name="trophyId">${option("", localize("Arsenal.NoTrophy"), !trophy)}${trophies
      .map((t) => option(t.id, `${t.name}${traitsOf(t) ? ` (${traitsOf(t)})` : ""}`, t.id === trophy?.id))
      .join("")}</select>`),
    `<p class="slh-arsenal__help">${esc(localize("Lenses.Help"))}</p>`,
  ].join("");
}

function phialLockedView(actor) {
  const phial = getPhial(actor);
  const trophy = phialTrophy(actor);
  const extra = trophy && phial.damageType ? ` + 1d6 ${dmgLabel(phial.damageType)}` : "";
  return [
    valueRow(localize("Arsenal.Trophy"), trophy?.name ?? localize("Arsenal.NoTrophy")),
    valueRow(localize("Phial.Damage"), `${bleedDice(actor)}d6 ${dmgLabel("bleed")}${extra}`),
  ].join("");
}

function phialEditView(actor) {
  const phial = getPhial(actor);
  const trophy = phialTrophy(actor);
  const trophies = attachableTrophies(actor, PHIAL_TAG);
  const types = phialTypes(trophy);
  return [
    controlRow(localize("Arsenal.Trophy"), `<select name="trophyId">${option("", localize("Arsenal.NoTrophy"), !trophy)}${trophies.map((t) => option(t.id, t.name, t.id === trophy?.id)).join("")}</select>`),
    controlRow(localize("Phial.ExtraType"), `<select name="damageType" ${trophy ? "" : "disabled"}>${types.map((t) => option(t, dmgLabel(t), t === phial.damageType)).join("")}</select>`),
    `<p class="slh-arsenal__help">${esc(localize("Phial.Help"))}</p>`,
  ].join("");
}

function spikesLockedView(actor) {
  const spikes = getSpikes(actor);
  const trophy = spikesTrophy(actor);
  const extra = trophy && spikes.damageType ? ` + 1 ${dmgLabel(spikes.damageType)}` : "";
  return [
    valueRow(localize("Arsenal.Trophy"), trophy?.name ?? localize("Arsenal.NoTrophy")),
    valueRow(localize("Spikes.Damage"), `${spikeDamage(actor)} ${dmgLabel("piercing")}${extra}`),
  ].join("");
}

function spikesEditView(actor) {
  const spikes = getSpikes(actor);
  const trophy = spikesTrophy(actor);
  const trophies = attachableTrophies(actor, SPIKES_TAG);
  const types = trophy ? getTrophyData(trophy).damageTypes : [];
  return [
    controlRow(localize("Arsenal.Trophy"), `<select name="trophyId">${option("", localize("Arsenal.NoTrophy"), !trophy)}${trophies.map((t) => option(t.id, t.name, t.id === trophy?.id)).join("")}</select>`),
    controlRow(localize("Spikes.ExtraType"), `<select name="damageType" ${trophy ? "" : "disabled"}>${types.map((t) => option(t, dmgLabel(t), t === spikes.damageType)).join("")}</select>`),
    `<p class="slh-arsenal__help">${esc(localize("Spikes.Help"))}</p>`,
  ].join("");
}

/** Per-tool hooks for the simple tools (the blade has its own handling below). */
const SIMPLE_TOOLS = {
  "chymists-vials": {
    locked: (actor) => getVials(actor).locked,
    lockedView: vialsLockedView,
    editView: vialsEditView,
    reinforce: (actor, value) => reinforceVials(actor, { trophyId: value("trophyId") }),
  },
  "consecrated-panoply": {
    locked: (actor) => getPanoply(actor).locked,
    lockedView: panoplyLockedView,
    editView: panoplyEditView,
    reinforce: (actor, value) =>
      reinforcePanoply(actor, { trophyId: value("trophyId"), sanctification: value("sanctification"), material: value("material") }),
  },
  "warded-mail": {
    locked: (actor) => getWarded(actor).locked,
    lockedView: wardedLockedView,
    editView: wardedEditView,
    reinforce: (actor, value) =>
      reinforceWarded(actor, { armorId: value("armorId"), trophyId: value("trophyId"), damageType: value("damageType") }),
  },
  "paired-bloodseeker": {
    locked: (actor) => getPaired(actor).locked,
    lockedView: pairedLockedView,
    editView: pairedEditView,
    reinforce: (actor, value) => reinforcePaired(actor, { weaponId: value("weaponId"), trophyId: value("trophyId"), damageType: value("damageType") }),
  },
  "apply-spirit-oil": {
    locked: (actor) => getOil(actor).locked,
    lockedView: oilLockedView,
    editView: oilEditView,
    reinforce: (actor, value) => reinforceOil(actor, { trophyId: value("trophyId"), damageType: value("damageType") }),
  },
  "catalyzing-flask": {
    locked: (actor) => getFlask(actor).locked,
    lockedView: flaskLockedView,
    editView: flaskEditView,
    reinforce: (actor, value) => reinforceFlask(actor, { elixirUuid: value("elixirUuid"), trophyId: value("trophyId") }),
  },
  "share-insight": {
    locked: (actor) => getInsight(actor).locked,
    lockedView: insightLockedView,
    editView: insightEditView,
    reinforce: (actor, value) => reinforceInsight(actor, { benefit: value("benefit") }),
  },
  "spectral-lenses": {
    locked: (actor) => getLenses(actor).locked,
    lockedView: lensesLockedView,
    editView: lensesEditView,
    reinforce: (actor, value) => reinforceLenses(actor, { trophyId: value("trophyId") }),
  },
  "arm-bloodburst-phial": {
    locked: (actor) => getPhial(actor).locked,
    lockedView: phialLockedView,
    editView: phialEditView,
    reinforce: (actor, value) => reinforcePhial(actor, { trophyId: value("trophyId"), damageType: value("damageType") }),
  },
  "spiked-surcoat": {
    locked: (actor) => getSpikes(actor).locked,
    lockedView: spikesLockedView,
    editView: spikesEditView,
    reinforce: (actor, value) => reinforceSpikes(actor, { trophyId: value("trophyId"), damageType: value("damageType") }),
  },
};

function toolBlock(actor, tool, editable) {
  const block = document.createElement("div");
  block.className = "slh-arsenal__tool";
  block.dataset.tool = tool.slug;
  const isBlade = tool.slug === "bloodseeking-blade";
  const simple = SIMPLE_TOOLS[tool.slug];
  const locked = isBlade ? getArsenal(actor).locked : !!simple?.locked(actor);
  const state = locked ? localize("Arsenal.Locked") : localize("Arsenal.Unlocked.Label");

  let body;
  if (!tool.supported) body = `<p class="slh-arsenal__help">${esc(localize("Arsenal.Unsupported", { tool: tool.label ?? tool.feat.name }))}</p>`;
  else if (locked || !editable) body = isBlade ? lockedView(actor, getArsenal(actor)) : simple.lockedView(actor);
  else body = isBlade ? editView(actor, getArsenal(actor)) : simple.editView(actor);

  const buttons = [];
  if (tool.supported && editable && !locked) buttons.push(`<button type="button" data-slh="reinforce"><i class="fa-solid fa-hammer"></i> ${esc(localize("Arsenal.Reinforce"))}</button>`);
  if (tool.supported && locked && game.user.isGM) buttons.push(`<button type="button" data-slh="unlock"><i class="fa-solid fa-lock-open"></i> ${esc(localize("Arsenal.Unlock"))}</button>`);

  block.innerHTML = `
    <h4><span>${esc(tool.label ?? tool.feat.name)}</span>${tool.supported ? `<span class="slh-arsenal__state">${esc(state)}</span>` : ""}</h4>
    <div class="slh-arsenal__body">${body}</div>
    ${buttons.length ? `<footer>${buttons.join("")}</footer>` : ""}`;

  const value = (n) => block.querySelector(`[name=${n}]`)?.value || null;
  block.querySelector("[data-slh=unlock]")?.addEventListener("click", () => unlock(actor, "GM"));

  block.querySelector("[name=spikeForm]")?.addEventListener("change", (ev) => setSpikeForm(actor, ev.currentTarget.value));

  if (!isBlade) {
    // Tools with a trophy damage-type choice refresh it when the trophy changes.
    const typeSelect = block.querySelector("[name=damageType]");
    if (typeSelect)
      block.querySelector("[name=trophyId]")?.addEventListener("change", (ev) => {
        const id = ev.currentTarget.value;
        const trophy = id === SHARED ? pairedTrophy(actor, SHARED) : actor.items.get(id);
        const types = tool.slug === PHIAL_TAG ? phialTypes(trophy) : trophy ? getTrophyData(trophy).damageTypes : [];
        typeSelect.innerHTML = types.map((t) => option(t, dmgLabel(t), false)).join("");
        typeSelect.disabled = !trophy;
      });
    block.querySelector("[data-slh=reinforce]")?.addEventListener("click", async (ev) => {
      ev.currentTarget.disabled = true;
      try {
        await simple.reinforce(actor, value);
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
  const addButton = canAddStartingTrophy(actor) && sheet.isEditable
    ? `<button type="button" class="slh-arsenal__add" data-slh="starting-trophy" data-tooltip="${esc(localize("Starting.Title"))}"><i class="fa-solid fa-skull"></i> ${esc(localize("Starting.AddButton"))}</button>`
    : "";
  panel.innerHTML = `<header><h3>${esc(localize("Arsenal.Title"))}</h3>${addButton}</header>`;
  panel.querySelector("[data-slh=starting-trophy]")?.addEventListener("click", () => addStartingTrophy(actor));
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
