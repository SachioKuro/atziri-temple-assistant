import type { Cell, TempleState } from './types'
import { cellLabel } from './coords'
import { exitsCode } from './cards'
import { getRoom } from './catalog'

/** One cell that differs between two versions of the same temple (e.g. before and after a run). */
export interface CellChange {
  at: string
  x: number
  y: number
  before: Cell
  after: Cell
}

export interface TempleChanges {
  /** Built before, empty now — destabilised or taken off. */
  gone: CellChange[]
  /** Empty before, built now. */
  added: CellChange[]
  /** Built in both, but with another room or Path shape. */
  changed: CellChange[]
}

/** A Path of unknown shape matches any Path: the screenshot may not read every shape. */
function sameContent(a: Cell, b: Cell): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'path') return !a.pathExits || !b.pathExits || exitsCode(a.pathExits) === exitsCode(b.pathExits)
  return a.kind === 'empty' || a.roomId === b.roomId
}

export function templeChanges(before: TempleState, after: TempleState): TempleChanges {
  const out: TempleChanges = { gone: [], added: [], changed: [] }
  before.grid.forEach((b, i) => {
    const a = after.grid[i]!
    if (sameContent(b, a)) return
    const change = { at: cellLabel(b.x, b.y), x: b.x, y: b.y, before: b, after: a }
    if (a.kind === 'empty') out.gone.push(change)
    else if (b.kind === 'empty') out.added.push(change)
    else out.changed.push(change)
  })
  return out
}

/** "Garrison", "Path" — what a cell holds, for lists of changes. */
export function cellContentName(cell: Cell): string {
  if (cell.kind === 'path') return 'Path'
  if (cell.kind === 'empty') return 'empty'
  return (cell.roomId && getRoom(cell.roomId)?.name) || 'Room'
}

/**
 * The Royal Access Chamber the temple had (on the grid, or completed) is gone: once linked it burns when
 * you leave (PROG-4), so the next fight needs a new one from the Architect.
 */
export function racSpent(before: TempleState, after: TempleState): boolean {
  const had = before.grid.some((c) => c.roomId === 'royal_access_chamber') || before.progression.royalAccessCompleted || before.progression.atziriUnlocked
  return had && !after.grid.some((c) => c.roomId === 'royal_access_chamber')
}

/** The Architect's Chamber now stands on another cell — it moves after he is killed (GRID-7). */
export function architectMove(before: TempleState, after: TempleState): { from: string; to: string } | null {
  const a = before.grid.find((c) => c.roomId === 'architect_chamber')
  const b = after.grid.find((c) => c.roomId === 'architect_chamber')
  if (!a || !b || (a.x === b.x && a.y === b.y)) return null
  return { from: cellLabel(a.x, a.y), to: cellLabel(b.x, b.y) }
}
