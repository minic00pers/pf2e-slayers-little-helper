import { MODULE_ID, localize } from "./constants.js";
import { isSlayer } from "./claim-trophy.js";

/**
 * Quarry bookkeeping that the playtest data leaves manual:
 * - Mark Quarry limit: one quarry, two with Double Quarry. Marking another (usually done by the GM
 *   applying "Effect: Mark Quarry" to the foe, or to the Slayer with a target) stops the creation
 *   and asks which existing mark to replace; on confirm the old mark is removed and the new one made.
 * - Temporary Quarry (Instant Enmity): a Slayer-side mark on the triggering creature for 1 minute
 *   or until combat ends. The Slayer's regular quarry marks are lifted for the duration (their data
 *   is kept on the temporary effect) and restored when it ends. No trophies from a temporary quarry.
 * Writes to actors the user doesn't own go through the active GM over the module socket.
 */
const QUARRY_SLUG = "quarry";
const QUARRY_EFFECT = "effect-mark-quarry";
const MIRROR_FLAG = "quarryMirror";
const TEMP_FLAG = "temporaryQuarry";
const SKIP = "slhSkipQuarryLimit";
const CARRY = "slhCarryQuarry";
const SOCKET = `module.${MODULE_ID}`;
const ENMITY_SLUG = "instant-enmity";
const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));

const marksQuarry = (item) =>
  item?.type === "effect" &&
  (item.slug === QUARRY_EFFECT || (item.system?.rules ?? []).some((r) => r.key === "TokenMark" && r.slug === QUARRY_SLUG));
const isManaged = (item) => !!(item.getFlag?.(MODULE_ID, MIRROR_FLAG) || item.getFlag?.(MODULE_ID, TEMP_FLAG));

export const quarryLimit = (slayer) => (slayer.itemTypes.feat.some((f) => f.slug === "double-quarry") ? 2 : 1);

/** Every actor that could hold a foe-side quarry effect: world actors and unlinked token actors. */
function candidateActors() {
  const actors = new Map(game.actors.map((a) => [a.uuid, a]));
  for (const scene of game.scenes) for (const token of scene.tokens) if (token.actor) actors.set(token.actor.uuid, token.actor);
  return [...actors.values()];
}

function markTokenName(effect) {
  const rule = effect.system.rules.find((r) => r.key === "TokenMark" && r.slug === QUARRY_SLUG);
  return (rule?.uuid && fromUuidSync(rule.uuid)?.name) || effect.name;
}

/** The Slayer's regular (non-temporary) quarry marks: [{effect, name}]. */
export function listQuarries(slayer) {
  const own = slayer.itemTypes.effect
    .filter((e) => marksQuarry(e) && !isManaged(e))
    .map((effect) => ({ effect, name: markTokenName(effect) }));
  const foeSide = candidateActors()
    .filter((a) => a !== slayer)
    .flatMap((actor) =>
      (actor.itemTypes?.effect ?? [])
        .filter((e) => marksQuarry(e) && !isManaged(e) && e.system.context?.origin?.actor === slayer.uuid)
        .map((effect) => ({ effect, name: actor.token?.name ?? actor.name })),
    );
  return [...own, ...foeSide];
}

/** The Slayer a new quarry effect belongs to. */
function slayerFor(item) {
  const parent = item.parent;
  if (isSlayer(parent) && (item.system.rules ?? []).some((r) => r.key === "TokenMark")) return parent;
  const origin = item.system.context?.origin?.actor;
  const actor = origin ? fromUuidSync(origin) : null;
  return isSlayer(actor) && actor !== parent ? actor : null;
}

// ---- GM relay -------------------------------------------------------------------------------

