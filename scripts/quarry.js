const QUARRY_SLUG = "quarry";
const QUARRY_EFFECT = "effect-mark-quarry";

/**
 * True if the token is this Slayer's marked quarry. "Effect: Mark Quarry" can end up in two places:
 * on the Slayer (its TokenMark rule records the targeted token), or on the foe itself (applied
 * from the Mark Quarry action card), with the Slayer as the effect's origin. Accept either.
 */
export function isMarkedQuarry(slayer, tokenDoc) {
  if (!slayer || !tokenDoc) return false;
  const marks = slayer.synthetics?.tokenMarks;
  if ([marks?.get(tokenDoc.uuid) ?? []].flat().includes(QUARRY_SLUG)) return true;

  const foe = tokenDoc.actor;
  return !!foe?.itemTypes?.effect?.some((effect) => {
    const marksQuarry =
      effect.slug === QUARRY_EFFECT || effect.system.rules.some((r) => r.key === "TokenMark" && r.slug === QUARRY_SLUG);
    if (!marksQuarry) return false;
    const origin = effect.system.context?.origin?.actor;
    return !origin || origin === slayer.uuid;
  });
}
