import { localize } from "./constants.js";
import { spendFuller } from "./bloodseeking.js";

/**
 * Shifting Combination (feat 6): Strike, Interact to change the weapon's configuration or grip,
 * then Strike the same target again. Both Strikes use the current multiple attack penalty; the
 * second takes -2 unless one of the two configurations is agile; if both hit, the damage is
 * combined into one roll so resistances and weaknesses apply once.
 *
 * Modelled on the PF2e Macros module's Flowing Spirit Strike macro: damage messages are caught
 * before they are created and merged into a single damage roll.
 */

const FEAT_SLUG = "shifting-combination";
const PENALTY_OPTION = "shifting-combination-penalty";
const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));
const hasTrait = (weapon, prefix) => weapon.system.traits.value.some((t) => t === prefix || t.startsWith(`${prefix}-`));

/** Held weapons that can change configuration. */
const eligibleWeapons = (actor) =>
  actor.itemTypes.weapon.filter(
    (w) => w.isHeld && (hasTrait(w, "combination") || hasTrait(w, "modular") || hasTrait(w, "two-hand")),
  );

/** The strike (or alternate usage) for a weapon in the given mode ("melee", "ranged" or null for the main one). */
function findStrike(actor, weaponId, mode) {
  const strike = (actor.system.actions ?? []).find((s) => s.item?.id === weaponId && s.type === "strike");
  if (!strike || !mode) return strike;
  const usages = [strike, ...(strike.altUsages ?? [])];
  return usages.find((u) => (mode === "melee" ? u.item.isMelee : u.item.isRanged)) ?? strike;
}

const damageLabel = (type) => game.i18n.localize(CONFIG.PF2E.damageTypes[type] ?? type);

/** The configuration changes the Interact can make, given the first Strike's mode. */
function changesFor(actor, weapon, mode) {
  const changes = [];
  if (hasTrait(weapon, "combination")) {
    const to = mode === "melee" ? "ranged" : "melee";
    changes.push({ key: "combination", label: localize(to === "melee" ? "Combo.ToMelee" : "Combo.ToRanged"), mode: to });
  }
  const modular = weapon.system.traits.toggles?.modular;
  if (hasTrait(weapon, "modular") && modular?.options?.length) {
    modular.options.forEach((option, index) => {
      if (index === modular.selected) return;
      changes.push({
        key: `modular-${index}`,
        label: localize("Combo.ToModular", { type: damageLabel(option.damageType) }),
        modular: index,
      });
    });
  }
  if (hasTrait(weapon, "two-hand")) {
    const twoHands = weapon.system.equipped.handsHeld >= 2;
    changes.push({
      key: "two-hand",
      label: localize(twoHands ? "Combo.ToOneHand" : "Combo.ToTwoHands"),
      hands: twoHands ? 1 : 2,
      blocked: !twoHands && actor.handsFree < 1,
    });
  }
  return changes;
}

function weaponFields(actor, weapon) {
  const combination = hasTrait(weapon, "combination");
  const defaultMode = combination ? (findStrike(actor, weapon.id)?.item.isMelee ? "melee" : "ranged") : null;
  const modeField = combination
    ? `<div class="form-group"><label>${localize("Combo.FirstMode")}</label><select name="mode">
        <option value="ranged" ${defaultMode === "ranged" ? "selected" : ""}>${localize("Combo.Ranged")}</option>
        <option value="melee" ${defaultMode === "melee" ? "selected" : ""}>${localize("Combo.Melee")}</option>
      </select></div>`
    : "";
  const changes = changesFor(actor, weapon, defaultMode);
  const changeOptions = changes
    .map((c) => `<option value="${c.key}" ${c.blocked ? "disabled" : ""}>${esc(c.label)}${c.blocked ? ` (${localize("Combo.NoHand")})` : ""}</option>`)
    .join("");
  return `${modeField}<div class="form-group"><label>${localize("Combo.Change")}</label><select name="change">${changeOptions}</select></div>`;
}

