# PF2e Slayer's Little Helper

A Foundry VTT module that adds automations for the **Slayer** class from the Pathfinder 2e *Risks & Rewards* playtest.

## Requirements
- Foundry VTT v13+ (tested on v14)
- Pathfinder 2e system (tested on 8.7.2)
- [PF2e Playtest Data](https://foundryvtt.com/packages/pf2e-playtest-data) (provides the Slayer class). On Foundry v13, use version 7.0.1; its Risks & Rewards content is the same as 7.1's.
- libWrapper

## Features
- **Claim Trophy**: posting the action opens a dialog. It checks that you are out of combat and targeting your dead quarry (a world setting allows any dead creature), then pre-fills the trophy's traits, damage types and traditions from the creature. The trophy goes into an auto-created Trophy Case, with a warning and an optional discard when the case holds 5 unused trophies.
- **Add starting trophy**: the Arsenal header has a button for trophies a Slayer starts with, such as from their backstory. Drag a creature from a compendium, the Compendium Browser or the Actors sidebar onto the picker, and a starting-trophy dialog opens. Per the rules, a starting trophy has exactly one trait, one damage type and one tradition (no senses): the creature's own values are shown as suggestions, a group with a single suggestion starts picked, and Add stays disabled until each group has one pick. The GM and the Slayer's owner see the button; the world setting *Prevent players from adding starting trophies* limits it to the GM. It skips the combat, target, death and quarry checks, creates the Trophy Case if needed and doesn't unlock the Arsenal. Macro: `game.modules.get("pf2e-slayers-little-helper").api.addStartingTrophy(actor, creatureOrUuid)`.
- **Arsenal** inventory section for Slayers: choose the Bloodseeking Blade weapon, attach a trophy and pick the Bloody Fuller damage type (plus the 7th-level bonus rune). Reinforce Arsenal locks the choices until the next Rest for the Night or Claim Trophy. The GM can unlock it.
- **Bloody Fuller**: the extra damage applies to the first Strike with the blade each turn in combat.
- **Shifting Hunt**: with the feat and a combination, modular or two-hand blade, pick a second Bloody Fuller damage type for the other configuration (melee use, a non-default modular type, or two hands). It switches automatically when you Strike.
- **Quarry resistance**: damage from the blade against your quarry ignores 1 + weapon damage dice of physical resistance (any resistance at 7th level).
- **Chymist's Vials**: trophies also record the creature's vision senses. The Arsenal section can reinforce the vials with a trophy. Chymist's Eye then asks which of the trophy's senses to gain and adds a 10-minute effect. Ignition Vial cards get buttons to pick any of the trophy's non-physical damage types.
- **Consecrated Panoply**: the Arsenal section reinforces the panoply with a trophy, picks holy or unholy for the hunting spikes, and from 7th level picks cold iron or silver (adamantine at 19th). The trophy adds a +1 status bonus to saves against creatures with its traits and spells of its traditions. Hunting Spike cards get Melee and Thrown strike buttons, and the action warns when you have no free hand.
- **Warded Mail**: the Arsenal section designates the armor, attaches a trophy and picks the damage type for the reinforced resistance (1 + half level). Fortified Plate, armor specialization and the 7th-level all-damage resistance come from the playtest data. Armored Shelter ends when you move or use an attack action, and warns if the armor isn't worn.
- **Expansive Panoply**: pick the hunting spike form (dagger, club, dart or shortsword) on the Hunting Spike card or in the Arsenal section at any time; the strike buttons follow the form.
- **Paired Bloodseeker**: a secondary tool in the Arsenal section. Pick a one-handed weapon and use the blade's trophy or its own, with its own Bloody Fuller damage type (d4s). It manages the playtest's "Effect: Paired Bloodseeker".
- **Honed Strike**: the action card gets Strike buttons for the blade and the paired weapon, with the +2 applied.
- **Peculiar Weaponry**: the blade and the paired weapon can be advanced weapons; an advanced paired weapon uses your martial proficiency (the playtest data covers the blade).
- **Spirit Oil** (Apply Spirit Oil feat): a secondary tool reinforced with a trophy damage type. The feat's chat card gets an "Apply to" button per wielded weapon, which adds the playtest effect (deadly step, and 1d4 persistent damage on a crit when reinforced) with no prompts.
- **Catalyzing Flask**: a secondary tool. Reinforce picks any alchemical elixir of your level or lower (house rule) and an optional trophy, and puts a 2-dose "Catalyzing Flask: <elixir>" in the inventory. Reinforcing again swaps the elixir and refills it. With a trophy, drinking it adds the playtest effect, which asks for Fortitude, Reflex or Will (+1 status, 1 minute).
- **Share Insight**: pick the daily benefit in the Arsenal when reinforcing (only benefits for signature tools you have). The action card gets a button that gives every ally within 30 feet a 1-minute effect tied to your marked quarry: ignore 3 of its resistance (applied automatically), low-light vision or darkvision, +1 status to saves against it, or resistance 5 to its damage. Allies you don't own get the effect through the GM.
- **Spectral Lenses**: a secondary tool reinforced with a trophy. While the lenses are applied (the feat's toggle), a managed effect gives +1 status to Seek and Search for creatures with any of the trophy's traits (a modifier in the roll dialog, on automatically for a targeted creature), and attack rolls against such creatures note the reduced flat check DCs (3 concealed, 9 hidden).
- **Bloodburst Phial** (Arm Bloodburst Phial feat): a secondary tool reinforced with a trophy's non-physical damage type. The action card gets "Load into" buttons for held weapons (the next Strike with it this turn gains splash, 12d6 persistent bleed (14d6 at 17th) and 12 bleed splash, plus 1d6 and 1 splash of the trophy type; it ends after the damage roll or at turn end) and an "Arm as a bomb" button that puts a temporary alchemical bomb in a free hand, removed at the end of the turn.
- **Armor Spikes** (Spiked Surcoat feat): a secondary tool in the Arsenal section, reinforced with a trophy damage type for the extra 1 damage. The character gets an "Armor Spikes" effect whose damage link posts the spike damage (1 + armor potency, plus the trophy type) to chat for the GM to apply.
- **Quarry limit**: marking a quarry when the Slayer already has one (two with Double Quarry) stops and asks which mark to replace; confirming removes the old mark and applies the new one. Works for whoever applies "Effect: Mark Quarry" (usually the GM), on the foe or on the Slayer.
- **Instant Enmity**: the reaction card gets a button that makes the targeted creature a temporary quarry for 1 minute or until combat ends (a lower-level creature wastes the reaction). The regular quarry marks are lifted meanwhile and come back afterward. You can't Claim a Trophy from a temporary quarry.
- **Level 16 tool feats**: Impenetrable Shelter and Unerring Edge's +3 come from the playtest data. Unerring Edge adds a note on Honed Strike attacks that hidden and concealed are ignored; Inferno Vial switches the Ignition Vial card's cone to 30 feet; Vicious Spike adds a button on failed Hunting Spike attacks that rolls the hit damage with every die counted as a 1.
- **Quarry mirroring**: when "Effect: Mark Quarry" is applied to the foe (from the action card), the Slayer gets a matching quarry mark, so quarry rules such as Fortified Plate and Safeguard Charms work. It is removed with the foe's effect or token.
- **Shifting Combination** macro (in the module's "Slayer's Little Helper Macros" compendium): select your Slayer, target one creature and run it. Pick the weapon, the Interact (switch combination mode, modular damage type or grip) and the MAP. It rolls both Strikes, changes the weapon between them, applies the -2 to the second Strike unless either configuration is agile, and if both hit posts one combined damage roll so resistances and weaknesses apply once. Also available as `game.modules.get("pf2e-slayers-little-helper").api.shiftingCombination(actor)`.

## Planned
- Feats that modify the signature tools

## Development
Compendium packs are built from JSON in `packs/_source/`: run `npm install` once, then `npm run pack` (or `npm run unpack` to export edits made in Foundry). Close the world before packing.

## Installation
In Foundry, go to Add-on Modules, click Install Module, and paste this manifest URL:

```
https://github.com/minic00pers/pf2e-slayers-little-helper/releases/latest/download/module.json
```

Requires the PF2e system, the PF2e Playtest Data module (pf2e-playtest-data) and libWrapper.

## Releasing
Bump `version` in module.json, then push a tag `vX.Y.Z` (`git tag v0.3.0 && git push origin v0.3.0`). The Release workflow creates the GitHub release, builds the packs and attaches `module.zip` and `module.json`.

## License
The code is released under the MIT License (see LICENSE). This module includes no rules text; the Slayer's class data comes from the PF2e Playtest Data module. It is not affiliated with or endorsed by Paizo Inc. Pathfinder is a trademark of Paizo Inc.
