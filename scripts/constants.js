export const MODULE_ID = "pf2e-slayers-little-helper";
export const MAX_UNUSED_TROPHIES = 5;
export const TRADITIONS = ["arcane", "divine", "occult", "primal"];
export const SIZE_TRAITS = ["tiny", "sm", "small", "med", "medium", "lg", "large", "huge", "grg", "gargantuan"];
export const RARITY_TRAITS = ["common", "uncommon", "rare", "unique"];
/** Damage types a trophy can carry (PF2e damage types minus untyped). */
export const trophyDamageTypes = () => Object.keys(CONFIG.PF2E.damageTypes).filter((t) => t !== "untyped");
export const localize = (key, data) =>
  data ? game.i18n.format(`PF2E_SLH.${key}`, data) : game.i18n.localize(`PF2E_SLH.${key}`);
