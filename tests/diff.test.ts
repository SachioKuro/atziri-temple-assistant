import { describe, expect, it } from 'vitest'
import { architectMove, cellContentName, racSpent, templeChanges } from '../src/domain/diff'
import { nextCycle } from '../src/domain/state'
import { build } from './helpers'

describe('temple changes between two screenshots (after a run)', () => {
  const before = build({ E1: 'path:NS', E2: 'path:NESW', F2: 'garrison', D2: 'smithy', G7: 'architect_chamber' })

  it('lists tiles that are gone, new and different', () => {
    const after = build({ E1: 'path:NS', E2: 'path:NESW', D2: 'golem_works', E3: 'path:NS', C6: 'architect_chamber' })
    const ch = templeChanges(before, after)
    expect(ch.gone.map((c) => `${c.at} ${cellContentName(c.before)}`)).toEqual(["G7 Architect's Chamber", 'F2 Garrison'])
    expect(ch.added.map((c) => c.at).sort()).toEqual(['C6', 'E3'])
    expect(ch.changed.map((c) => `${c.at} ${cellContentName(c.before)} → ${cellContentName(c.after)}`)).toEqual(['D2 Smithy → Golem Works'])
  })

  it('a Path whose shape the screenshot could not read is not a change', () => {
    expect(templeChanges(before, build({ E1: 'path:?', E2: 'path:NESW', F2: 'garrison', D2: 'smithy', G7: 'architect_chamber' }))).toEqual({ gone: [], added: [], changed: [] })
  })

  it("the Architect's Chamber on another cell is reported (it moves after he is killed, GRID-7)", () => {
    expect(architectMove(before, build({ C6: 'architect_chamber' }))).toEqual({ from: 'G7', to: 'C6' })
    expect(architectMove(before, before)).toBeNull()
    expect(architectMove(before, build({}))).toBeNull()
  })

  it('the Royal Access Chamber gone after a run means the next cycle (PROG-4)', () => {
    const placed = build({ E1: 'path:NS', B8: 'royal_access_chamber' })
    expect(racSpent(placed, build({ E1: 'path:NS' }))).toBe(true)
    expect(racSpent(placed, placed)).toBe(false)
    // Completed (the door opened) and gone from the grid too.
    const done = { ...build({ E1: 'path:NS' }), progression: { ...placed.progression, royalAccessCompleted: true } }
    expect(racSpent(done, build({ E1: 'path:NS' }))).toBe(true)
    // Never had one: nothing to start over.
    expect(racSpent(before, build({ E1: 'path:NS' }))).toBe(false)
  })

  it('next cycle: progress starts over, the chamber, its card and the offered tiles go (PROG-4, PLACE-7)', () => {
    const t = {
      ...build({ E1: 'path:NS', B8: 'royal_access_chamber', A5: 'slot', G7: 'architect_chamber' }),
      cards: ['path:NS', 'royal_access_chamber'],
      progression: { royalAccessUnlocked: true, royalAccessPlaced: true, royalAccessCompleted: true, atziriUnlocked: true },
    }
    const n = nextCycle(t)
    expect(n.progression).toEqual({ royalAccessUnlocked: false, royalAccessPlaced: false, royalAccessCompleted: false, atziriUnlocked: false })
    expect(n.grid.some((c) => c.roomId === 'royal_access_chamber' || c.restrictedSlot)).toBe(false)
    expect(n.cards).toEqual(['path:NS'])
    expect(n.grid.filter((c) => c.kind !== 'empty').map((c) => c.roomId ?? c.kind)).toEqual(['architect_chamber', 'path'])
  })
})
