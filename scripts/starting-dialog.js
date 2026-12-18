import { MAX_UNUSED_TROPHIES, MODULE_ID, TRADITIONS, localize, trophyDamageTypes } from "./constants.js";
import { deriveTrophyDefaults } from "./trophy-data.js";
import { createTrophy, getUnusedTrophies } from "./trophies.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const GROUPS = ["traits", "damageTypes", "traditions"];

/**
 * GM dialog for a trophy the Slayer starts with. Unlike Claim Trophy, a starting trophy has exactly
 * one trait, one damage type and one tradition, and no senses. The creature's own values are shown
 * as suggestions (dashed); a group with a single suggestion starts with it picked.
 */
export class StartingTrophyDialog extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor({ slayer, creature }, options = {}) {
    super(options);
    this.slayer = slayer;
    this.creature = creature;
    const defaults = deriveTrophyDefaults(creature);
    this.suggested = {
      traits: new Set(defaults.traits),
      damageTypes: new Set(defaults.damageTypes),
      traditions: new Set(defaults.traditions),
    };
    this.extraTraits = [];
    this.picked = Object.fromEntries(
      GROUPS.map((g) => [g, this.suggested[g].size === 1 ? [...this.suggested[g]][0] : null]),
    );
    this.trophyName = localize("Trophy.Name", { name: creature.name });
    this.discardId = "";
  }

  static DEFAULT_OPTIONS = {
    id: "slh-starting-dialog-{id}",
    classes: ["slh-dialog", "slh-claim-trophy", "slh-starting-trophy"],
    tag: "div",
    window: { title: "PF2E_SLH.Starting.Title", icon: "fa-solid fa-skull", resizable: false },
    position: { width: 560, height: "auto" },
    actions: {
      pick: StartingTrophyDialog.#onPick,
      add: StartingTrophyDialog.#onAdd,
      cancel: StartingTrophyDialog.#onCancel,
    },
  };

  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/starting-trophy.hbs` },
  };

  get canAdd() {
    return GROUPS.every((g) => !!this.picked[g]) && this.trophyName.trim().length > 0;
  }

  async _prepareContext() {
    const chips = (group, values, dict) =>
      values
        .map((value) => ({
          value,
          label: game.i18n.localize(dict?.[value] ?? value),
          selected: this.picked[group] === value,
          suggested: this.suggested[group].has(value),
        }))
        .sort((a, b) => Number(b.suggested) - Number(a.suggested));

    const traitValues = [...new Set([...this.suggested.traits, ...this.extraTraits])];
    const addable = Object.entries(CONFIG.PF2E.creatureTraits)
      .filter(([k]) => !traitValues.includes(k))
      .map(([value, label]) => ({ value, label: game.i18n.localize(label) }))
      .sort((a, b) => a.label.localeCompare(b.label));

    const unused = getUnusedTrophies(this.slayer);
    return {
      foe: { name: this.creature.name, img: this.creature.img },
      trophyName: this.trophyName,
      groups: [
        { key: "traits", label: localize("Claim.Traits"), picked: !!this.picked.traits, chips: chips("traits", traitValues, CONFIG.PF2E.creatureTraits), addable },
        { key: "damageTypes", label: localize("Claim.DamageTypes"), picked: !!this.picked.damageTypes, chips: chips("damageTypes", trophyDamageTypes(), CONFIG.PF2E.damageTypes) },
        { key: "traditions", label: localize("Claim.Traditions"), picked: !!this.picked.traditions, chips: chips("traditions", TRADITIONS, CONFIG.PF2E.magicTraditions) },
      ],
      caseFull: unused.length >= MAX_UNUSED_TROPHIES,
      unusedCount: unused.length,
      max: MAX_UNUSED_TROPHIES,
      discardOptions: unused.map((t) => ({ id: t.id, name: t.name, selected: t.id === this.discardId })),
      canAdd: this.canAdd,
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const html = this.element;
    html.querySelector("[name=trophyName]")?.addEventListener("input", (ev) => {
      this.trophyName = ev.currentTarget.value;
      html.querySelector("[data-action=add]").disabled = !this.canAdd;
    });
    html.querySelector("[name=addTrait]")?.addEventListener("change", (ev) => {
      const value = ev.currentTarget.value;
      if (!value) return;
      this.extraTraits.push(value);
      this.picked.traits = value;
      this.render();
    });
    html.querySelector("[name=discard]")?.addEventListener("change", (ev) => {
      this.discardId = ev.currentTarget.value;
    });
  }

  /** One pick per group: clicking a chip selects it (and drops the previous pick); clicking it again clears it. */
  static #onPick(_event, target) {
    const { group, value } = target.dataset;
    this.picked[group] = this.picked[group] === value ? null : value;
    this.render();
  }

  static async #onAdd(_event, target) {
    if (!this.canAdd) return ui.notifications.warn(localize("Starting.NeedAll"));
    target.disabled = true;
    const choices = { ...Object.fromEntries(GROUPS.map((g) => [g, [this.picked[g]]])), senses: [] };
    const willBeUnused = getUnusedTrophies(this.slayer).length + 1 - (this.discardId ? 1 : 0);
    const trophy = await createTrophy({
      slayer: this.slayer,
      source: { actor: this.creature, name: this.creature.name },
      choices,
      discardId: this.discardId || null,
    });
    if (trophy.name !== this.trophyName.trim()) await trophy.update({ name: this.trophyName.trim() });

    ui.notifications.info(localize("Starting.Success", { name: trophy.name, actor: this.slayer.name }));
    if (willBeUnused > MAX_UNUSED_TROPHIES)
      ui.notifications.warn(localize("Claim.CaseOverfull", { count: willBeUnused, max: MAX_UNUSED_TROPHIES }));

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this.slayer }),
      content: `<p>${localize("Starting.Chat", { slayer: this.slayer.name, trophy: trophy.name, foe: this.creature.name })}</p>`,
      flags: { [MODULE_ID]: { claimedTrophy: trophy.id } },
    });
    this.close();
  }

  static #onCancel() {
    this.close();
  }
}
