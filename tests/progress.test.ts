import { describe, expect, it } from 'vitest'
import { bossContext } from '../src/optimizer/bossRush'
import { RAC, bossProgress } from '../src/optimizer/progress'
import { createInitialState, reducer } from '../src/state/store'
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
const fullRoad = { ...road, E6: 'path:NS', E7: 'path:NESW', E8: 'path:NS', E9: 'path:NS' }
const unlocked = (s: TempleState): TempleState => ({ ...s, progression: { ...s.progression, royalAccessUnlocked: true } })

describe('Boss Rush progress (STRAT-BR-6, PROG-1..5)', () => {
  it('no Architect on the grid: build the road, and mark him too', () => {
    const p = progressOf(build(road))
    expect(states(build(road))).toEqual(['road:current', 'architect:todo', 'rac:todo', 'atziri:todo'])
    expect(p.steps[0]!.status).toBe('4 tiles to go')
    expect(p.steps[1]!.status).toBe('not marked')
    expect(p.actions.map((a) => a.action)).toEqual(['mark_architect', 'killed_architect'])
    expect(states(build(fullRoad))).toEqual(['road:done', 'architect:current', 'rac:todo', 'atziri:todo'])
  })

  it('the road to Atziri comes first; the Architect waits until it is built', () => {
    const early = progressOf(build({ ...road, G7: 'architect_chamber' }))
    expect(early.steps.map((s) => `${s.id}:${s.state}:${s.status}`)).toEqual(['road:current:4 tiles to go', 'architect:todo:+1 tile', 'rac:todo:his reward', 'atziri:todo:final fight'])
    expect(early.now).toContain('road to Atziri first')
    expect(early.actions).toEqual([{ action: 'killed_architect', label: '✓ Got Royal Access', primary: false }])
    // Linked to him already, but the road is unfinished: still not the time to kill him.
    const linked = progressOf(build({ ...road, E6: 'path:NS', E7: 'path:NESW', F7: 'path:EW', G7: 'architect_chamber' }))
    expect(linked.steps[1]!.status).toBe('way open')
    expect(linked.actions[0]!.primary).toBe(false)
    // Road built: link him, then kill him.
    const built = progressOf(build({ ...fullRoad, G7: 'architect_chamber' }))
    expect(built.steps.map((s) => `${s.id}:${s.state}`)).toEqual(['road:done', 'architect:current', 'rac:todo', 'atziri:todo'])
    expect(built.now).toContain('link the Architect: 1 tile more')
    const open = progressOf({ ...build({ ...fullRoad, F7: 'path:EW', G7: 'architect_chamber' }), templeAreaLevel: 75 })
    expect(open.now).toContain('linked to the Foyer')
    expect(open.actions[0]!.primary).toBe(true)
  })

  it('he stands on the road: kill him on the way', () => {
    // The road runs E6 → his chamber (E7) → E8; going around him would cost more placements.
    const p = progressOf({ ...build({ ...road, E6: 'path:NS', E7: 'architect_chamber', E8: 'path:NS' }), templeAreaLevel: 75 })
    expect(p.steps[1]!.status).toBe('way open')
    expect(p.now).toContain('He stands on the road')
    expect(p.actions[0]!.primary).toBe(true)
  })

  it('low temple level is a warning: no Royal Access Chamber below 75 (CARD-6)', () => {
    expect(progressOf({ ...build({ ...road, G7: 'architect_chamber' }), templeAreaLevel: 70 }).warn).toContain('CARD-6')
  })

  it('Architect killed: add the card, mark the offered tiles, then place it', () => {
    const s = unlocked(build({ ...road, G7: 'architect_chamber' }))
    expect(states(s)).toEqual(['road:todo', 'architect:done', 'rac:current', 'atziri:todo'])
    expect(progressOf(s).actions[0]!.action).toBe('add_rac')
    const withCard = { ...s, cards: ['royal_access_chamber'] }
    expect(progressOf(withCard).actions[0]!.action).toBe('mark_slots')
    const slotted = build({ B8: 'slot' }, withCard)
    expect(progressOf(slotted).actions[0]!.action).toBe('select_rac')
  })

  it('Royal Access Chamber placed: tiles to link it with Atziri; completed → only Atziri is left', () => {
    const placed = build({ B8: 'royal_access_chamber' }, unlocked(build(road)))
    const p = progressOf(placed)
    expect(states(placed)).toEqual(['road:todo', 'architect:done', 'rac:current', 'atziri:todo'])
    expect(p.steps[2]!.status).toMatch(/^link: \d+ tiles$/)
    expect(p.now).toContain('PROG-4')
    expect(p.actions).toEqual([])
    const done = withCell(placed, { ...placed.grid[idx('B8')]!, completed: true })
    expect(states(done)).toEqual(['road:current', 'architect:done', 'rac:done', 'atziri:todo'])
    expect(progressOf(done).steps[0]!.status).toBe('4 tiles to go')
    const ready = build(fullRoad, done)
    expect(states(ready)).toEqual(['road:done', 'architect:done', 'rac:done', 'atziri:current'])
    expect(progressOf(ready).now).toContain('go fight her')
    expect(progressOf(ready).actions.map((a) => a.action)).toEqual(['killed_atziri'])
  })

  it('all linked: start the next cycle after fighting Atziri and leaving (PROG-4, PROG-1)', () => {
    const linked = build({ ...fullRoad, D8: 'path:EW', C8: 'path:EW', B8: 'royal_access_chamber', G7: 'architect_chamber' }, unlocked(build({})))
    const p = progressOf(linked)
    expect(p.steps[2]!.status).toBe('linked')
    expect(p.actions).toEqual([{ action: 'killed_atziri', label: '✓ Killed Atziri and left — next cycle', primary: true }])
    const s1 = reducer(createInitialState(linked), { type: 'temple/nextCycle' })
    expect(states(s1.temple)).toEqual(['road:done', 'architect:current', 'rac:todo', 'atziri:todo'])
    expect(s1.temple.grid.some((c) => c.roomId === RAC)).toBe(false)
    expect(s1.history.past).toHaveLength(1)
  })

  it('Royal Access linked while Atziri is not: a warning — it burns when you leave (PROG-4)', () => {
    const early = build({ ...road, D5: 'path:EW', C5: 'royal_access_chamber' }, unlocked(build({})))
    expect(progressOf(early).warn).toContain('burns when you leave')
    expect(progressOf(build({ ...road, C5: 'royal_access_chamber' }, unlocked(build({})))).warn).toBeUndefined()
  })
})
