import { MAX_UNUSED_TROPHIES, MODULE_ID, TRADITIONS, localize, trophyDamageTypes } from "./constants.js";
import { deriveTrophyDefaults } from "./trophy-data.js";
import { createTrophy, getUnusedTrophies } from "./trophies.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const GROUPS = ["traits", "damageTypes", "traditions"];

export class ClaimTrophyDialog extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor({ slayer, foeToken }, options = {}) {
    super(options);
    this.slayer = slayer;
    this.foeToken = foeToken;
    const defaults = deriveTrophyDefaults(foeToken.actor);
    this.creatureTraits = defaults.traits;
    this.extraTraits = [];
    this.selected = {
      traits: new Set(defaults.traits),
      damageTypes: new Set(defaults.damageTypes),
      traditions: new Set(defaults.traditions),
    };
    this.defaultDamageTypes = new Set(defaults.damageTypes);
    // Rules as written, only vision senses count; the homebrew setting allows any special sense.
    const allSenses = game.settings.get(MODULE_ID, "trophyAllSenses");
    this.senseOptions = defaults.senses.filter((s) => allSenses || s.vision);
    this.selected.senses = new Set(this.senseOptions.map((s) => s.key));
    this.trophyName = localize("Trophy.Name", { name: foeToken.name });
    this.discardId = "";
  }

  static DEFAULT_OPTIONS = {
    id: "slh-claim-trophy-{id}",
    classes: ["slh-dialog", "slh-claim-trophy"],
    tag: "div",
    window: { title: "PF2E_SLH.Claim.Title", icon: "fa-solid fa-skull", resizable: false },
    position: { width: 560, height: "auto" },
    actions: {
      toggle: ClaimTrophyDialog.#onToggle,
      claim: ClaimTrophyDialog.#onClaim,
      cancel: ClaimTrophyDialog.#onCancel,
    },
  };

  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/claim-dialog.hbs` },
  };

  get canClaim() {
    return GROUPS.every((g) => this.selected[g].size > 0) && this.trophyName.trim().length > 0;
  }

  async _prepareContext() {
    const chip = (group, value, labelDict, extra = {}) => ({
      group,
      value,
      label: game.i18n.localize(labelDict?.[value] ?? value),
      selected: this.selected[group].has(value),
      ...extra,
    });

    const traitValues = [...this.creatureTraits, ...this.extraTraits];
    const addableTraits = Object.entries(CONFIG.PF2E.creatureTraits)
      .filter(([k]) => !traitValues.includes(k))
      .map(([value, label]) => ({ value, label: game.i18n.localize(label) }))
      .sort((a, b) => a.label.localeCompare(b.label));

    const damageTypes = trophyDamageTypes()
      .map((t) => chip("damageTypes", t, CONFIG.PF2E.damageTypes, { suggested: this.defaultDamageTypes.has(t) }))
      .sort((a, b) => Number(b.suggested) - Number(a.suggested));

    const unused = getUnusedTrophies(this.slayer);
    const caseFull = unused.length >= MAX_UNUSED_TROPHIES;

    return {
      foe: { name: this.foeToken.name, img: this.foeToken.texture?.src ?? this.foeToken.actor.img },
      trophyName: this.trophyName,
      traits: traitValues.map((t) => chip("traits", t, CONFIG.PF2E.creatureTraits)),
      addableTraits,
      damageTypes,
      traditions: TRADITIONS.map((t) => chip("traditions", t, CONFIG.PF2E.magicTraditions)),
      senses: this.senseOptions.map((sense) => ({
        group: "senses",
        value: sense.key,
        label: sense.range ? `${sense.label} ${sense.range} ft` : sense.label,
        selected: this.selected.senses.has(sense.key),
      })),
      allSenses: game.settings.get(MODULE_ID, "trophyAllSenses"),
      caseFull,
      unusedCount: unused.length,
      max: MAX_UNUSED_TROPHIES,
      discardOptions: unused.map((t) => ({ id: t.id, name: t.name, selected: t.id === this.discardId })),
      canClaim: this.canClaim,
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const html = this.element;
    html.querySelector("[name=trophyName]")?.addEventListener("input", (ev) => {
      this.trophyName = ev.currentTarget.value;
      html.querySelector("[data-action=claim]").disabled = !this.canClaim;
    });
    html.querySelector("[name=addTrait]")?.addEventListener("change", (ev) => {
      const value = ev.currentTarget.value;
      if (!value) return;
      this.extraTraits.push(value);
      this.selected.traits.add(value);
      this.render();
    });
    html.querySelector("[name=addSense]")?.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter") return;
      ev.preventDefault();
      const text = ev.currentTarget.value.trim();
      if (!text) return;
      const key = `custom:${text.toLowerCase()}`;
      if (!this.senseOptions.some((s) => s.key === key))
        this.senseOptions.push({ key, label: text, acuity: null, range: null, custom: true, vision: true });
      this.selected.senses.add(key);
      this.render();
    });
    html.querySelector("[name=discard]")?.addEventListener("change", (ev) => {
      this.discardId = ev.currentTarget.value;
    });
  }

  static #onToggle(_event, target) {
    const { group, value } = target.dataset;
    const set = this.selected[group];
    if (set.has(value)) set.delete(value);
    else set.add(value);
    this.render();
  }

  static async #onClaim(_event, target) {
    if (!this.canClaim) return;
    target.disabled = true;
    const choices = Object.fromEntries(GROUPS.map((g) => [g, [...this.selected[g]]]));
    choices.senses = this.senseOptions.filter((s) => this.selected.senses.has(s.key));
    const willBeUnused = getUnusedTrophies(this.slayer).length + 1 - (this.discardId ? 1 : 0);
    const trophy = await createTrophy({
      slayer: this.slayer,
      foeToken: this.foeToken,
      choices,
      discardId: this.discardId || null,
    });
    if (trophy.name !== this.trophyName.trim()) await trophy.update({ name: this.trophyName.trim() });

    ui.notifications.info(localize("Claim.Success", { name: trophy.name }));
    if (willBeUnused > MAX_UNUSED_TROPHIES)
      ui.notifications.warn(localize("Claim.CaseOverfull", { count: willBeUnused, max: MAX_UNUSED_TROPHIES }));

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this.slayer }),
      content: `<p>${localize("Claim.Chat", { slayer: this.slayer.name, trophy: trophy.name, foe: this.foeToken.name })}</p>`,
      flags: { [MODULE_ID]: { claimedTrophy: trophy.id } },
    });
    Hooks.callAll(`${MODULE_ID}.trophyClaimed`, { slayer: this.slayer, trophy, foeToken: this.foeToken });
    this.close();
  }

  static #onCancel() {
    this.close();
  }
}
