import type { Cell, TempleState } from '../domain/types'
import { ATZIRI_ADJACENT, CELL_COUNT, FOYER_ADJACENT, cellIndex, gridNeighbours } from '../domain/coords'
import { getRoom } from '../domain/catalog'
import { ATZIRI_NODE, FOYER_NODE, type Graph, linkState } from './connections'

/**
 * Route planning for Boss Rush (docs/architecture.md §6.7).
 *
 * Node weight = what it costs to use a node in the final route:
 *   empty cell 1 (one placement, assuming a suitable Path card)  ·  existing Path 0
 *   existing room 0.005 (traversable, CONN-10, but the guides keep the road Path-only — STRAT-BR-1)
 *   Restricted room 0.01 · Architect's Chamber 0.02 (passing through means fighting him)
 *   Generator: not traversable (links only through facing Paths — CONN-3/5)
 * plus 1e-6·|x−4| so that, among equal routes, the central corridor wins (STRAT-BR-1).
 * The fractional parts can never add up to a whole placement, so the tree always minimises
 * placements first. Moves between two built cells must be real links (CONN-*).
 *
 * The road grows outward from the Foyer, and a new Path must face a Path or the Foyer (PLACE-2):
 * it can lead into a room (CONN-2) but never grow out of one. So the tree is an arborescence
 * rooted at the Foyer, and a room is never the parent of an empty cell.
 */

export const ROUTE_NODES = CELL_COUNT + 2
const INF = 1e9

export interface RouteGraph {
  weight: Float64Array
  /** parents[u]: the nodes the road may come from when it reaches u. */
  parents: number[][]
}

function cellWeight(c: Cell): number {
  const central = Math.abs(c.x - 4) * 1e-6
  if (c.kind === 'empty') return 1 + central
  if (c.kind === 'path') return central
  if (c.roomId === 'generator') return INF
  if (c.roomId === 'architect_chamber') return 0.02 + central
  if (getRoom(c.roomId)?.roomClass === 'restricted') return 0.01 + central
  return 0.005 + central
}

/** Can the road run on from `a` (the Foyer side) to its neighbour `b`? */
function canGrow(graph: Graph, a: Cell, b: Cell): boolean {
  if (a.roomId === 'generator' || b.roomId === 'generator') return false
  // A new Path needs a Path (or a new Path) behind it — never only a room (PLACE-2).
  if (b.kind === 'empty') return a.kind === 'empty' || a.kind === 'path'
  // A new Path links to any adjacent Path or room (CONN-1/2).
  if (a.kind === 'empty') return true
  return linkState(graph, cellIndex(a.x, a.y), cellIndex(b.x, b.y)) === 'strict'
}

export function buildRouteGraph(state: TempleState, graph: Graph): RouteGraph {
  const weight = new Float64Array(ROUTE_NODES)
  const parents: number[][] = Array.from({ length: ROUTE_NODES }, () => [])
  state.grid.forEach((c, i) => (weight[i] = cellWeight(c)))
  weight[FOYER_NODE] = 0
  weight[ATZIRI_NODE] = 0
  for (const a of state.grid) {
    for (const nb of gridNeighbours(a.x, a.y)) {
      const b = state.grid[cellIndex(nb.x, nb.y)]!
      if (canGrow(graph, a, b)) parents[cellIndex(b.x, b.y)]!.push(cellIndex(a.x, a.y))
    }
  }
  const f = cellIndex(FOYER_ADJACENT.x, FOYER_ADJACENT.y)
  if (state.grid[f]!.kind === 'empty' || linkState(graph, FOYER_NODE, f) === 'strict') parents[f]!.push(FOYER_NODE)
  const z = cellIndex(ATZIRI_ADJACENT.x, ATZIRI_ADJACENT.y)
  if (state.grid[z]!.kind === 'empty' || linkState(graph, ATZIRI_NODE, z) === 'strict') parents[ATZIRI_NODE]!.push(z)
  return { weight, parents }
}

export interface RoutePlan {
  /** Weighted tree cost (placements + tie-break fractions). */
  cost: number
  /** Empty cells the route still needs (each = one placement). */
  placements: number
  /** Existing rooms the route passes through. */
  roomsOnRoute: number
  /** Every node of the tree (cells and virtual Foyer/Atziri nodes). */
  nodes: number[]
  /** Empty cells of the tree, in no particular order. */
  emptyCells: number[]
}

