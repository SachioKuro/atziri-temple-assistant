import type { TempleState } from '../domain/types'
import { cellIndex, cellLabel, gridNeighbours, OPPOSITE, FOYER_ADJACENT } from '../domain/coords'
import { emptyCell, withCell } from '../domain/state'
import { deriveTemple, type DerivedTemple } from '../engine/derive'
import type { World } from '../graph/connections'

// Strategy points. The first Infuser tier matters more than upgrading III to IV.
// Keep space for a Workshop and a Dynamo, but never count a future upgrade as income.
export const FOYER_PATH_BONUS = 15
const TIER_POINTS = [0, 8, 20, 80, 115]
export const SMITHY_SCALE = 'I 8 · II 20 · III 80 · IV 115 · Workshop space +2 · Dynamo space +3 · Workshop up to +2 · Armoury up to +0.5'

function adjacent(state: TempleState, index: number) {
  const c = state.grid[index]!
  return gridNeighbours(c.x, c.y).map(p => ({ i: cellIndex(p.x, p.y), dir: p.dir }))
}

/** A spare printed exit on a Path facing the Smithy can take a Dynamo. Further
 * routes are evaluated by the normal power engine once the Dynamo exists. */
function hasDynamoSpace(state: TempleState, index: number): boolean {
  for (const { i, dir } of adjacent(state, index)) {
    const path = state.grid[i]!
    if (path.kind !== 'path' || !path.pathExits?.includes(OPPOSITE[dir])) continue
    for (const next of adjacent(state, i)) {
      if (state.grid[next.i]!.kind === 'empty' && path.pathExits.includes(next.dir)) return true
    }
  }
  return false
}

export function smithyNeeds(state: TempleState, d: DerivedTemple, i: number, world: World = 'strict') {
  const workshop = d.graph.adjacency[world][i]!.some(j => state.grid[j]?.roomId === 'golem_works')
  const powered = d.power[world].has(i)
  const space = adjacent(state, i).some(n => state.grid[n.i]!.kind === 'empty')
  return {
    workshop, powered,
    workshopSpace: !workshop && space,
    dynamoSpace: !powered && hasDynamoSpace(state, i),
    tier: d.cells[i]!.tier![world],
  }
}

export function smithyValue(state: TempleState, d: DerivedTemple, world: World) {
  const reach = world === 'strict' ? d.reachStrict : d.reachLenient
  const perCell = new Map<number, number>()
  const entrance = cellIndex(FOYER_ADJACENT.x, FOYER_ADJACENT.y)
  let total = 0
  if (state.grid[entrance]!.kind === 'path') {
    total = FOYER_PATH_BONUS
    perCell.set(entrance, total)
  }
  for (const i of reach) {
    const c = state.grid[i]
    if (!c?.roomId) continue
    let points = 0
    if (c.roomId === 'smithy') {
      const need = smithyNeeds(state, d, i, world)
      points = TIER_POINTS[need.tier]!
      if (need.tier < d.tierCap) {
        if (need.workshopSpace) points += 2
        if (need.dynamoSpace) points += 3
      }
    } else if (c.roomId === 'golem_works' || c.roomId === 'armoury') {
      // Only reward support with space to extend. A Workshop can serve multiple Smithies.
      const free = adjacent(state, i).filter(n => state.grid[n.i]!.kind === 'empty').length
      points = c.roomId === 'golem_works' ? Math.min(free, 2) : free ? 0.5 : 0
    }
    perCell.set(i, points)
    total += points
  }
  return { total, perCell }
}

export function smithyCounts(state: TempleState, d: DerivedTemple) {
  let ready = 0
  let maxed = 0
  state.grid.forEach((c, i) => {
    if (c.roomId !== 'smithy' || !d.reachStrict.has(i)) return
    const tier = d.cells[i]!.tier!.strict
    if (tier >= 3) ready++
    if (tier === 4) maxed++
  })
  return { ready, maxed }
}

// Simulate the loss of each core room only for the progress panel. This measures
// impact if lost, not the chance of loss or whether protection works this patch.
export function protectionHint(state: TempleState, d: DerivedTemple) {
  const before = smithyCounts(state, d)
  if (!before.ready) return null
  let best = { label: '', lost: 0, lostIV: 0 }
  for (const [i, c] of state.grid.entries()) {
    if (!d.reachStrict.has(i) || !['smithy', 'golem_works', 'generator', 'armoury'].includes(c.roomId ?? '')) continue
    const without = withCell(state, emptyCell(c.x, c.y))
    const after = smithyCounts(without, deriveTemple(without))
    const lost = before.ready - after.ready
    const lostIV = before.maxed - after.maxed
    if (lost > best.lost || (lost === best.lost && lostIV > best.lostIV)) {
      best = { label: cellLabel(c.x, c.y), lost, lostIV }
    }
  }
  return best.label ? best : null
}

/** One held Quipolatl at a time. Finish a III before polishing another room to IV. */
export function upgradeHint(state: TempleState, d: DerivedTemple) {
  if (!state.medallions.quipolatl) return null
  for (const tier of [2, 3]) {
    const index = state.grid.findIndex((c, i) => {
      const t = d.cells[i]!.tier
      return c.roomId === 'smithy' && !c.medallion && d.reachStrict.has(i)
        && t?.strict === tier && tier < t.cap && t.lenient === tier && !t.mismatch
    })
    if (index >= 0) return { index, tier }
  }
  return null
}
