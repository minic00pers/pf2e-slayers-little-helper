import { MODULE_ID, localize } from "./constants.js";
import { claimTrophy, isSlayer, validateClaim } from "./claim-trophy.js";
import { addStartingTrophy } from "./starting-trophy.js";
import { deriveTrophyDefaults } from "./trophy-data.js";
import { getTrophies, getUnusedTrophies } from "./trophies.js";
import { registerArsenalPanel } from "./arsenal-panel.js";
import { registerBloodseeking } from "./bloodseeking.js";
import { registerChymist, chymistsEye } from "./chymist.js";
import { getArsenal, reinforce, unlock } from "./arsenal.js";
import { registerHuntingSpike, huntingSpike } from "./hunting-spike.js";
import { reinforcePanoply } from "./panoply.js";
import { reinforceWarded } from "./warded.js";
import { registerQuarryMirror } from "./quarry.js";
import { registerArmoredShelter } from "./armored-shelter.js";
import { registerSpikes, reinforceSpikes } from "./spikes.js";
import { registerPaired, reinforcePaired } from "./paired.js";
import { registerHonedStrike } from "./honed-strike.js";
import { registerSpiritOil, applySpiritOil } from "./spirit-oil.js";
import { shiftingCombination } from "./shifting-combination.js";
import { registerCatalyzingFlask, reinforceFlask } from "./catalyzing-flask.js";
import { registerLevel16 } from "./level16.js";
import { registerQuarryLimit, markTemporaryQuarry, listQuarries } from "./quarry-limit.js";
import { registerPhial, reinforcePhial, loadPhial, armBomb } from "./phial.js";
import { registerLenses, reinforceLenses } from "./lenses.js";
import { registerShareInsight, reinforceInsight, shareInsight } from "./share-insight.js";

registerArsenalPanel();
registerBloodseeking();
registerChymist();
registerHuntingSpike();
registerQuarryMirror();
registerArmoredShelter();
registerSpikes();
registerPaired();
registerHonedStrike();
registerSpiritOil();
registerCatalyzingFlask();
registerShareInsight();
registerLenses();
registerPhial();
registerQuarryLimit();
registerLevel16();

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "claimAnyCreature", {
    name: "PF2E_SLH.Settings.ClaimAnyCreature.Name",
    hint: "PF2E_SLH.Settings.ClaimAnyCreature.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
  });
  game.settings.register(MODULE_ID, "trophyAllSenses", {
    name: "PF2E_SLH.Settings.TrophyAllSenses.Name",
    hint: "PF2E_SLH.Settings.TrophyAllSenses.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
  });
  game.settings.register(MODULE_ID, "preventPlayerStartingTrophies", {
    name: "PF2E_SLH.Settings.PreventPlayerStartingTrophies.Name",
    hint: "PF2E_SLH.Settings.PreventPlayerStartingTrophies.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: () => {
      for (const actor of game.actors.filter(isSlayer)) if (actor.sheet?.rendered) actor.sheet.render();
    },
  });
  game.settings.register(MODULE_ID, "interceptClaimAction", {
    name: "PF2E_SLH.Settings.InterceptClaimAction.Name",
    hint: "PF2E_SLH.Settings.InterceptClaimAction.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
  });
});

Hooks.once("ready", () => {
  if (game.system.id !== "pf2e") {
    ui.notifications.warn(localize("WrongSystem"));
    return;
  }
  game.modules.get(MODULE_ID).api = {
    claimTrophy,
    addStartingTrophy,
    validateClaim,
    deriveTrophyDefaults,
    getTrophies,
    getUnusedTrophies,
    getArsenal,
    reinforce,
    unlock,
    chymistsEye,
    huntingSpike,
    reinforcePanoply,
    reinforceWarded,
    reinforceSpikes,
    reinforcePaired,
    applySpiritOil,
    shiftingCombination,
    reinforceFlask,
    reinforceInsight,
    shareInsight,
    reinforceLenses,
    reinforcePhial,
    loadPhial,
    armBomb,
    markTemporaryQuarry,
    listQuarries,
  };
});

/** Posting the Claim Trophy action to chat opens the claim dialog for the user who posted it. */
Hooks.on("createChatMessage", (message) => {
  if (message.author?.id !== game.user.id) return;
  if (!game.settings.get(MODULE_ID, "interceptClaimAction")) return;
  const item = message.item;
  if (item?.slug !== "claim-trophy") return;
  const actor = item.actor ?? message.actor;
  if (!isSlayer(actor)) return;
  claimTrophy(actor);
});