async function gmDelete(uuids) {
  for (const uuid of uuids) await (await fromUuid(uuid))?.delete();
}
async function gmCreate(entries) {
  for (const { parentUuid, data } of entries) {
    const parent = await fromUuid(parentUuid);
    if (parent) await parent.createEmbeddedDocuments("Item", [data], { [SKIP]: true });
  }
}
/** Run locally when allowed, otherwise ask the active GM. */
async function asGM(op, payload, canLocal) {
  if (canLocal || game.user.isGM) return op === "delete" ? gmDelete(payload) : gmCreate(payload);
  if (!game.users.activeGM) return ui.notifications.warn(localize("QuarryLimit.NoGM"));
  game.socket.emit(SOCKET, { type: `quarry-${op}`, payload });
}

// ---- Mark Quarry limit ----------------------------------------------------------------------

function onPreCreateItem(item, data, options, userId) {
  if (userId !== game.user.id || options?.[SKIP] || !marksQuarry(item) || isManaged(item)) return;
  const slayer = slayerFor(item);
  if (!slayer) return;
  const existing = listQuarries(slayer);
  if (existing.length < quarryLimit(slayer)) return;
  const parent = item.parent;
  const newName = parent === slayer ? [...game.user.targets][0]?.name ?? item.name : parent.token?.name ?? parent.name;
  promptReplace(slayer, existing, newName, parent, item.toObject());
  return false;
}

async function promptReplace(slayer, existing, newName, parent, source) {
  const limit = quarryLimit(slayer);
  const choices = existing
    .map((q, i) => `<label class="slh-quarry-choice"><input type="radio" name="replace" value="${i}" ${i === 0 ? "checked" : ""}> ${esc(q.name)}</label>`)
    .join("");
  const content = `<p>${localize(limit > 1 ? "QuarryLimit.PromptTwo" : "QuarryLimit.PromptOne", {
    actor: esc(slayer.name),
    name: esc(newName),
  })}</p>${existing.length > 1 ? `<div class="form-group stacked">${choices}</div>` : `<p><strong>${esc(existing[0].name)}</strong></p>`}`;
  const index = await foundry.applications.api.DialogV2.wait({
    window: { title: localize("QuarryLimit.Title") },
    content,
    rejectClose: false,
    buttons: [
      {
        action: "replace",
        label: localize("QuarryLimit.Replace"),
        icon: "fa-solid fa-crosshairs",
        default: true,
        callback: (_e, button) => Number(button.form.elements.replace?.value ?? 0),
      },
      { action: "cancel", label: localize("QuarryLimit.Cancel") },
    ],
  });
  if (typeof index !== "number") return;
  const old = existing[index];
  await asGM("delete", [old.effect.uuid], old.effect.isOwner);
  delete source._id;
  await asGM("create", [{ parentUuid: parent.uuid, data: source }], parent.isOwner);
}

// ---- Temporary Quarry (Instant Enmity) ------------------------------------------------------

export const temporaryQuarries = (slayer) => slayer.itemTypes.effect.filter((e) => e.getFlag(MODULE_ID, TEMP_FLAG));

/** True if the token is one of the Slayer's temporary (Instant Enmity) quarries. */
export function isTemporaryQuarry(slayer, tokenDoc) {
  return temporaryQuarries(slayer).some((e) => e.getFlag(MODULE_ID, TEMP_FLAG).token === tokenDoc?.uuid);
}

