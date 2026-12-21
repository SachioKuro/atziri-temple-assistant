import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  ALL_ROOMS,
  CARD_ROOMS,
  DATA_PATCH,
  RESTRICTED_ROOMS,
  findRoomByExactName,
  requireRoom,
  searchRooms,
  tierDef,
} from '../src/domain/catalog'

const root = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url))

describe('data snapshot', () => {
  it('src/data/rooms.0.5.5.json is byte-identical to the knowledge pack (deliberate re-sync required on change)', () => {
    const app = readFileSync(root('src/data/rooms.0.5.5.json'), 'utf8')
    const knowledge = readFileSync(root('Atziri_Temple_Assistant_knowledge/knowledge/rooms.json'), 'utf8')
    expect(app).toBe(knowledge)
  })

  it('is pinned to patch 0.5.5', () => {
    expect(DATA_PATCH).toBe('0.5.5')
  })
})

describe('catalog', () => {
  it('loads 15 rooms + 16 special rooms', () => {
    expect(ALL_ROOMS).toHaveLength(31)
  })

  it('regular Room Cards: 13 regular rooms + Treasure Vault, no conversion-only rooms', () => {
    const ids = CARD_ROOMS.map((r) => r.id)
    expect(ids).toHaveLength(14)
    expect(ids).toContain('treasure_vault')
    expect(ids).not.toContain('legion_barracks')
    expect(ids).not.toContain('transcendent_barracks')
    expect(ids).not.toContain('architect_chamber')
  })

  it('13 restricted reward rooms incl. Royal Access Chamber (CARD-5)', () => {
    expect(RESTRICTED_ROOMS).toHaveLength(13)
    expect(RESTRICTED_ROOMS.map((r) => r.id)).toContain('royal_access_chamber')
  })

  it('TIER-2: Legion and Transcendent Barracks start at tier 2', () => {
    expect(requireRoom('legion_barracks').startsAtTier).toBe(2)
    expect(requireRoom('transcendent_barracks').startsAtTier).toBe(2)
    expect(requireRoom('garrison').startsAtTier).toBe(1)
  })

  it('POWER-2: power tiers come from data (Smithy 1, Synthflesh 1, Transcendent 1, Golem Works 2)', () => {
    expect(requireRoom('smithy').powerTiers).toBe(1)
    expect(requireRoom('synthflesh_lab').powerTiers).toBe(1)
    expect(requireRoom('transcendent_barracks').powerTiers).toBe(1)
    expect(requireRoom('golem_works').powerTiers).toBe(2)
    expect(requireRoom('generator').powerTiers).toBe(0)
  })
})

describe('errata', () => {
  it('DATA-1: Golem Works T4 amplifies Smithies', () => {
    const t4 = tierDef(requireRoom('golem_works'), 4)!
    expect(t4.effects.some((e) => e.includes('Smithies'))).toBe(true)
    expect(requireRoom('golem_works').errata).toContain('DATA-1')
  })

  it("DATA-2: Spymaster T3/T4 do not list Quipolatl's Medallion", () => {
    const spy = requireRoom('spymaster')
    expect(tierDef(spy, 3)!.mayDropMedallions).not.toContain('Quipolatl')
    expect(tierDef(spy, 4)!.mayDropMedallions).not.toContain('Quipolatl')
    expect(tierDef(spy, 1)!.mayDropMedallions).toContain('Quipolatl')
  })

  it('DATA-8: Corruption Chamber raises the chance of monster modifiers on every tier', () => {
    const room = requireRoom('corruption_chamber')
    expect([1, 2, 3, 4].map((t) => tierDef(room, t)!.effects.find((e) => e.includes('chance of Monster Modifiers')))).toEqual(
      [10, 25, 35, 40].map((v) => `Rare Monsters have ${v}% increased chance of Monster Modifiers`),
    )
    expect(tierDef(room, 3)!.effects[0]).toBe('Area contains an additional Corrupted Abomination')
    expect(room.errata).toContain('DATA-8')
  })

  it('DATA-6: Treasure Vault card name is "Sealed Vault"; vault display names are searchable', () => {
    expect(requireRoom('treasure_vault').cardName).toBe('Sealed Vault')
    expect(findRoomByExactName("Kishara's Vault")?.id).toBe('currency_vault')
  })

  it('DATA-7: restricted rooms carry their in-game tier-1 names and texts; card names stay as they were', () => {
    expect(tierDef(requireRoom('lineage_gems_vault'), 1)!.name).toBe('Vault of Reverence')
    expect(tierDef(requireRoom('uniques_vault'), 1)!.name).toBe('Ancient Reliquary Vault')
    expect(tierDef(requireRoom('royal_access_chamber'), 1)!.name).toBeNull()
    expect(tierDef(requireRoom('royal_access_chamber'), 1)!.effects).toContain("Completion unlocks access to Atziri's Chamber")
    expect(tierDef(requireRoom('terraforming_swamp'), 1)!.effects[0]).toBe('Area also counts as a Swamp Area')
    expect(requireRoom('uniques_vault').cardName).toBe('Uniques Vault')
  })
})

describe('CARD-3: in-game card names (tier-1 names)', () => {
  it.each([
    ['alchemy_lab', 'Chamber of Souls'],
    ['synthflesh_lab', 'Prosthetic Research'],
    ['thaumaturge', "Thaumaturge's Laboratory"],
    ['garrison', 'Guardhouse'],
    ['smithy', 'Bronzeworks'],
    ['generator', 'Dynamo'],
  ])('%s → %s', (id, name) => {
    expect(requireRoom(id).cardName).toBe(name)
    expect(findRoomByExactName(name)?.id).toBe(id)
  })

  it('test 19: an unknown name never maps to a similar room', () => {
    expect(findRoomByExactName('Chamber of Soul')).toBeUndefined()
    expect(findRoomByExactName('Garison')).toBeUndefined()
  })

  it('search matches tier names case-insensitively', () => {
    expect(searchRooms('golden forge').map((r) => r.id)).toEqual(['smithy'])
  })
})
