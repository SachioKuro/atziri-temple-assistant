// Rule registry mirroring docs/knowledge-audit.md §3. Code, tests and explanations
// reference rules by these IDs.

/** A game-file data · B wiki + another source · C single community source · D conflicting/unknown. */
export type Confidence = 'A' | 'B' | 'C' | 'D'

export interface RuleInfo {
  title: string
  confidence: Confidence
}

export const RULES = {
  'GRID-5': { title: 'The Foyer behaves like a 4-way Path', confidence: 'B' },
  'GRID-6': { title: "Atziri's Chamber links to whatever occupies the cell next to it", confidence: 'B' },
  'GRID-7': { title: "The Architect's Chamber position is an input, never guessed", confidence: 'B' },
  'GRID-8': { title: "The Architect's Chamber links to any adjacent room", confidence: 'B' },
  'PLACE-1': { title: 'Only empty cells inside the grid', confidence: 'B' },
  'PLACE-2': { title: 'A Path needs one of its exits facing an existing Path or the Foyer', confidence: 'B' },
  'PLACE-2u': { title: 'Whether a Path exit facing a non-Path counts is unknown', confidence: 'D' },
  'PLACE-3': { title: 'A room needs an adjacent Path/Foyer or a room it interacts with', confidence: 'B' },
  'PLACE-4': { title: 'A Generator needs an adjacent Path whose exit faces it', confidence: 'B' },
  'PLACE-4u': { title: 'Generator next to Thaumaturge/Sacrificial only is unverified', confidence: 'D' },
  'PLACE-5': { title: 'At most one Sacrificial Chamber and one Royal Access Chamber', confidence: 'B' },
  'PLACE-6': { title: 'No Spymaster next to a Garrison linked to a Commander', confidence: 'B' },
  'PLACE-7': { title: "Restricted rooms only on tiles offered by Xipocado's Console", confidence: 'B' },
  'PLACE-8': { title: 'Anchor must already be linked to the Foyer (unverified rule, strict only)', confidence: 'D' },
  'CONN-1': { title: 'Adjacent Paths always link once placed', confidence: 'B' },
  'CONN-2': { title: 'A Path links to any adjacent room except a Generator', confidence: 'B' },
  'CONN-3': { title: 'A Path links to a Generator only if its exit faces it', confidence: 'B' },
  'CONN-4': { title: 'Two rooms link only if one upgrades or converts the other', confidence: 'B' },
  'CONN-5': { title: 'A Generator links to rooms only via Thaumaturge / Sacrificial Chamber', confidence: 'B' },
  'CONN-6': { title: 'Legion Barracks never links to a Commander', confidence: 'B' },
  'CONN-7': { title: 'A second same-type upgrader beyond the cap may not link', confidence: 'C' },
  'CONN-8': { title: 'Other Restricted rooms and Treasure Vaults link through Paths', confidence: 'B' },
  'CONN-8a': { title: 'A regular room can link to Royal Access. Check the link in the console preview.', confidence: 'C' },
  'CONN-9': { title: 'A room is active only if linked back to the Foyer', confidence: 'B' },
  'CONN-10': { title: 'Rooms are traversable (doors close until completed)', confidence: 'B' },
  'TIER-1': { title: 'Tier cap 3, or 4 with Transcendent Progress', confidence: 'A' },
  'TIER-2': { title: 'Legion and Transcendent Barracks start at tier 2', confidence: 'A' },
  'TIER-3': { title: 'Each upgrader type adds +1 up to its per-type cap', confidence: 'B' },
  'TIER-4': { title: 'Alchemy Lab: up to two Thaumaturges (+1 each)', confidence: 'B' },
  'TIER-5': { title: 'Commander tier = linked Garrisons + Transcendent Barracks (1–3)', confidence: 'B' },
  'TIER-6': { title: 'Thaumaturge tier = highest adjacent Sacrificial Chamber tier', confidence: 'B' },
  'TIER-7': { title: 'Flesh Surgeon tier = highest adjacent Synthflesh Lab tier', confidence: 'B' },
  'TIER-8': { title: 'Sacrificial Chamber tier is raised by sacrificing rooms (manual)', confidence: 'B' },
  'TIER-9': { title: 'Spymaster tier is raised by assassinations (manual)', confidence: 'B' },
  'TIER-10': { title: 'Standard upgrade relations from game data', confidence: 'A' },
  'TIER-11': { title: 'Legion Barracks is upgraded by Armoury', confidence: 'A' },
  'TIER-11u': { title: 'Legion Barracks upgraded by Spymaster — sources conflict', confidence: 'D' },
  'TIER-12': { title: 'Transcendent Barracks gains +1 from power', confidence: 'A' },
  'TIER-12u': { title: 'Transcendent Barracks upgraded by Synthflesh Lab — sources conflict', confidence: 'D' },
  'TIER-14': { title: "Quipolatl's Medallion: +1 tier (cap with Transcendent Progress unverified)", confidence: 'C' },
  'MED-1': { title: "Uromoti's Medallion adds the room shown on it; placed like a Room Card of that room (assumed)", confidence: 'C' },
  'CONV-1': { title: 'Garrison + Spymaster → Legion Barracks (T2)', confidence: 'A' },
  'CONV-2': { title: 'Garrison + Synthflesh Lab → Transcendent Barracks (T2)', confidence: 'A' },
  'CONV-3': { title: 'Legion Barracks + Synthflesh Lab → Transcendent Barracks', confidence: 'A' },
  'CONV-4': { title: 'Conversion of an already-linked Garrison is order-dependent', confidence: 'C' },
  'POWER-1': { title: 'Generators power linked Paths; powered Paths power adjacent rooms', confidence: 'A' },
  'POWER-2': { title: 'Powerable: Smithy, Synthflesh Lab, Transcendent Barracks (1), Golem Works (2)', confidence: 'A' },
  'POWER-3': { title: 'Range by Generator tier: 3 / 4 / 5', confidence: 'B' },
  'POWER-3u': { title: 'Tier-4 range: 5 (wiki) vs 6 (2+tier)', confidence: 'D' },
  'POWER-4': { title: 'Range counting: rooms within N steps vs N Path cells', confidence: 'D' },
  'POWER-5': { title: 'Power travels only through Paths, never through rooms', confidence: 'B' },
  'POWER-6': { title: 'The first Path must face the Generator', confidence: 'B' },
  'POWER-7': { title: 'Propagation along printed exits vs auto-links is unverified', confidence: 'D' },
  'PROG-2': { title: 'Royal Access Chamber must be linked and completed', confidence: 'B' },
  'PROG-3': { title: "Atziri's Chamber must be linked for the Royal Access ritual", confidence: 'B' },
} as const satisfies Record<string, RuleInfo>

export type RuleId = keyof typeof RULES

export function ruleInfo(id: RuleId): RuleInfo {
  return RULES[id]
}
