import { describe, expect, it } from 'vitest'
import { buildRouteGraph, steinerTree } from '../src/graph/routes'
import { ATZIRI_NODE, FOYER_NODE, buildGraph } from '../src/graph/connections'
import { createEmptyTemple } from '../src/domain/state'
import type { TempleState } from '../src/domain/types'
import { build, idx } from './helpers'

const column = (from: number, to: number, value = 'path:NS') =>
  Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [`E${from + i}`, value]))

function plan(state: TempleState, extra: number[] = []) {
  return steinerTree(buildRouteGraph(state, buildGraph(state)), [FOYER_NODE, ATZIRI_NODE, ...extra])
}

describe('Boss Rush routes (exact Steiner tree)', () => {
  it('empty grid: 9 placements, along the central column E (STRAT-BR-1 tie-break)', () => {
    const p = plan(createEmptyTemple())!
    expect(p.placements).toBe(9)
    expect(p.emptyCells.sort((a, b) => a - b)).toEqual(Object.keys(column(1, 9)).map(idx).sort((a, b) => a - b))
  })

  it("Architect at G7 adds exactly one branch cell (F7)", () => {
    const s = build({ G7: 'architect_chamber' })
    const p = plan(s, [idx('G7')])!
    expect(p.placements).toBe(10)
    expect(p.emptyCells).toContain(idx('F7'))
  })

  it('a finished corridor needs no placements', () => {
    expect(plan(build(column(1, 9)))!.placements).toBe(0)
  })

  it('a gap needs exactly the missing cell', () => {
    const { E5: _gap, ...rest } = column(1, 9)
    const p = plan(build(rest))!
    expect(p.placements).toBe(1)
    expect(p.emptyCells).toEqual([idx('E5')])
  })

  it('a Generator is not traversable: the road detours around it', () => {
    const p = plan(build({ E5: 'generator' }))!
    expect(p.placements).toBe(11)
    expect(p.nodes).not.toContain(idx('E5'))
  })

  it('rooms are traversable only along real links (CONN-4)', () => {
    // Garrison–Armoury link, so the road passes through both rooms to the Path beyond.
    const linked = plan(build({ E1: 'path:NS', E2: 'garrison', E3: 'armoury', E4: 'path:NS' }))!
    expect(linked.placements).toBe(5)
    expect(linked.roomsOnRoute).toBe(2)
    // Garrison–Smithy do not link: the road reaches the Smithy from the side (D1–D3) instead.
    expect(plan(build({ E1: 'path:NS', E2: 'garrison', E3: 'smithy', E4: 'path:NS' }))!.placements).toBe(8)
  })

  it('the road never grows out of a room: a new Path must face a Path (PLACE-2)', () => {
    // Through the Garrison it would be E3–E9 (7), but nothing could be placed at E3: it only faces a room.
    const p = plan(build({ E1: 'path:NS', E2: 'garrison' }))!
    expect(p.placements).toBe(10)
    expect(p.nodes).not.toContain(idx('E2'))
    // A room can still be where the road ends (the Architect, reached by a Path next to him).
    const arch = plan(build({ E1: 'path:NS', E2: 'garrison', G7: 'architect_chamber' }), [idx('G7')])!
    expect(arch.nodes).toContain(idx('G7'))
    expect(arch.nodes).not.toContain(idx('E2'))
  })
})
