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
            { key: "FlatModifier", selector: ["perception"], type: "status", value: 1, predicate: [APPLIED, seeking, vsTraits], label: localize("Lenses.ToolName") },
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

export function registerLenses() {
  // Drop the effect if the feat or the trophy goes away.
  Hooks.on("deleteItem", (item) => {
    const actor = item.actor;
    if (!actor || game.user !== (game.users.activeGM ?? game.user)) return;
    if (item.slug === LENSES_TAG || item.id === getLenses(actor).trophyId) syncLensesEffect(actor);
  });
}