export async function markTemporaryQuarry(slayer, tokenDoc) {
  if (!tokenDoc?.actor || tokenDoc.actor === slayer) return ui.notifications.warn(localize("QuarryLimit.OneTarget"));
  if ((tokenDoc.actor.level ?? 0) < slayer.level) {
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: slayer }),
      content: `<p>${localize("QuarryLimit.Wasted", { actor: esc(slayer.name), name: esc(tokenDoc.name) })}</p>`,
    });
  }
  // A new temporary quarry replaces an earlier one; the regular marks stay lifted (carried over).
  const earlier = temporaryQuarries(slayer);
  const carried = earlier.flatMap((e) => e.getFlag(MODULE_ID, TEMP_FLAG).suspended ?? []);
  if (earlier.length) await slayer.deleteEmbeddedDocuments("Item", earlier.map((e) => e.id), { [CARRY]: true });

  const suspended = [
    ...carried,
    ...listQuarries(slayer).map(({ effect }) => {
      const data = effect.toObject();
      delete data._id;
      return { parentUuid: effect.parent.uuid, data };
    }),
  ];
  const feat = slayer.itemTypes.feat.find((f) => f.slug === ENMITY_SLUG);
  await slayer.createEmbeddedDocuments(
    "Item",
    [
      {
        type: "effect",
        name: localize("QuarryLimit.TempName", { name: tokenDoc.name }),
        img: feat?.img ?? "icons/skills/targeting/crosshair-bars-yellow.webp",
        system: {
          rules: [{ key: "TokenMark", slug: QUARRY_SLUG, uuid: tokenDoc.uuid }],
          duration: { value: 1, unit: "minutes", expiry: "turn-start", sustained: false },
          description: { value: `<p>${localize("QuarryLimit.TempDescription")}</p>` },
        },
        flags: { [MODULE_ID]: { [TEMP_FLAG]: { token: tokenDoc.uuid, suspended } } },
      },
    ],
    { [SKIP]: true },
  );
  const lifted = listQuarries(slayer);
  if (lifted.length) await asGM("delete", lifted.map((q) => q.effect.uuid), lifted.every((q) => q.effect.isOwner));
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: slayer }),
    content: `<p>${localize("QuarryLimit.TempChat", { actor: esc(slayer.name), name: esc(tokenDoc.name) })}</p>`,
  });
}

/** When a temporary quarry ends, bring back the regular marks it lifted. */
async function onDeleteItem(item, options, userId) {
  const flag = item.getFlag?.(MODULE_ID, TEMP_FLAG);
  if (!flag?.suspended?.length || userId !== game.user.id || options?.[CARRY]) return;
  await asGM("create", flag.suspended, false);
}

/** Temporary quarries also end with the combat. */
async function onDeleteCombat(combat) {
  if (game.user !== game.users.activeGM) return;
  for (const combatant of combat.combatants) {
    const actor = combatant.actor;
    const temps = actor ? temporaryQuarries(actor) : [];
    if (temps.length) await actor.deleteEmbeddedDocuments("Item", temps.map((e) => e.id));
  }
}

function decorateEnmityCard(message, html) {
  const item = message.item;
  if (item?.slug !== ENMITY_SLUG) return;
  const actor = item.actor;
  if (!isSlayer(actor)) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const content = root?.querySelector(".message-content");
  if (!content || content.querySelector(".slh-enmity")) return;
  const bar = document.createElement("div");
  bar.className = "slh-ignition slh-enmity";
  bar.innerHTML = `<button type="button" ${actor.isOwner || game.user.isGM ? "" : "disabled"}><i class="fa-solid fa-crosshairs"></i> ${esc(localize("QuarryLimit.TempButton"))}</button>`;
  bar.querySelector("button").addEventListener("click", async (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    const targets = [...game.user.targets];
    if (targets.length !== 1) return ui.notifications.warn(localize("QuarryLimit.OneTarget"));
    await markTemporaryQuarry(actor, targets[0].document);
  });
  content.append(bar);
}

export function registerQuarryLimit() {
  Hooks.on("preCreateItem", onPreCreateItem);
  Hooks.on("deleteItem", onDeleteItem);
  Hooks.on("deleteCombat", onDeleteCombat);
  Hooks.on("renderChatMessageHTML", decorateEnmityCard);
  Hooks.once("ready", () => {
    game.socket.on(SOCKET, (message) => {
      if (game.user !== game.users.activeGM) return;
      if (message?.type === "quarry-delete") gmDelete(message.payload);
      else if (message?.type === "quarry-create") gmCreate(message.payload);
    });
  });
}
