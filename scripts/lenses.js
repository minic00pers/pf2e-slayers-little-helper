import { MODULE_ID, localize } from "./constants.js";
import { getTrophyData } from "./trophies.js";

/**
 * Spectral Lenses (feat 12): a secondary tool. The playtest feat already has the "applied" toggle
 * (roll option spectral-lenses) with see the unseen, and a +1 to Seek from its inline link that
 * ignores the trophy. The reinforced benefit is keyed to the trophy's traits, so here a managed
 * effect carries it: +1 status to Perception to Seek or Search against a targeted creature with
 * any of the trophy's traits, and a strike/spell attack note that the concealed and hidden flat
 * check DCs drop by 2 (to 3 and 9) against those creatures. Both need the lenses applied.
 */
export const LENSES_TAG = "spectral-lenses";
const APPLIED = "spectral-lenses";
const EFFECT_FLAG = "spectralLenses";
/** Roll option added to Perception checks when a targeted creature has one of the trophy's traits. */
const TARGET_OPTION = "spectral-lenses:target";

const DEFAULT_LENSES = { trophyId: null, locked: false };

export function getLenses(actor) {
  return { ...DEFAULT_LENSES, ...(actor.getFlag(MODULE_ID, "lenses") ?? {}) };
}

export function lensesTrophy(actor) {
  const id = getLenses(actor).trophyId;
  const trophy = id ? actor.items.get(id) : null;
  return trophy && getTrophyData(trophy)?.attachedTo === LENSES_TAG ? trophy : null;
}

export const traitLabels = (traits) => traits.map((t) => game.i18n.localize(CONFIG.PF2E.creatureTraits[t] ?? t)).join(", ");

function effectData(actor, trophy) {
  const traits = getTrophyData(trophy).traits ?? [];
  const vsTraits = { or: traits.map((t) => `target:trait:${t}`) };
  const vsTraitsOrTargeted = { or: [...vsTraits.or, TARGET_OPTION] };
  const seeking = { or: ["action:seek", "action:search", "spectral-lenses-seek"] };
  const list = traitLabels(traits) || "—";
  const feat = actor.itemTypes.feat.find((f) => f.slug === LENSES_TAG);
  return {
    type: "effect",
    name: localize("Lenses.EffectName", { trophy: trophy.name }),
    img: feat?.img ?? "icons/tools/scribal/lens-blue.webp",
    system: {
      rules: traits.length
        ? [
            { key: "FlatModifier", selector: ["perception"], type: "status", value: 1, predicate: [APPLIED, seeking, vsTraitsOrTargeted], label: localize("Lenses.ToolName") },
            { key: "Note", selector: ["perception"], predicate: [APPLIED, seeking], title: localize("Lenses.ToolName"), text: localize("Lenses.SeekNote", { traits: list }) },
            { key: "Note", selector: ["strike-attack-roll", "spell-attack-roll"], predicate: [APPLIED, vsTraits], title: localize("Lenses.ToolName"), text: localize("Lenses.FlatNote") },
          ]
        : [],
      duration: { value: -1, unit: "unlimited", expiry: null, sustained: false },
      description: { value: `<p>${localize("Lenses.EffectDescription", { traits: list })}</p>` },
      tokenIcon: { show: false },
    },
    flags: { [MODULE_ID]: { [EFFECT_FLAG]: trophy.id } },
  };
}

/** One managed effect while the lenses are reinforced with a trophy; none otherwise. */
export async function syncLensesEffect(actor) {
  if (!actor?.isOwner) return;
  const existing = actor.itemTypes.effect.filter((e) => e.getFlag(MODULE_ID, EFFECT_FLAG));
  const trophy = actor.itemTypes.feat.some((f) => f.slug === LENSES_TAG) ? lensesTrophy(actor) : null;
  if (existing.length) await actor.deleteEmbeddedDocuments("Item", existing.map((e) => e.id));
  if (trophy) await actor.createEmbeddedDocuments("Item", [effectData(actor, trophy)]);
}

export async function reinforceLenses(actor, { trophyId }) {
  const trophy = trophyId ? actor.items.get(trophyId) : null;
  const lenses = getLenses(actor);
  const updates = [];
  if (lenses.trophyId && lenses.trophyId !== trophyId && actor.items.has(lenses.trophyId))
    updates.push({ _id: lenses.trophyId, [`flags.${MODULE_ID}.trophy.attachedTo`]: null });
  if (trophy) updates.push({ _id: trophy.id, [`flags.${MODULE_ID}.trophy.attachedTo`]: LENSES_TAG });
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
  await actor.setFlag(MODULE_ID, "lenses", { trophyId: trophy?.id ?? null, locked: true });
  await syncLensesEffect(actor);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${localize(trophy ? "Lenses.Chat.Reinforced" : "Lenses.Chat.Plain", {
      actor: actor.name,
      trophy: trophy?.name ?? "",
      traits: trophy ? traitLabels(getTrophyData(trophy).traits ?? []) : "",
    })}</p>`,
  });
}

/** Trait list of the lenses' trophy, if the actor has the managed effect. */
function lensesTraits(actor) {
  const effect = actor?.itemTypes?.effect?.find((e) => e.getFlag(MODULE_ID, EFFECT_FLAG));
  const trophy = effect ? actor.items.get(effect.getFlag(MODULE_ID, EFFECT_FLAG)) : null;
  return trophy ? getTrophyData(trophy)?.traits ?? [] : [];
}

/**
 * Seek and Search have no DC, so PF2e adds no target:* roll options to them and the +1 would
 * never switch on by itself. Wrap the check roll: on a Perception check by an actor with
 * reinforced lenses, add TARGET_OPTION when a creature the user targets has a trophy trait.
 * StatisticCheck isn't exposed globally, so take its class from a throwaway (unsaved) NPC.
 */
function patchPerceptionChecks() {
  let proto;
  try {
    proto = new Actor.implementation({ name: "slh-probe", type: "npc" }).perception?.check?.constructor?.prototype;
  } catch (err) {
    console.warn(`${MODULE_ID} | Spectral Lenses: couldn't find the check class`, err);
  }
  if (!proto?.roll || proto.roll.slhLenses) return;
  const original = proto.roll;
  const wrapped = function (args = {}) {
    try {
      const traits = this.domains?.includes("perception") ? lensesTraits(this.actor) : [];
      const targeted = traits.length && [...game.user.targets].some((t) => traits.some((tr) => t.actor?.traits?.has?.(tr)));
      if (targeted) args = { ...args, extraRollOptions: [...(args.extraRollOptions ?? []), TARGET_OPTION] };
    } catch (err) {
      console.warn(`${MODULE_ID} | Spectral Lenses target check failed`, err);
    }
    return original.call(this, args);
  };
  wrapped.slhLenses = true;
  proto.roll = wrapped;
}

export function registerLenses() {
  Hooks.once("ready", () => {
    patchPerceptionChecks();
    // Rebuild lens effects made before the target option existed (GM only, once per load).
    if (!game.user.isGM) return;
    for (const actor of game.actors) {
      const effect = actor.itemTypes?.effect?.find((e) => e.getFlag(MODULE_ID, EFFECT_FLAG));
      if (effect && !JSON.stringify(effect.system.rules).includes(TARGET_OPTION)) syncLensesEffect(actor);
    }
  });

  // Drop the effect if the feat or the trophy goes away.
  Hooks.on("deleteItem", (item) => {
    const actor = item.actor;
    if (!actor || game.user !== (game.users.activeGM ?? game.user)) return;
    if (item.slug === LENSES_TAG || item.id === getLenses(actor).trophyId) syncLensesEffect(actor);
  });
}
