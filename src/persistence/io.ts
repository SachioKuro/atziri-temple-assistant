import type { Cell, Dir, FarmingTarget, Objective, TempleState } from '../domain/types'
import { CELL_COUNT, DIRS, GRID_SIZE, cellIndex, cellLabel, inGrid } from '../domain/coords'
import { DATA_PATCH, getRoom } from '../domain/catalog'
import { isValidPathShape, normalizeExits, parseCard } from '../domain/cards'
import { createEmptyTemple, emptyCell, kindForRoom, syncDerivedFields } from '../domain/state'
import { MAX_MEDALLIONS, parseMedallion } from '../domain/medallions'

export type ImportResult =
  | { ok: true; state: TempleState; warnings: string[] }
  | { ok: false; errors: string[] }

const OBJECTIVES: readonly Objective[] = ['boss_rush', 'farming']
const TARGETS: readonly FarmingTarget[] = ['balanced', 'currency', 'smithy', 'lineage_gems', 'crafting', 'experience']
const FLIP: Record<Dir, Dir> = { N: 'S', S: 'N', E: 'E', W: 'W' }

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/**
 * Validates and normalises an external TempleState (autosave, JSON import, screenshot draft).
 * Unknown room ids are errors — they are never mapped to a "similar" room (test 19).
 * States that put the Foyer above the grid (as in knowledge/sample-temple-state.json) are
 * mirrored vertically to the app convention (GRID-3).
 */
