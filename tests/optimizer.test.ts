import { describe, expect, it } from 'vitest'
import { recommendCard, recommendHand } from '../src/optimizer/recommend'
import { checkPlacement, placementContext } from '../src/placement/legality'
import { parseCard } from '../src/domain/cards'
import { createEmptyTemple, withCell } from '../src/domain/state'
import type { TempleState } from '../src/domain/types'
import { bossContext } from '../src/optimizer/bossRush'
import { versionChecked } from '../src/domain/catalog'
import { at, build, idx } from './helpers'

const column = (from: number, to: number, value = 'path:NS') =>
  Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [`E${from + i}`, value]))

const farming = (s: TempleState, target: TempleState['farmingTarget'] = 'balanced'): TempleState => ({ ...s, objective: 'farming', farmingTarget: target })
const cellOf = (r: ReturnType<typeof recommendCard>) => (r?.best ? { x: r.best.x, y: r.best.y } : null)

describe('Boss Rush (test 15: progression first)', () => {
  it('empty grid: the first Path goes to E1 and the road shrinks 9 → 8', () => {
    const r = recommendCard(createEmptyTemple(), 'path:NS')!
    expect(cellOf(r)).toEqual(at('E1'))
    expect(r.best!.beneficial).toBe(true)
    expect(r.best!.reasons[0]).toContain('9 → 8')
    expect(r.confidence).toBe('high')
  })

  it('a cross Path extends the road (E6) instead of branching sideways', () => {
    const r = recommendCard(build(column(1, 5)), 'path:NESW')!
    expect(cellOf(r)).toEqual(at('E6'))
    expect(r.alternatives.every((a) => a.keys[1]! < r.best!.keys[1]!)).toBe(true)
  })

  it('with the Architect marked, the road still grows along the corridor', () => {
    const r = recommendCard(build({ ...column(1, 5), G7: 'architect_chamber' }), 'path:NESW')!
    expect(cellOf(r)).toEqual(at('E6'))
    expect(r.route!.placements).toBe(5) // E6–E9 + F7
  })

  it('a room is kept off the road and used as padding (STRAT-BR-1/2), with medium confidence', () => {
    const r = recommendCard(build(column(1, 5)), 'garrison')!
    expect(r.best!.x).not.toBe(4)
    expect(r.best!.reasons.join(' ')).toContain('padding')
    expect(r.confidence).toBe('medium')
    // The on-road option exists but ranks below and carries a risk (test 21).
    const onRoad = [r.best!, ...r.alternatives].find((c) => c.x === 4)
    if (onRoad) expect(onRoad.risks.join(' ')).toContain('main road')
  })

  it('the road to Atziri comes before the Architect (STRAT-BR-6)', () => {
    // Road E1–E5; Atziri needs E6–E9; the Architect at A5 needs D5, C5, B5 on top.
    const r = recommendCard(build({ ...column(1, 5), A5: 'architect_chamber' }), 'path:NESW')!
    expect(cellOf(r)).toEqual(at('E6'))
    expect(r.best!.summary).toBe('Road 4 → 3')
    expect(r.route).toMatchObject({ placements: 7, toAtziri: 4 })
    const d5 = r.alternatives.find((a) => a.x === at('D5').x && a.y === at('D5').y)!
    expect(d5.summary).toBe('Architect 3 → 2')
    expect(d5.reasons.join(' ')).toContain('Finish the road to Atziri first')
    expect(d5.tags.map((t) => t.text)).toContain('Architect early')
  })

  it('Royal Access is linked last: a Path that links it before Atziri is held back (PROG-4)', () => {
    const s = build({ ...column(1, 5), C5: 'royal_access_chamber' })
    expect(bossContext(s).phase).toBe('connect_rac')
    const r = recommendCard(s, 'path:EW')!
    expect(cellOf(r)).not.toEqual(at('D5'))
    expect(r.best!.beneficial).toBe(false)
    expect(r.heldBack).toMatchObject({ ...at('D5'), summary: 'Royal Access too early', beneficial: false })
    expect(r.heldBack!.risks.join(' ')).toContain('burns when you leave')
    // Atziri linked: now it is the last tile.
    const r2 = recommendCard(build({ ...column(1, 9), C5: 'royal_access_chamber' }), 'path:EW')!
    expect(cellOf(r2)).toEqual(at('D5'))
    expect(r2.best!.beneficial).toBe(true)
    expect(r2.heldBack).toBeUndefined()
  })

  it('once the road is built, his branch is next', () => {
    const r = recommendCard(build({ ...column(1, 9), A5: 'architect_chamber' }), 'path:NESW')!
    expect(cellOf(r)).toEqual(at('D5'))
    expect(r.best!.summary).toBe('Architect 3 → 2')
    expect(r.route).toMatchObject({ placements: 3, toAtziri: 0 })
  })

  it('only modifiers that strengthen monsters are flagged — item rarity from monsters is not', () => {
    const s = build(column(1, 5))
    expect(recommendCard(s, 'alchemy_lab')!.best!.risks.join(' ')).not.toContain('tougher')
    expect(recommendCard(s, 'synthflesh_lab')!.best!.risks.join(' ')).not.toContain('tougher')
    expect(recommendCard(s, 'garrison')!.best!.risks.join(' ')).toContain('tougher')
    expect(recommendCard(s, 'armoury')!.best!.risks.join(' ')).toContain('tougher')
    expect(recommendCard(s, 'corruption_chamber')!.best!.risks.join(' ')).toContain('chance of Monster Modifiers')
  })

  it('Royal Access Chamber goes to the offered tile that is cheapest to link', () => {
    const s = { ...build({ ...column(1, 9), A5: 'slot', B8: 'slot' }), progression: { royalAccessUnlocked: true, royalAccessPlaced: false, royalAccessCompleted: false, atziriUnlocked: false } }
    const r = recommendCard(s, 'royal_access_chamber')!
    expect(cellOf(r)).toEqual(at('B8'))
    expect(r.best!.risks.join(' ')).toContain('PROG-4')
  })

  it('phases follow the game: Architect → place the RAC → link RAC + Atziri → Atziri (PROG-1..4)', () => {
    const arch = build({ ...column(1, 5), G7: 'architect_chamber', B8: 'slot' })
    expect(bossContext(arch).phase).toBe('get_key')
    const unlocked = { ...arch, progression: { ...arch.progression, royalAccessUnlocked: true } }
    expect(bossContext(unlocked).phase).toBe('place_rac')
    const placed = build({ B8: 'royal_access_chamber' }, unlocked)
    const linking = bossContext(placed)
    expect(linking.phase).toBe('connect_rac')
    expect(linking.terminals).toContain(idx('B8'))
    // Completed on its tile (Cell panel) is enough — the progression box need not be ticked too.
    expect(bossContext(withCell(placed, { ...placed.grid[idx('B8')]!, completed: true })).phase).toBe('reach_atziri')
  })

  it('phase advice: missing Architect and low temple level are reported', () => {
    expect(recommendCard(createEmptyTemple(), 'path:NS')!.advice.join(' ')).toContain('Mark the Architect')
    const low = { ...build({ G7: 'architect_chamber' }), templeAreaLevel: 70 }
    expect(recommendCard(low, 'path:NS')!.advice.join(' ')).toContain('will NOT offer')
  })

  it('which card first: the road-extending Path is starred over a room', () => {
    const s = { ...build(column(1, 5)), cards: ['garrison', 'path:NESW'] }
    const hints = recommendHand(s)
    expect(hints[1]!.star).toBe(true)
    expect(hints[1]!.cell).toBe('E6')
    expect(hints[0]!.star).toBe(false)
  })
})

