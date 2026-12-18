import { MODULE_ID, localize } from "./constants.js";
import { isSlayer } from "./claim-trophy.js";
import { StartingTrophyDialog } from "./starting-dialog.js";

const { ApplicationV2 } = foundry.applications.api;
const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));

/** Actor types a trophy can come from. */
const CREATURE_TYPES = new Set(["npc", "character", "familiar"]);

async function resolveCreature(input) {
  const actor = typeof input === "string" ? await fromUuid(input) : input;
  if (!(actor instanceof Actor)) return null;
  return actor;
}

/**
 * True if this user may add starting trophies to the Slayer: the GM always, the Slayer's owner
 * unless the world setting blocks players.
 */
export function canAddStartingTrophy(slayer, user = game.user) {
  if (user.isGM) return true;
  if (game.settings.get(MODULE_ID, "preventPlayerStartingTrophies")) return false;
  return !!slayer?.testUserPermission(user, "OWNER");
}

/**
 * GM or owner: opens the starting-trophy dialog for a creature that never was on the canvas, for
 * trophies the Slayer starts with (one trait, one damage type, one tradition, no senses). It skips the encounter, target, death and quarry checks and doesn't mark the
 * creature as claimed.
 * @param {Actor} slayer
 * @param {Actor|string} [creature]  an actor or actor UUID; omitted, a picker asks for one
 */
export async function addStartingTrophy(slayer, creature) {
  if (!isSlayer(slayer)) return ui.notifications.warn(localize("Claim.Error.NotSlayer"));
  if (!canAddStartingTrophy(slayer)) return ui.notifications.warn(localize("Starting.Error.NotAllowed"));
  if (!creature) return new StartingTrophyPicker(slayer).render({ force: true });
  const actor = await resolveCreature(creature);
  if (!actor || !CREATURE_TYPES.has(actor.type) || actor === slayer)
    return ui.notifications.warn(localize("Starting.Error.NotCreature"));
  return new StartingTrophyDialog({ slayer, creature: actor }).render({ force: true });
}

/** A drop zone that takes a creature dragged from a compendium, the Compendium Browser or the Actors sidebar. */
class StartingTrophyPicker extends ApplicationV2 {
  constructor(slayer, options = {}) {
    super(options);
    this.slayer = slayer;
  }

  static DEFAULT_OPTIONS = {
    id: "slh-starting-trophy-{id}",
    classes: ["slh-dialog", "slh-starting-picker"],
    tag: "div",
    window: { title: "PF2E_SLH.Starting.Title", icon: "fa-solid fa-skull", resizable: false },
    position: { width: 400, height: "auto" },
  };

  async _renderHTML() {
    const canBrowse = !!game.pf2e?.compendiumBrowser;
    return `
      <div class="slh-starting">
        <p>${esc(localize("Starting.Intro", { name: this.slayer.name }))}</p>
        <div class="slh-starting__drop" data-slh="drop">
          <i class="fa-solid fa-dragon"></i>
          <span>${esc(localize("Starting.Drop"))}</span>
        </div>
        ${canBrowse ? `<footer class="slh-claim__footer"><button type="button" data-slh="browse"><i class="fa-solid fa-book-open"></i> ${esc(localize("Starting.Browse"))}</button></footer>` : ""}
      </div>`;
  }

  _replaceHTML(result, content) {
    content.innerHTML = result;
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const zone = this.element.querySelector("[data-slh=drop]");
    zone.addEventListener("dragover", (ev) => {
      ev.preventDefault();
      zone.classList.add("hover");
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("hover"));
    zone.addEventListener("drop", (ev) => this.#onDrop(ev, zone));
    this.element.querySelector("[data-slh=browse]")?.addEventListener("click", () => {
      try {
        game.pf2e.compendiumBrowser.openTab("bestiary");
      } catch (error) {
        console.warn(MODULE_ID, error);
      }
    });
  }

  async #onDrop(ev, zone) {
    ev.preventDefault();
    zone.classList.remove("hover");
    let data;
    try {
      data = JSON.parse(ev.dataTransfer.getData("text/plain"));
    } catch {
      data = null;
    }
    if (data?.type !== "Actor" || !data.uuid) return ui.notifications.warn(localize("Starting.Error.NotCreature"));
    const actor = await resolveCreature(data.uuid);
    if (!actor || !CREATURE_TYPES.has(actor.type) || actor === this.slayer)
      return ui.notifications.warn(localize("Starting.Error.NotCreature"));
    await this.close();
    new StartingTrophyDialog({ slayer: this.slayer, creature: actor }).render({ force: true });
  }
}
