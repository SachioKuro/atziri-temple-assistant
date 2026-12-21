import type { Cell, TempleState } from './types'
import { ATZIRI, CELL_COUNT, FOYER, GRID_SIZE, cellIndex, inGrid } from './coords'
import { DATA_PATCH, GAME_VERSION, getRoom } from './catalog'

export function emptyCell(x: number, y: number): Cell {
  return { x, y, kind: 'empty', confirmedByUser: false }
}

export function createEmptyTemple(): TempleState {
  const grid: Cell[] = []
  for (let y = 0; y < GRID_SIZE; y++) for (let x = 0; x < GRID_SIZE; x++) grid.push(emptyCell(x, y))
  return {
    schemaVersion: 1,
    patch: DATA_PATCH,
    gameVersion: GAME_VERSION,
    grid,
    foyer: { ...FOYER },
    atziriEndpoint: { ...ATZIRI },
    architect: null,
    progression: {
      royalAccessUnlocked: false,
      royalAccessPlaced: false,
      royalAccessCompleted: false,
      atziriUnlocked: false,
    },
    cards: [],
    medallions: {},
    atlasNotables: [],
    objective: 'boss_rush',
    farmingTarget: 'balanced',
  }
}

export function getCell(state: TempleState, x: number, y: number): Cell {
  if (!inGrid(x, y)) throw new Error(`Cell (${x}, ${y}) is outside the 9×9 grid`)
  const cell = state.grid[cellIndex(x, y)]
  if (!cell) throw new Error(`Grid is malformed: missing cell (${x}, ${y})`)
  return cell
}

/** Immutable single-cell replacement followed by derived-field sync. */
export function withCell(state: TempleState, cell: Cell): TempleState {
  if (!inGrid(cell.x, cell.y)) throw new Error(`Cell (${cell.x}, ${cell.y}) is outside the grid`)
  const grid = state.grid.slice()
  grid[cellIndex(cell.x, cell.y)] = cell
  return syncDerivedFields({ ...state, grid })
}

export function findCells(state: TempleState, predicate: (c: Cell) => boolean): Cell[] {
  return state.grid.filter(predicate)
}

export function findRoomCells(state: TempleState, roomId: string): Cell[] {
  return state.grid.filter((c) => c.roomId === roomId)
}

/**
 * Keeps schema mirror fields consistent with the grid:
 *  - `architect` mirrors the (single) Architect's Chamber cell (GRID-7);
 *  - `progression.royalAccessPlaced` mirrors the presence of a Royal Access Chamber cell.
 */
export function syncDerivedFields(state: TempleState): TempleState {
  const arch = state.grid.find((c) => c.roomId === 'architect_chamber')
  const architect = arch ? { x: arch.x, y: arch.y, discovered: true } : null
  const racPlaced = state.grid.some((c) => c.roomId === 'royal_access_chamber')
  const sameArch =
    (architect === null && state.architect === null) ||
    (architect !== null &&
      state.architect !== null &&
      architect.x === state.architect.x &&
      architect.y === state.architect.y &&
      state.architect.discovered)
  if (sameArch && racPlaced === state.progression.royalAccessPlaced) return state
  return {
    ...state,
    architect,
    progression: { ...state.progression, royalAccessPlaced: racPlaced },
  }
}

/**
 * The next Atziri cycle. Once linked, the Royal Access Chamber burns when you leave (PROG-4), so the next
 * fight needs a new one from another Architect kill (PROG-1): the progression starts over, the chamber
 * and its card go, and so do the tiles the console offered (a new kill offers new ones, PLACE-7).
 */
export function nextCycle(state: TempleState): TempleState {
  const grid = state.grid.map((c): Cell => {
    if (c.roomId === 'royal_access_chamber') return emptyCell(c.x, c.y)
    if (!c.restrictedSlot) return c
    const next: Cell = { ...c }
    delete next.restrictedSlot
    return next
  })
  return syncDerivedFields({
    ...state,
    grid,
    cards: state.cards.filter((c) => c !== 'royal_access_chamber'),
    progression: createEmptyTemple().progression,
  })
}

/** Which cell kind a room id belongs to in the schema ("room" for placeable/conversion rooms, "special" otherwise). */
export function kindForRoom(roomId: string): 'room' | 'special' | null {
  const room = getRoom(roomId)
  if (!room || room.roomClass === 'endpoint') return null
  return room.roomClass === 'regular' || room.roomClass === 'conversion' ? 'room' : 'special'
}

export function isGridComplete(state: TempleState): boolean {
  return state.grid.length === CELL_COUNT
}
