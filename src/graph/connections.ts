import type { Cell, Dir, TempleState } from '../domain/types'
import { ATZIRI_ADJACENT, CELL_COUNT, FOYER_ADJACENT, GRID_SIZE, OPPOSITE, cellIndex, gridNeighbours } from '../domain/coords'
import { getRoom } from '../domain/catalog'
import { CAPPED_LINKS, interacts } from '../data/interactions'
import type { RuleId } from '../data/rules'

/** Virtual graph nodes outside the 81 cells. */
export const FOYER_NODE = CELL_COUNT
export const ATZIRI_NODE = CELL_COUNT + 1

export interface Edge {
  a: number
  b: number
  rule: RuleId
  /** Exists in the strict world; every listed edge exists in the lenient world. */
  strict: boolean
}

export type World = 'strict' | 'lenient'

export function edgeKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`
}

function isGenerator(c: Cell): boolean {
  return c.roomId === 'generator'
}

function isRoomish(c: Cell): boolean {
  return c.kind === 'room' || c.kind === 'special'
}

function countAdjacent(state: TempleState, c: Cell, roomId: string): number {
  return gridNeighbours(c.x, c.y).filter((n) => state.grid[cellIndex(n.x, n.y)]!.roomId === roomId).length
}

/** CONN-7: is this room–room link one of the order-dependent "second upgrader" cases? */
function cappedAmbiguous(state: TempleState, a: Cell, b: Cell): boolean {
  for (const [target, source] of [
    [a, b],
    [b, a],
  ] as const) {
    const cap = CAPPED_LINKS.find((l) => l.target === target.roomId && l.source === source.roomId)
    if (cap && countAdjacent(state, target, cap.source) > cap.max) return true
  }
  return false
}

/** Link between two adjacent non-empty cells; `dir` points from `a` to `b`. Null = no link in either world. */
export function linkBetween(state: TempleState, a: Cell, b: Cell, dir: Dir): Omit<Edge, 'a' | 'b'> | null {
  if (a.kind === 'empty' || b.kind === 'empty') return null

  if (a.kind === 'path' && b.kind === 'path') return { rule: 'CONN-1', strict: true }

  if (a.kind === 'path' || b.kind === 'path') {
    const path = a.kind === 'path' ? a : b
    const room = a.kind === 'path' ? b : a
    const toRoom: Dir = a.kind === 'path' ? dir : OPPOSITE[dir]
    if (isGenerator(room)) {
      if (!path.pathExits) return { rule: 'CONN-3', strict: false }
      return path.pathExits.includes(toRoom) ? { rule: 'CONN-3', strict: true } : null
    }
    return { rule: 'CONN-2', strict: true }
  }

  // Both are rooms.
  if (a.roomId === 'architect_chamber' || b.roomId === 'architect_chamber') {
    const other = a.roomId === 'architect_chamber' ? b : a
    return { rule: 'GRID-8', strict: !isGenerator(other) }
  }
  const ra = getRoom(a.roomId)
  const rb = getRoom(b.roomId)
  if (!ra || !rb) return null
  // Royal Access is a special destination. The room still needs its own legal
  // placement anchor (PLACE-3). The chamber itself never supplies one.
  if (a.roomId === 'royal_access_chamber' || b.roomId === 'royal_access_chamber') {
    const other = a.roomId === 'royal_access_chamber' ? b : a
    if (other.kind === 'room' && !isGenerator(other) && other.roomId !== 'treasure_vault') {
      return { rule: 'CONN-8a', strict: true }
    }
  }
  if (ra.roomClass === 'restricted' || rb.roomClass === 'restricted' || ra.id === 'treasure_vault' || rb.id === 'treasure_vault') return null
  const pair = new Set([ra.id, rb.id])
  if (pair.has('legion_barracks') && pair.has('commander')) return null
  if (!interacts(ra.id, rb.id)) return null
  if (cappedAmbiguous(state, a, b)) return { rule: 'CONN-7', strict: false }
  return { rule: 'CONN-4', strict: true }
}

/** Every link of the temple graph (CONN-*, GRID-5/6/8). */
export function buildEdges(state: TempleState): Edge[] {
  const edges: Edge[] = []
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const a = state.grid[cellIndex(x, y)]!
      if (a.kind === 'empty') continue
      for (const [dir, nx, ny] of [
        ['E', x + 1, y],
        ['S', x, y + 1],
      ] as const) {
        if (nx >= GRID_SIZE || ny >= GRID_SIZE) continue
        const b = state.grid[cellIndex(nx, ny)]!
        const link = linkBetween(state, a, b, dir)
        if (link) edges.push({ a: cellIndex(x, y), b: cellIndex(nx, ny), ...link })
      }
    }
  }

  // GRID-5: the Foyer is a 4-way Path next to (4,8). U11: a Generator there is unverified.
  const f = state.grid[cellIndex(FOYER_ADJACENT.x, FOYER_ADJACENT.y)]!
  if (f.kind !== 'empty') edges.push({ a: FOYER_NODE, b: cellIndex(f.x, f.y), rule: 'GRID-5', strict: !isGenerator(f) })

  // GRID-6: Atziri's Chamber links to whatever occupies (4,0).
  const z = state.grid[cellIndex(ATZIRI_ADJACENT.x, ATZIRI_ADJACENT.y)]!
  if (z.kind !== 'empty') edges.push({ a: ATZIRI_NODE, b: cellIndex(z.x, z.y), rule: 'GRID-6', strict: isRoomish(z) ? !isGenerator(z) : true })

  return edges
}

export interface Graph {
  edges: Edge[]
  byKey: Map<string, Edge>
  adjacency: { strict: number[][]; lenient: number[][] }
}

export function buildGraph(state: TempleState): Graph {
  const edges = buildEdges(state)
  const strict: number[][] = Array.from({ length: CELL_COUNT + 2 }, () => [])
  const lenient: number[][] = Array.from({ length: CELL_COUNT + 2 }, () => [])
  const byKey = new Map<string, Edge>()
  for (const e of edges) {
    byKey.set(edgeKey(e.a, e.b), e)
    lenient[e.a]!.push(e.b)
    lenient[e.b]!.push(e.a)
    if (e.strict) {
      strict[e.a]!.push(e.b)
      strict[e.b]!.push(e.a)
    }
  }
  return { edges, byKey, adjacency: { strict, lenient } }
}

export function linkState(graph: Graph, a: number, b: number): 'strict' | 'lenient' | null {
  const e = graph.byKey.get(edgeKey(a, b))
  if (!e) return null
  return e.strict ? 'strict' : 'lenient'
}