describe('Farming (test 16)', () => {
  // E1–E3 road, Alchemy Lab at F1 next to the Foyer-side Path.
  const base = build({ ...column(1, 3), F1: 'alchemy_lab' })

  it('Thaumaturge goes next to the Alchemy Lab to upgrade it (TIER-4)', () => {
    const r = recommendCard(farming(base), 'thaumaturge')!
    expect(cellOf(r)).toEqual(at('F2'))
    expect(r.best!.effects.join(' ')).toContain('Alchemy Lab at F1: tier I → II')
  })

  it('test 24: the same card ranks differently under Boss Rush', () => {
    const boss = recommendCard(base, 'thaumaturge')!
    const farm = recommendCard(farming(base), 'thaumaturge')!
    expect(cellOf(boss)).not.toEqual(cellOf(farm))
    expect(boss.best!.risks.join(' ')).not.toContain('loop')
  })

  it('a Generator is placed where it verifiably powers the Smithy (POWER-*)', () => {
    const s = farming(build({ E1: 'path:NSW', E2: 'path:NSW', E3: 'path:NS', E4: 'path:NESW', E5: 'path:NS', D2: 'smithy' }))
    const r = recommendCard(s, 'generator')!
    expect(cellOf(r)).toEqual(at('D1'))
    expect(r.best!.effects.join(' ')).toContain('Smithy at D2: tier I → II')
    // Cells that only power it in the unverified world rank lower and say so.
    const maybe = r.alternatives.find((a) => a.risks.some((x) => x.includes('unverified')))
    expect(maybe).toBeDefined()
  })

  it('confidence is at most medium: the value model is ordinal, not prices', () => {
    expect(recommendCard(farming(base), 'thaumaturge')!.confidence).toBe('medium')
  })
})

describe('recommendation quality (tests 21–23)', () => {
  const s = build(column(1, 5))

  it('test 21: every evaluated cell carries at least one reason', () => {
    const r = recommendCard(s, 'garrison')!
    for (const c of [r.best!, ...r.alternatives]) expect(c.reasons.length).toBeGreaterThan(0)
  })

  it('test 22: alternatives are strict-legal placements', () => {
    const r = recommendCard(s, 'path:NESW')!
    const ctx = placementContext(s)
    for (const c of [r.best!, ...r.alternatives]) expect(checkPlacement(ctx, parseCard('path:NESW')!, c.x, c.y).strict.legal).toBe(true)
  })

  it('test 23: never labelled optimal', () => {
    const r = recommendCard(s, 'path:NESW')!
    expect(r.label).not.toMatch(/optimal/i)
    expect(r.label).toContain('verified legal cell')
  })

  it('test 20: a game version the rules are not checked for drops confidence to low', () => {
    expect(recommendCard({ ...createEmptyTemple(), gameVersion: '0.4.0' }, 'path:NS')!.confidence).toBe('low')
    expect(recommendCard({ ...createEmptyTemple(), gameVersion: '1.1' }, 'path:NS')!.confidence).toBe('low')
  })

  it('1.0 is checked: its game files match the data (any 1.0 hotfix counts)', () => {
    expect(createEmptyTemple().gameVersion).toBe('1.0')
    for (const v of ['1.0', '1.0.0', '1.0.0c', '0.5.5']) expect(recommendCard({ ...createEmptyTemple(), gameVersion: v }, 'path:NS')!.confidence).toBe('high')
    expect(versionChecked('1.05')).toBe(false)
  })

  it('unknown cards yield no recommendation (test 19)', () => {
    expect(recommendCard(s, 'garison')).toBeNull()
  })

  it('no verified cell → honest headline, low confidence', () => {
    const r = recommendCard(createEmptyTemple(), 'path:EW')!
    expect(r.best).toBeNull()
    expect(r.headline).toContain('No verified legal cell')
    expect(r.confidence).toBe('low')
  })
})
