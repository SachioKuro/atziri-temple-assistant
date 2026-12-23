// Transparent, ordinal farming model (docs/knowledge-audit.md §3.12). NOT prices and NOT a
// profit estimate: each level (0–3) says how much a room contributes to a reward category at a
// tier, based only on documented room contents. Every number is shown in the UI.
import type { FarmingTarget } from '../domain/types'

export type ValueCategory = 'currency' | 'crafting' | 'loot' | 'experience' | 'amplifier' | 'lineage'

export const CATEGORY_LABEL: Record<ValueCategory, string> = {
  currency: 'Temple currency',
  crafting: 'Crafting benches',
  loot: 'Loot & monsters',
  experience: 'Experience',
  amplifier: 'Amplifies other rooms',
  lineage: 'Lineage gems',
}

type Levels = Partial<Record<ValueCategory, number>>

export interface RoomValueRow {
  byTier: Record<number, Levels>
  /** What the levels are based on (sources: PoE2 Wiki, PoE2DB, Maxroll, Worst Guides Ever). */
  basis: string
}

export const ROOM_VALUES: Readonly<Record<string, RoomValueRow>> = {
  garrison: { byTier: { 1: { loot: 1, crafting: 1 }, 2: { loot: 1, crafting: 1 }, 3: { loot: 2, crafting: 1 }, 4: { loot: 2, crafting: 1 } }, basis: 'More monster packs; may contain a Regal/Alchemy/Exalted Workbench.' },
  commander: { byTier: { 1: { crafting: 1 }, 2: { crafting: 1 }, 3: { crafting: 1, loot: 1 }, 4: { crafting: 1, loot: 1 } }, basis: 'May contain a workbench; Royal Commander from tier 3; medallion drops.' },
  armoury: { byTier: { 1: { loot: 1 }, 2: { loot: 1 }, 3: { loot: 2 }, 4: { loot: 2 } }, basis: 'Equipment racks; rare equipment from tier 3.' },
  smithy: {
    byTier: { 1: { loot: 1, crafting: 1 }, 2: { loot: 2, crafting: 2 }, 3: { loot: 2, crafting: 2, currency: 2 }, 4: { loot: 3, crafting: 2, currency: 3 } },
    basis: 'Chest rarity; Forging Workbench (I), Forging Mechanism (II), Masterwork Forge → Infusers (III+), extra Infusers (IV).',
  },
  generator: { byTier: { 1: { crafting: 1 }, 2: { crafting: 1 }, 3: { crafting: 1 }, 4: { crafting: 1 } }, basis: 'May contain a workbench; its main value is powering other rooms (counted on them).' },
  spymaster: { byTier: { 1: { amplifier: 1 }, 2: { amplifier: 1 }, 3: { amplifier: 2 }, 4: { amplifier: 2 } }, basis: 'Boosts Generator/Synthflesh/Flesh Surgeon/Transcendent/Alchemy modifiers.' },
  legion_barracks: { byTier: { 2: { loot: 2 }, 3: { loot: 2 }, 4: { loot: 3 } }, basis: 'More rare monsters.' },
  synthflesh_lab: { byTier: { 1: { experience: 1 }, 2: { experience: 2 }, 3: { experience: 3 }, 4: { experience: 3 } }, basis: '+10/20/30/35% experience.' },
  flesh_surgeon: { byTier: { 1: {}, 2: {}, 3: { crafting: 1 }, 4: { crafting: 2 } }, basis: 'Transcension Device (limb modification) from tier 3, twice at tier 4.' },
  transcendent_barracks: { byTier: { 2: { loot: 1 }, 3: { loot: 2 }, 4: { loot: 2 } }, basis: 'More magic monsters.' },
  alchemy_lab: {
    byTier: { 1: { loot: 1, currency: 1 }, 2: { loot: 2, currency: 1 }, 3: { loot: 2, currency: 2 }, 4: { loot: 3, currency: 3 } },
    basis: 'Monster rarity; Soul Core cache; Soul Core Infuser → Core Destabiliser and gold (III+); extra Soul Cores (IV).',
  },
  thaumaturge: {
    byTier: { 1: { crafting: 1, amplifier: 1 }, 2: { crafting: 2, amplifier: 1 }, 3: { crafting: 2, currency: 2, amplifier: 2 }, 4: { crafting: 2, currency: 2, amplifier: 2 } },
    basis: 'Gemcutting Workbench (I), Gemcutting Mechanism (II), Gem Corrupter → Crystallised Corruption (III+); boosts Corruption/Treasure/Sacrificial.',
  },
  golem_works: { byTier: { 1: { amplifier: 1 }, 2: { amplifier: 1 }, 3: { amplifier: 2 }, 4: { amplifier: 2 } }, basis: 'Boosts Garrison/Commander/Armoury/Smithy/Legion modifiers.' },
  corruption_chamber: {
    byTier: { 1: { crafting: 1, loot: 1 }, 2: { crafting: 1, loot: 1 }, 3: { currency: 3, crafting: 1, loot: 2 }, 4: { currency: 3, crafting: 1, loot: 2 } },
    basis: 'Corruption Altar (I–II); Corruption Instiller → Architect\'s Orb (III+), among the most valued temple currencies.',
  },
  sacrificial_chamber: { byTier: { 1: { loot: 2 }, 2: { loot: 2 }, 3: { loot: 3, currency: 2 }, 4: { loot: 3, currency: 2 } }, basis: 'Rare chests and a unique item; Morphology Mechanism → Vaal Cultivation Orb (III+).' },
  treasure_vault: { byTier: { 1: { loot: 2 } }, basis: 'Valuable chests based on surrounding rooms; +25% rarity.' },
  currency_vault: { byTier: { 1: { currency: 3 } }, basis: 'Rare Treasury Chests with currency.' },
  lineage_gems_vault: { byTier: { 1: { lineage: 3 } }, basis: 'A random Lineage Support gem.' },
  augments_vault: { byTier: { 1: { crafting: 1, loot: 1 } }, basis: 'Endgame rune cache.' },
  tablets_vault: { byTier: { 1: { crafting: 2 } }, basis: 'Corrupted Precursor Machine (tablet corruption).' },
  uniques_vault: { byTier: { 1: { loot: 2 } }, basis: 'A specified unique item.' },
  extraction_chamber: { byTier: { 1: { crafting: 1 } }, basis: 'Extraction Workbench (recover augments).' },
}