async function askOptions(actor, weapons) {
  const weaponSelect =
    weapons.length > 1
      ? `<div class="form-group"><label>${localize("Combo.Weapon")}</label><select name="weapon">${weapons
          .map((w) => `<option value="${w.id}">${esc(w.name)}</option>`)
          .join("")}</select></div>`
      : `<input type="hidden" name="weapon" value="${weapons[0].id}">`;
  const mapSelect = `<div class="form-group"><label>${localize("Combo.Map")}</label><select name="map">
      <option value="0">${localize("Combo.Map0")}</option>
      <option value="1">${localize("Combo.Map1")}</option>
      <option value="2">${localize("Combo.Map2")}</option>
    </select></div>`;
  const content = `<p>${localize("Combo.Help")}</p>${weaponSelect}<div class="slh-combo-fields">${weaponFields(actor, weapons[0])}</div>${mapSelect}`;

  return foundry.applications.api.DialogV2.wait({
    window: { title: localize("Combo.Title"), icon: "fa-solid fa-shuffle" },
    position: { width: 420 },
    content,
    rejectClose: false,
    render: (_event, dialog) => {
      const form = dialog.element.querySelector("form") ?? dialog.element;
      const fields = form.querySelector(".slh-combo-fields");
      const refreshChanges = () => {
        const weapon = actor.items.get(form.querySelector("[name=weapon]").value);
        const mode = form.querySelector("[name=mode]")?.value ?? null;
        const select = form.querySelector("[name=change]");
        select.innerHTML = changesFor(actor, weapon, mode)
          .map((c) => `<option value="${c.key}" ${c.blocked ? "disabled" : ""}>${esc(c.label)}${c.blocked ? ` (${localize("Combo.NoHand")})` : ""}</option>`)
          .join("");
      };
      form.querySelector("select[name=weapon]")?.addEventListener("change", (ev) => {
        fields.innerHTML = weaponFields(actor, actor.items.get(ev.target.value));
        fields.querySelector("[name=mode]")?.addEventListener("change", refreshChanges);
      });
      fields.querySelector("[name=mode]")?.addEventListener("change", refreshChanges);
    },
    buttons: [
      {
        action: "strike",
        label: localize("Combo.Strike"),
        icon: "fa-solid fa-swords",
        default: true,
        callback: (_event, button) => {
          const form = button.form;
          return {
            weaponId: form.elements.weapon.value,
            mode: form.elements.mode?.value ?? null,
            change: form.elements.change?.value ?? null,
            map: Number(form.elements.map.value),
          };
        },
      },
      { action: "cancel", label: localize("Combo.Cancel"), icon: "fa-solid fa-xmark" },
    ],
  });
}

