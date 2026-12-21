import { describe, expect, it } from 'vitest'
import { bossContext } from '../src/optimizer/bossRush'
import { bossProgress } from '../src/optimizer/progress'
import { deriveTemple } from '../src/engine/derive'
import { withCell } from '../src/domain/state'
import type { TempleState } from '../src/domain/types'
import { build, idx } from './helpers'

const progressOf = (s: TempleState) => {
  const derived = deriveTemple(s)
  return bossProgress(s, bossContext(s, derived), derived)
}
const states = (s: TempleState) => progressOf(s).steps.map((x) => `${x.id}:${x.state}`)
const road = { E1: 'path:NS', E2: 'path:NS', E3: 'path:NS', E4: 'path:NS', E5: 'path:NS' }
const unlocked = (s: TempleState): TempleState => ({ ...s, progression: { ...s.progression, royalAccessUnlocked: true } })

describe('Boss Rush progress (PROG-1..5)', () => {
  it('no Architect on the grid: mark him first, or say he is already killed', () => {
    const p = progressOf(build(road))
    expect(states(build(road))).toEqual(['architect:current', 'rac:todo', 'atziri:todo'])
    expect(p.steps[0]!.status).toBe('not marked')
    expect(p.actions.map((a) => a.action)).toEqual(['mark_architect', 'killed_architect'])
  })

  it('Architect marked: tiles to him, then "killed him" becomes the main action', () => {
    const far = progressOf(build({ ...road, G7: 'architect_chamber' }))
    expect(far.steps[0]!.status).toBe('3 tiles away') // E6, E7, F7
    expect(far.actions).toEqual([{ action: 'killed_architect', label: '✓ Killed him', primary: false }])
    const open = progressOf(build({ ...road, E6: 'path:NS', E7: 'path:NESW', F7: 'path:EW', G7: 'architect_chamber' }))
    expect(open.steps[0]!.status).toBe('way open')
    expect(open.actions[0]!.primary).toBe(true)
  })

  it('low temple level is a warning: no Royal Access Chamber below 75 (CARD-6)', () => {
    expect(progressOf({ ...build({ ...road, G7: 'architect_chamber' }), templeAreaLevel: 70 }).warn).toContain('CARD-6')
  })

  it('Architect killed: add the card, mark the offered tiles, then place it', () => {
    const s = unlocked(build({ ...road, G7: 'architect_chamber' }))
    expect(states(s)).toEqual(['architect:done', 'rac:current', 'atziri:todo'])
    expect(progressOf(s).actions[0]!.action).toBe('add_rac')
    const withCard = { ...s, cards: ['royal_access_chamber'] }
    expect(progressOf(withCard).actions[0]!.action).toBe('mark_slots')
    const slotted = build({ B8: 'slot' }, withCard)
    expect(progressOf(slotted).actions[0]!.action).toBe('select_rac')
  })

  it('Royal Access Chamber placed: tiles to link it with Atziri; completed → only Atziri is left', () => {
    const placed = build({ B8: 'royal_access_chamber' }, unlocked(build(road)))
    const p = progressOf(placed)
    expect(states(placed)).toEqual(['architect:done', 'rac:current', 'atziri:todo'])
    expect(p.steps[1]!.status).toMatch(/^link: \d+ tiles$/)
    expect(p.now).toContain('PROG-4')
    const done = withCell(placed, { ...placed.grid[idx('B8')]!, completed: true })
    expect(states(done)).toEqual(['architect:done', 'rac:done', 'atziri:current'])
    expect(progressOf(done).steps[2]!.status).toBe('4 tiles away')
  })
})