/** Weight of each category per farming target. Shown in the UI; ordinal, not prices. */
export const PROFILE_WEIGHTS: Readonly<Record<Exclude<FarmingTarget, 'smithy'>, Record<ValueCategory, number>>> = {
  balanced: { currency: 3, crafting: 2, loot: 2, experience: 1, amplifier: 1, lineage: 2 },
  currency: { currency: 5, crafting: 1, loot: 2, experience: 0, amplifier: 1, lineage: 1 },
  crafting: { currency: 2, crafting: 5, loot: 1, experience: 0, amplifier: 1, lineage: 1 },
  experience: { currency: 1, crafting: 0, loot: 1, experience: 5, amplifier: 1, lineage: 0 },
  lineage_gems: { currency: 1, crafting: 1, loot: 1, experience: 0, amplifier: 0, lineage: 5 },
}

/** DESTAB-5: temple modifiers of the 4th+ copy of a room type are reduced (0.9^(n−3)). */
export const DIMINISHED_CATEGORIES: ReadonlySet<ValueCategory> = new Set(['loot', 'experience', 'amplifier'])

export function levelsFor(roomId: string, tier: number): Levels {
  const row = ROOM_VALUES[roomId]
  if (!row) return {}
  if (row.byTier[tier]) return row.byTier[tier]!
  const tiers = Object.keys(row.byTier).map(Number)
  const nearest = tiers.filter((t) => t <= tier).sort((a, b) => b - a)[0] ?? Math.min(...tiers)
  return row.byTier[nearest] ?? {}
}