export function parseTempleState(raw: unknown): ImportResult {
  const errors: string[] = []
  const warnings: string[] = []
  if (!isObj(raw)) return { ok: false, errors: ['State must be a JSON object.'] }
  if (!Array.isArray(raw.grid)) return { ok: false, errors: ['"grid" must be an array of 81 cells.'] }
  if (raw.grid.length !== CELL_COUNT) errors.push(`"grid" must contain exactly ${CELL_COUNT} cells (got ${raw.grid.length}).`)

  const foyer = isObj(raw.foyer) ? raw.foyer : undefined
  const atziri = isObj(raw.atziriEndpoint) ? raw.atziriEndpoint : undefined
  let flip = false
  if (foyer && atziri && foyer.y === -1 && atziri.y === GRID_SIZE) {
    flip = true
    warnings.push('Foyer was above the grid: the layout was mirrored vertically to the in-game orientation (Foyer below).')
  } else if (foyer && !(foyer.x === 4 && foyer.y === GRID_SIZE)) {
    errors.push(`Unsupported Foyer position (${String(foyer.x)}, ${String(foyer.y)}).`)
  }

  const base = createEmptyTemple()
  const grid: Cell[] = base.grid.map((c) => ({ ...c }))
  const seen = new Set<number>()

  raw.grid.forEach((rc, i) => {
    if (!isObj(rc) || typeof rc.x !== 'number' || typeof rc.y !== 'number') {
      errors.push(`grid[${i}]: missing numeric x/y.`)
      return
    }
    const x = rc.x
    const y = flip ? GRID_SIZE - 1 - rc.y : rc.y
    if (!inGrid(x, y)) {
      errors.push(`grid[${i}]: (${rc.x}, ${rc.y}) is outside the grid.`)
      return
    }
    const idx = cellIndex(x, y)
    // Errors name the cell as shown in the app (A–I / 1–9) rather than the array position.
    const at = `Cell ${cellLabel(x, y)}`
    if (seen.has(idx)) {
      errors.push(`${at}: listed twice.`)
      return
    }
    seen.add(idx)
    const cell: Cell = emptyCell(x, y)
    cell.confirmedByUser = rc.confirmedByUser === true
    if (rc.restrictedSlot === true) cell.restrictedSlot = true

    const kind = rc.kind
    if (kind === 'empty' || kind === undefined) {
      grid[idx] = cell
      return
    }
    if (kind === 'path') {
      cell.kind = 'path'
      if (rc.pathExits !== undefined) {
        const ex = rc.pathExits
        if (!Array.isArray(ex) || !ex.every((d): d is Dir => (DIRS as readonly unknown[]).includes(d)) || !isValidPathShape(ex)) {
          errors.push(`${at}: invalid Path exits.`)
        } else {
          cell.pathExits = normalizeExits(flip ? ex.map((d) => FLIP[d]) : ex)
        }
      }
      grid[idx] = cell
      return
    }
    if (kind === 'room' || kind === 'special') {
      if (typeof rc.roomId !== 'string' || !getRoom(rc.roomId)) {
        errors.push(`${at}: unknown room ${JSON.stringify(rc.roomId)}.`)
        return
      }
      const expected = kindForRoom(rc.roomId)
      if (expected === null) {
        errors.push(`${at}: "${rc.roomId}" cannot be placed on the grid.`)
        return
      }
      if (expected !== kind) warnings.push(`${at}: kind "${kind}" corrected to "${expected}" for ${rc.roomId}.`)
      cell.kind = expected
      cell.roomId = rc.roomId
      if (typeof rc.tier === 'number' && Number.isInteger(rc.tier) && rc.tier >= 1 && rc.tier <= 4) cell.tier = rc.tier
      if (rc.medallion === 'quipolatl') cell.medallion = 'quipolatl'
      if (rc.completed === true) cell.completed = true
      grid[idx] = cell
      return
    }
    errors.push(`${at}: unknown kind ${JSON.stringify(kind)}.`)
  })

  const architects = grid.filter((c) => c.roomId === 'architect_chamber')
  if (architects.length > 1) errors.push('More than one Architect\'s Chamber on the grid.')

  // Schema allows `architect` without a grid cell: materialise it if the cell is free.
  if (architects.length === 0 && isObj(raw.architect) && typeof raw.architect.x === 'number' && typeof raw.architect.y === 'number') {
    const ax = raw.architect.x
    const ay = flip ? GRID_SIZE - 1 - raw.architect.y : raw.architect.y
    if (inGrid(ax, ay) && grid[cellIndex(ax, ay)]!.kind === 'empty') {
      grid[cellIndex(ax, ay)] = { ...emptyCell(ax, ay), kind: 'special', roomId: 'architect_chamber' }
    } else {
      warnings.push('"architect" position ignored: outside the grid or occupied.')
    }
  }

  const cards: string[] = []
  if (raw.cards !== undefined) {
    if (!Array.isArray(raw.cards)) errors.push('"cards" must be an array.')
    else
      raw.cards.forEach((c, i) => {
        if (typeof c !== 'string' || parseCard(c) === null) errors.push(`cards[${i}]: unknown card ${JSON.stringify(c)}.`)
        else cards.push(c)
      })
    if (cards.length > 6) errors.push('At most 6 Room Cards are allowed.')
  }

  // Medallions are secondary: a bad entry is skipped with a warning instead of failing the import.
  const medallions: Record<string, number> = {}
  if (isObj(raw.medallions)) {
    let total = 0
    for (const [key, n] of Object.entries(raw.medallions)) {
      if (!parseMedallion(key)) warnings.push(`Unknown medallion ${JSON.stringify(key)} skipped.`)
      else if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) warnings.push(`Medallion ${key}: count must be a whole number ≥ 1 — skipped.`)
      else {
        const take = Math.min(n, MAX_MEDALLIONS - total)
        if (take < n) warnings.push(`At most ${MAX_MEDALLIONS} medallions — ${n - take} × ${key} dropped.`)
        if (take > 0) medallions[key] = take
        total += take
      }
    }
  } else if (raw.medallions !== undefined) warnings.push('"medallions" must be an object — ignored.')

  if (errors.length > 0) return { ok: false, errors }

  const prog = isObj(raw.progression) ? raw.progression : {}
  const state: TempleState = {
    ...base,
    patch: typeof raw.patch === 'string' ? raw.patch : DATA_PATCH,
    gameVersion: typeof raw.gameVersion === 'string' ? raw.gameVersion : typeof raw.patch === 'string' ? raw.patch : DATA_PATCH,
    grid,
    progression: {
      royalAccessUnlocked: prog.royalAccessUnlocked === true,
      royalAccessPlaced: prog.royalAccessPlaced === true,
      royalAccessCompleted: prog.royalAccessCompleted === true,
      atziriUnlocked: prog.atziriUnlocked === true,
    },
    cards,
    medallions,
    energisedCrystals: typeof raw.energisedCrystals === 'number' ? raw.energisedCrystals : undefined,
    templeAreaLevel: typeof raw.templeAreaLevel === 'number' ? raw.templeAreaLevel : undefined,
    atlasNotables: Array.isArray(raw.atlasNotables) ? raw.atlasNotables.filter((s): s is string => typeof s === 'string') : [],
    objective: OBJECTIVES.includes(raw.objective as Objective) ? (raw.objective as Objective) : 'boss_rush',
    farmingTarget: TARGETS.includes(raw.farmingTarget as FarmingTarget) ? (raw.farmingTarget as FarmingTarget) : 'balanced',
  }
  return { ok: true, state: syncDerivedFields({ ...state, architect: null }), warnings }
}

export function serializeTempleState(state: TempleState): string {
  return JSON.stringify(state, null, 2)
}