/** Wait briefly for a condition: damage messages can arrive a tick after the roll resolves. */
async function until(test, ms = 4000) {
  const end = Date.now() + ms;
  while (!test() && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
  return test();
}

/** Degree of success of a Strike roll; a failed flat check (concealed, etc.) counts as a miss. */
const degreeOf = (roll, attackMessage) =>
  attackMessage?.flags?.pf2e?.flatCheck?.result === "fail" ? 0 : (roll?.options?.degreeOfSuccess ?? roll?.degreeOfSuccess ?? 0);

/** Merge two damage rolls: instances of the same type and category add together. */
function combineRolls(rolls) {
  const DamageRoll = CONFIG.Dice.rolls.find((r) => r.name === "DamageRoll");
  const DamageInstance = CONFIG.Dice.rolls.find((r) => r.name === "DamageInstance");
  const { ArithmeticExpression, InstancePool } = CONFIG.Dice.termTypes;

  const groups = Object.values(Object.groupBy(rolls.flatMap((r) => r.instances), (i) => i.options.flavor));
  const instances = groups.flatMap((group) => {
    // Persistent damage of the same type doesn't stack: keep one.
    if (group[0]?.options?.flavor?.includes("persistent")) return [group[0]];
    if (group.length === 1) return [DamageInstance.fromData(group[0].toJSON())];
    const options = foundry.utils.deepClone(group[0].head.toJSON().options ?? group[0].options);
    if (group.some((g) => g.options.crit)) options.crit = group.find((g) => g.options.crit).options.crit;
    options.flavor = [...new Set(group.flatMap((g) => g.options.flavor.split(",")))].join(",");
    return [
      DamageInstance.fromTerms(
        [ArithmeticExpression.fromData({ operator: "+", operands: group.map((g) => g.toJSON().terms[0]), evaluated: true })],
        options,
      ),
    ];
  });
  const base = rolls.find((r) => r.options.degreeOfSuccess === 3) ?? rolls[0];
  const options = foundry.utils.deepClone(base.options);
  return DamageRoll.fromTerms([InstancePool.fromRolls(instances)], options);
}

/** Apply a configuration change (the Interact) to the weapon. */
async function applyChange(actor, weapon, change) {
  if (change.hands) await actor.changeCarryType(weapon, { carryType: "held", handsHeld: change.hands });
  if (change.modular !== undefined) await weapon.system.traits.toggles.update({ trait: "modular", selected: change.modular });
}

const configLabel = (strike) => {
  const item = strike.item;
  const parts = [item.isMelee ? localize("Shifting.Melee") : localize("Shifting.Ranged")];
  if (hasTrait(item, "two-hand")) parts.push(localize(item.system.equipped.handsHeld >= 2 ? "Shifting.TwoHands" : "Shifting.OneHand"));
  const modular = item.system.traits.toggles?.modular;
  if (hasTrait(item, "modular") && modular?.options?.length) parts.push(damageLabel(modular.options[modular.selected]?.damageType));
  return parts.join(", ");
};

export async function shiftingCombination(actor) {
  actor ??= canvas.tokens?.controlled[0]?.actor ?? game.user.character;
  if (!actor) return ui.notifications.warn(localize("Combo.NoActor"));
  const feat = actor.itemTypes.feat.find((f) => f.slug === FEAT_SLUG);
  if (!feat) return ui.notifications.warn(localize("Combo.NoFeat", { actor: actor.name }));
  const weapons = eligibleWeapons(actor);
  if (!weapons.length) return ui.notifications.warn(localize("Combo.NoWeapon", { actor: actor.name }));
  if (game.user.targets.size !== 1) return ui.notifications.warn(localize("Combo.OneTarget"));

  const choice = await askOptions(actor, weapons);
  if (!choice || choice === "cancel") return;
  const weapon = actor.items.get(choice.weaponId);
  const change = changesFor(actor, weapon, choice.mode).find((c) => c.key === choice.change);
  if (!weapon || !change) return;
  if (change.blocked) return ui.notifications.warn(localize("Combo.NoHandWarn", { actor: actor.name }));

  const damages = [];
  const attacks = [];
  const catchDamage = (message) => {
    if (message.author?.id !== game.user.id || message.flags.pf2e?.context?.type !== "damage-roll") return;
    damages.push(message);
    return false;
  };
  const catchAttack = (message) => {
    if (message.author?.id === game.user.id && message.flags.pf2e?.context?.type === "attack-roll") attacks.push(message);
  };
  const damageHook = Hooks.on("preCreateChatMessage", catchDamage);
  const attackHook = Hooks.on("preCreateChatMessage", catchAttack);
  let penaltyOn = false;

  try {
    // First Strike, in the current configuration.
    const first = findStrike(actor, weapon.id, choice.mode);
    const firstLabel = configLabel(first);
    const firstAgile = first.item.system.traits.value.includes("agile");
    const firstRoll = await first.variants[choice.map]?.roll({});
    if (!firstRoll) return;
    const firstDegree = degreeOf(firstRoll, attacks[0]);
    if (firstDegree >= 2) {
      await (firstDegree === 3 ? first.critical({ options: [] }) : first.damage({ options: [] }));
      await until(() => damages.length >= 1);
      // Bloody Fuller's extra dice apply once per turn: spend them before the second damage roll.
      if (damages[0]) await spendFuller(damages[0]);
    }

    // Interact: change the configuration or grip.
    await applyChange(actor, weapon, change);
    const second = findStrike(actor, weapon.id, change.mode ?? choice.mode);
    const secondLabel = configLabel(second);
    const secondAgile = second.item.system.traits.value.includes("agile");

    // Second Strike: -2 unless either configuration is agile (the feat's own toggle).
    if (!firstAgile && !secondAgile && !actor.rollOptions.all?.[PENALTY_OPTION]) {
      await actor.toggleRollOption("all", PENALTY_OPTION, feat.id, true);
      penaltyOn = true;
    }
    const secondStrike = findStrike(actor, weapon.id, change.mode ?? choice.mode);
    const secondRoll = await secondStrike.variants[choice.map]?.roll({});
    if (penaltyOn) {
      await actor.toggleRollOption("all", PENALTY_OPTION, feat.id, false);
      penaltyOn = false;
    }
    const secondDegree = secondRoll ? degreeOf(secondRoll, attacks[1]) : 0;
    const before = damages.length;
    if (secondDegree >= 2) {
      const strike = findStrike(actor, weapon.id, change.mode ?? choice.mode);
      await (secondDegree === 3 ? strike.critical({ options: [] }) : strike.damage({ options: [] }));
      await until(() => damages.length > before);
    }

    Hooks.off("preCreateChatMessage", damageHook);
    Hooks.off("preCreateChatMessage", attackHook);

    const header = `<strong>${localize("Combo.Title")}</strong><br>${esc(firstLabel)} → ${esc(secondLabel)}`;
    if (!damages.length) {
      await ChatMessage.create({
        content: `<p>${header}</p><p>${localize("Combo.BothMissed")}</p>`,
        speaker: ChatMessage.getSpeaker({ actor }),
      });
      return;
    }
    if (damages.length === 1) {
      await ChatMessage.create(damages[0].toObject());
      return;
    }

    // Both hit: one damage roll so resistances and weaknesses apply once.
    const [a, b] = damages;
    const roll = combineRolls([a.rolls[0], b.rolls[0]]);
    const ctxA = a.flags.pf2e.context;
    const ctxB = b.flags.pf2e.context;
    const flags = foundry.utils.deepClone(a.flags);
    flags.pf2e.context.options = [...new Set([...(ctxA.options ?? []), ...(ctxB.options ?? [])])];
    flags.pf2e.context.domains = [...new Set([...(ctxA.domains ?? []), ...(ctxB.domains ?? [])])];
    flags.pf2e.modifiers = [...(a.flags.pf2e.modifiers ?? []), ...(b.flags.pf2e.modifiers ?? [])];
    if (b.rolls[0].options.degreeOfSuccess === 3 && a.rolls[0].options.degreeOfSuccess !== 3) {
      flags.pf2e.context.outcome = b.flags.pf2e.context.outcome;
    }
    const flavor =
      `<strong>${localize("Combo.Total")}</strong>` +
      `<p>${esc(firstLabel)} → ${esc(secondLabel)}</p>` +
      `<hr>${a.flavor}<hr>${b.flavor}`;
    await ChatMessage.create({
      flags,
      rolls: [roll],
      flavor,
      speaker: a.speaker,
      style: CONST.CHAT_MESSAGE_STYLES.OTHER,
    });
  } catch (err) {
    console.error(err);
    ui.notifications.error(localize("Combo.Error"));
  } finally {
    Hooks.off("preCreateChatMessage", damageHook);
    Hooks.off("preCreateChatMessage", attackHook);
    if (penaltyOn) await actor.toggleRollOption("all", PENALTY_OPTION, feat.id, false);
  }
}