/**
 * Dijkstra over node weights with pre-seeded labels (O(n²), n = 83): a tree rooted at u grows a new
 * root v above it when the road may come to u from v; `how[v] = u` records the child.
 */
function relax(rg: RouteGraph, dist: Float64Array, how: Int32Array) {
  const done = new Uint8Array(ROUTE_NODES)
  for (;;) {
    let u = -1
    let best = INF
    for (let i = 0; i < ROUTE_NODES; i++) {
      if (!done[i] && dist[i]! < best) {
        best = dist[i]!
        u = i
      }
    }
    if (u < 0) return
    done[u] = 1
    for (const v of rg.parents[u]!) {
      if (done[v]) continue
      const w = rg.weight[v]!
      if (w >= INF) continue
      const nd = best + w
      if (nd < dist[v]! - 1e-12) {
        dist[v] = nd
        how[v] = u
      }
    }
  }
}

const BASE = -1
const NONE = -2

/**
 * Exact node-weighted Steiner tree (Dreyfus–Wagner) for ≤ 5 terminals, grown from the Foyer when it
 * is one of them (an arborescence along `parents`). Returns null when the terminals cannot be
 * connected at all.
 */
export function steinerTree(rg: RouteGraph, terminals: readonly number[]): RoutePlan | null {
  const ts = Array.from(new Set(terminals))
  const k = ts.length
  if (k === 0) return { cost: 0, placements: 0, roomsOnRoute: 0, nodes: [], emptyCells: [] }
  if (ts.some((t) => rg.weight[t]! >= INF)) return null
  const full = (1 << k) - 1
  const dp: Float64Array[] = []
  const how: Int32Array[] = []
  for (let m = 0; m <= full; m++) {
    dp.push(new Float64Array(ROUTE_NODES).fill(INF))
    how.push(new Int32Array(ROUTE_NODES).fill(NONE))
  }
  ts.forEach((t, i) => {
    dp[1 << i]![t] = rg.weight[t]!
    how[1 << i]![t] = BASE
  })
  for (let mask = 1; mask <= full; mask++) {
    const d = dp[mask]!
    const h = how[mask]!
    if ((mask & (mask - 1)) !== 0) {
      for (let sub = (mask - 1) & mask; sub > 0; sub = (sub - 1) & mask) {
        if (sub < (mask ^ sub)) continue // each split once
        const a = dp[sub]!
        const b = dp[mask ^ sub]!
        for (let v = 0; v < ROUTE_NODES; v++) {
          const val = a[v]! + b[v]! - rg.weight[v]!
          if (val < d[v]! - 1e-12) {
            d[v] = val
            h[v] = -(sub + 3)
          }
        }
      }
    }
    relax(rg, d, h)
  }

  let root = -1
  let best = INF
  if (ts.includes(FOYER_NODE)) {
    root = FOYER_NODE
    best = dp[full]![FOYER_NODE]!
  } else {
    for (let v = 0; v < ROUTE_NODES; v++) {
      if (dp[full]![v]! < best) {
        best = dp[full]![v]!
        root = v
      }
    }
  }
  if (root < 0 || best >= INF / 2) return null

  const nodes = new Set<number>()
  const stack: Array<[number, number]> = [[full, root]]
  while (stack.length > 0) {
    const [mask, v] = stack.pop()!
    nodes.add(v)
    const h = how[mask]![v]!
    if (h === BASE || h === NONE) continue
    if (h >= 0) stack.push([mask, h])
    else {
      const sub = -h - 3
      stack.push([sub, v], [mask ^ sub, v])
    }
  }
  const list = [...nodes]
  const emptyCells = list.filter((n) => n < CELL_COUNT && rg.weight[n]! >= 1 && rg.weight[n]! < INF)
  const roomsOnRoute = list.filter((n) => n < CELL_COUNT && rg.weight[n]! > 0.004 && rg.weight[n]! < 1).length
  return { cost: best, placements: emptyCells.length, roomsOnRoute, nodes: list, emptyCells }
}
