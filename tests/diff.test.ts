import { describe, expect, it } from 'vitest'
import { architectMove, cellContentName, templeChanges } from '../src/domain/diff'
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
})
