import { deriveTemple } from '../engine/derive'
import { upgradeHint } from '../optimizer/smithy'
import type { Cell, Dir, FarmingTarget, Objective, Point, Progression, TempleState } from '../domain/types'
import { TRANSCENDENT_PROGRESS } from '../domain/types'
import { type Card, MAX_CARDS, cardForCell, cardInGameName, exitsCode, normalizeExits, parseCard } from '../domain/cards'
import { MAX_MEDALLIONS, addMedallion, medallionCard, medallionTotal, parseMedallion, takeMedallion } from '../domain/medallions'
import { createEmptyTemple, emptyCell, getCell, kindForRoom, nextCycle, withCell } from '../domain/state'
import { cellLabel, inGrid } from '../domain/coords'
import { checkPlacement, placementContext } from '../placement/legality'
import { applyPlacement } from '../placement/apply'

export type Mode = 'plan' | 'edit'
export type ViewMode = 'diamond' | 'square'
export type CardPickerState = { purpose: 'add' } | { purpose: 'replace'; index: number }
export type PickerState = CardPickerState | { purpose: 'medallion' } | null
/** Edit-mode brush: what a click paints onto a cell while copying a temple from the game. */
export type Brush =
  | { kind: 'path'; exits: Dir[] | null }
  | { kind: 'room'; roomId: string }
  | { kind: 'slot' }
  | { kind: 'erase' }
export interface UiMessage {
  kind: 'info' | 'warn' | 'error'
  text: string
}

export interface UiState {
  mode: Mode
  view: ViewMode
  selectedCard: number | null
  /** A medallion selected for placement instead of a card (MED-1); the two exclude each other. */
  selectedMedallion: string | null
  selectedCell: Point | null
  /** Alternative cell the user is previewing instead of the recommended one. */
  preview: Point | null
  /** Set after a confirmed placement: the app selects the next best card. */
  autoAdvance: boolean
  brush: Brush | null
  picker: PickerState
  message: UiMessage | null
}

/** Snapshots of earlier temples for undo/redo (newest last in `past`, next redo first in `future`). */
export interface History {
  past: TempleState[]
  future: TempleState[]
}

export interface AppState {
  temple: TempleState
  ui: UiState
  history: History
}

export const HISTORY_LIMIT = 100

export type Action =
  | { type: 'cell/set'; cell: Cell }
  | { type: 'cell/clear'; x: number; y: number }
  | { type: 'cell/toggleRestrictedSlot'; x: number; y: number }
  | { type: 'cell/paint'; x: number; y: number; brush: Brush }
  /** Takes a tile off the grid; `toHand` puts the matching Room Card back into the hand when possible. */
  | { type: 'cell/remove'; x: number; y: number; toHand: boolean }
  | { type: 'card/add'; code: string }
  | { type: 'card/replace'; index: number; code: string }
  | { type: 'card/remove'; index: number }
  | { type: 'card/clearAll' }
  /** Replace the hand and/or the medallions held (e.g. read from a screenshot) in one step; unknown entries are skipped. */
  | { type: 'pieces/set'; cards?: string[]; medallions?: Record<string, number>; note?: string }
  | { type: 'card/place'; index: number; x: number; y: number; confirm?: boolean }
  /** A whole planned hand in one go — one history entry, so one Ctrl+Z undoes it. */
  | { type: 'card/placeMany'; steps: Array<{ code: string; x: number; y: number }> }
  | { type: 'medallion/add'; key: string }
  | { type: 'medallion/remove'; key: string }
  | { type: 'medallion/upgradeSmithy'; index: number }
  /** Uromoti's Medallion: places its room like a Room Card (MED-1) and is used up. */
  | { type: 'medallion/place'; key: string; x: number; y: number }
  | { type: 'temple/objective'; objective: Objective }
  | { type: 'temple/farmingTarget'; target: FarmingTarget }
  | { type: 'temple/progression'; patch: Partial<Progression> }
  /** Atziri killed: the Royal Access Chamber burns when you leave (PROG-4) — start over from the Architect. */
  | { type: 'temple/nextCycle' }
  | { type: 'temple/settings'; gameVersion?: string; templeAreaLevel?: number | null; transcendentProgress?: boolean }
  | { type: 'temple/load'; temple: TempleState; note?: string }
  | { type: 'temple/reset' }
  | { type: 'history/undo' }
  | { type: 'history/redo' }
  | { type: 'ui/mode'; mode: Mode }
  | { type: 'ui/view'; view: ViewMode }
  | { type: 'ui/selectCard'; index: number | null }
  | { type: 'ui/selectMedallion'; key: string | null }
  | { type: 'ui/selectCell'; cell: Point | null }
  | { type: 'ui/preview'; cell: Point | null }
  | { type: 'ui/autoAdvanceDone' }
  | { type: 'ui/picker'; picker: PickerState }
  | { type: 'ui/brush'; brush: Brush | null }
  | { type: 'ui/message'; message: UiMessage | null }

export function initialUi(): UiState {
  return { mode: 'plan', view: 'diamond', selectedCard: null, selectedMedallion: null, selectedCell: null, preview: null, autoAdvance: false, brush: null, picker: null, message: null }
}

export function createInitialState(temple?: TempleState | null, message?: UiMessage | null): AppState {
  return { temple: temple ?? createEmptyTemple(), ui: { ...initialUi(), message: message ?? null }, history: { past: [], future: [] } }
}

function msg(kind: UiMessage['kind'], text: string): UiMessage {
  return { kind, text }
}

function setTemple(state: AppState, temple: TempleState, ui?: Partial<UiState>): AppState {
  return { ...state, temple, ui: { ...state.ui, ...ui } }
}

/** Actions whose temple changes can be undone. Preferences (objective, profile, settings) are not part of history. */
const UNDOABLE: ReadonlySet<Action['type']> = new Set<Action['type']>([
  'cell/set',
  'cell/clear',
  'cell/toggleRestrictedSlot',
  'cell/paint',
  'cell/remove',
  'card/add',
  'card/replace',
  'card/remove',
  'card/clearAll',
  'pieces/set',
  'card/place',
  'card/placeMany',
  'medallion/add',
  'medallion/remove',
  'medallion/place',
  'medallion/upgradeSmithy',
  'temple/progression',
  'temple/nextCycle',
  'temple/load',
  'temple/reset',
])

/** Undo/redo restore the layout but keep the player's current preferences and settings. */
function keepPreferences(snapshot: TempleState, current: TempleState): TempleState {
  return {
    ...snapshot,
    objective: current.objective,
    farmingTarget: current.farmingTarget,
    gameVersion: current.gameVersion,
    atlasNotables: current.atlasNotables,
    templeAreaLevel: current.templeAreaLevel,
  }
}

function travel(state: AppState, direction: 'undo' | 'redo'): AppState {
  const { past, future } = state.history
  const target = direction === 'undo' ? past[past.length - 1] : future[0]
  if (!target) return state
  const history: History =
    direction === 'undo'
      ? { past: past.slice(0, -1), future: [state.temple, ...future].slice(0, HISTORY_LIMIT) }
      : { past: [...past, state.temple].slice(-HISTORY_LIMIT), future: future.slice(1) }
  return {
    temple: keepPreferences(target, state.temple),
    history,
    ui: { ...state.ui, selectedCard: null, selectedMedallion: null, preview: null, autoAdvance: false, message: msg('info', direction === 'undo' ? 'Undone' : 'Redone') },
  }
}

/** Main reducer: records undoable temple changes, then delegates to the core reducer. */
export function reducer(state: AppState, action: Action): AppState {
  if (action.type === 'history/undo') return travel(state, 'undo')
  if (action.type === 'history/redo') return travel(state, 'redo')
  const next = coreReducer(state, action)
  if (UNDOABLE.has(action.type) && next.temple !== state.temple) {
    return { ...next, history: { past: [...state.history.past, state.temple].slice(-HISTORY_LIMIT), future: [] } }
  }
  return next
}

/**
 * Puts a card's content on the grid; `rest` is the temple with that card (or medallion) already
 * taken away. Legality lives in the rules engine only (architecture §1.4).
 */
function place(state: AppState, rest: TempleState, card: Card, x: number, y: number, what: string, confirm: boolean): AppState {
  const verdict = checkPlacement(placementContext(state.temple), card, x, y)
  const label = cellLabel(x, y)
  if (!verdict.lenient.legal) {
    const v = verdict.lenient.violations[0]
    return { ...state, ui: { ...state.ui, message: msg('error', `Can't place at ${label}: ${v?.message ?? 'illegal'} (${v?.rule ?? '?'})`) } }
  }
  const applied = applyPlacement(rest, card, x, y)
  const converted = applied.events.filter((e) => e.kind === 'converted').length
  const unverified = !verdict.strict.legal
  const text = unverified
    ? `${what} at ${label} — unverified rule (${verdict.strict.violations[0]?.rule ?? '?'})`
    : `${what} at ${label}${converted ? ` · ${converted} room converted` : ''}`
  return setTemple(state, applied.state, {
    selectedCard: null,
    selectedMedallion: null,
    selectedCell: { x, y },
    preview: null,
    autoAdvance: confirm && applied.state.cards.length > 0,
    message: msg(unverified || applied.events.some((e) => e.kind === 'uncertain') ? 'warn' : 'info', text),
  })
}

/** The Architect's Chamber is unique (GRID-7): placing it moves it. */
function placeCellContent(temple: TempleState, cell: Cell): TempleState {
  let next = temple
  if (cell.roomId === 'architect_chamber') {
    for (const c of temple.grid) {
      if (c.roomId === 'architect_chamber' && (c.x !== cell.x || c.y !== cell.y)) {
        next = withCell(next, { ...emptyCell(c.x, c.y), restrictedSlot: c.restrictedSlot })
      }
    }
  }
  return withCell(next, cell)
}

/** What a brush turns a cell into; null when nothing would change (keeps history clean). */
function paintCell(old: Cell, brush: Brush): Cell | null {
  const slot = old.restrictedSlot ? { restrictedSlot: true } : {}
  const base = { x: old.x, y: old.y, confirmedByUser: true, ...slot }
  switch (brush.kind) {
    case 'erase':
      return old.kind === 'empty' ? null : { ...emptyCell(old.x, old.y), ...slot }
    case 'slot': {
      const next: Cell = { ...old }
      if (old.restrictedSlot) delete next.restrictedSlot
      else next.restrictedSlot = true
      return next
    }
    case 'path': {
      const exits = brush.exits ? normalizeExits(brush.exits) : null
      if (old.kind === 'path' && (exits ? !!old.pathExits && exitsCode(old.pathExits) === exitsCode(exits) : !old.pathExits)) return null
      return exits ? { ...base, kind: 'path', pathExits: exits } : { ...base, kind: 'path' }
    }
    case 'room': {
      const kind = kindForRoom(brush.roomId)
      if (!kind || old.roomId === brush.roomId) return null
      return { ...base, kind, roomId: brush.roomId }
    }
  }
}

function coreReducer(state: AppState, action: Exclude<Action, { type: 'history/undo' | 'history/redo' }>): AppState {
  const { temple, ui } = state
  switch (action.type) {
    case 'cell/set': {
      if (!inGrid(action.cell.x, action.cell.y)) return state
      return setTemple(state, placeCellContent(temple, action.cell))
    }
    case 'cell/clear': {
      if (!inGrid(action.x, action.y)) return state
      const old = getCell(temple, action.x, action.y)
      return setTemple(state, withCell(temple, { ...emptyCell(action.x, action.y), restrictedSlot: old.restrictedSlot }))
    }
    case 'cell/toggleRestrictedSlot': {
      if (!inGrid(action.x, action.y)) return state
      const old = getCell(temple, action.x, action.y)
      const next: Cell = { ...old }
      if (old.restrictedSlot) delete next.restrictedSlot
      else next.restrictedSlot = true
      return setTemple(state, withCell(temple, next))
    }
    case 'cell/paint': {
      if (!inGrid(action.x, action.y)) return state
      const painted = paintCell(getCell(temple, action.x, action.y), action.brush)
      const selectedCell = { x: action.x, y: action.y }
      if (!painted) return { ...state, ui: { ...ui, selectedCell } }
      return setTemple(state, placeCellContent(temple, painted), { selectedCell })
    }
    case 'cell/remove': {
      if (!inGrid(action.x, action.y)) return state
      const old = getCell(temple, action.x, action.y)
      if (old.kind === 'empty') return state
      const label = cellLabel(action.x, action.y)
      const cleared = withCell(temple, { ...emptyCell(action.x, action.y), restrictedSlot: old.restrictedSlot })
      const code = action.toHand ? cardForCell(old) : null
      if (code && cleared.cards.length < MAX_CARDS) {
        // The returned card is selected right away, so its recommendation shows where it fits instead.
        return setTemple(
          state,
          { ...cleared, cards: [...cleared.cards, code] },
          { selectedCell: null, selectedCard: cleared.cards.length, selectedMedallion: null, preview: null, mode: 'plan', message: msg('info', `${label} back in hand — Ctrl+Z to undo`) },
        )
      }
      const why = !action.toHand ? '' : code ? ' (hand is full)' : ' (no matching card)'
      return setTemple(state, cleared, { selectedCell: null, preview: null, message: msg('info', `${label} removed${why} — Ctrl+Z to undo`) })
    }
    case 'card/add': {
      if (temple.cards.length >= MAX_CARDS) return { ...state, ui: { ...ui, message: msg('warn', 'The console offers at most 6 Room Cards.') } }
      if (!parseCard(action.code)) return { ...state, ui: { ...ui, message: msg('error', `Unknown card "${action.code}".`) } }
      return setTemple(state, { ...temple, cards: [...temple.cards, action.code] }, { picker: null, selectedCard: temple.cards.length, selectedMedallion: null })
    }
    case 'card/replace': {
      if (action.index < 0 || action.index >= temple.cards.length || !parseCard(action.code)) return state
      const cards = temple.cards.slice()
      cards[action.index] = action.code
      return setTemple(state, { ...temple, cards }, { picker: null, selectedCard: action.index, selectedMedallion: null, preview: null })
    }
    case 'card/remove': {
      if (action.index < 0 || action.index >= temple.cards.length) return state
      const cards = temple.cards.filter((_, i) => i !== action.index)
      const sel = ui.selectedCard
      const selectedCard = sel === null || sel === action.index ? null : sel > action.index ? sel - 1 : sel
      return setTemple(state, { ...temple, cards }, { selectedCard, preview: null })
    }
    case 'card/clearAll':
      return setTemple(state, { ...temple, cards: [] }, { selectedCard: null })
    case 'pieces/set': {
      const cards = action.cards?.filter((c) => parseCard(c) !== null).slice(0, MAX_CARDS) ?? []
      let medallions: Record<string, number> = {}
      for (const [key, n] of Object.entries(action.medallions ?? {})) {
        if (!parseMedallion(key)) continue
        for (let i = 0; i < n && medallionTotal(medallions) < MAX_MEDALLIONS; i++) medallions = addMedallion(medallions, key)
      }
      const anyMedallion = Object.keys(medallions).length > 0
      if (cards.length === 0 && !anyMedallion) return { ...state, ui: { ...ui, message: msg('warn', 'Nothing to set.') } }
      const next = { ...temple, ...(cards.length > 0 ? { cards } : {}), ...(anyMedallion ? { medallions } : {}) }
      const what = [cards.length > 0 ? `${cards.length} cards` : '', anyMedallion ? `${medallionTotal(medallions)} medallions` : ''].filter(Boolean).join(' + ')
      return setTemple(state, next, { selectedCard: null, selectedMedallion: null, preview: null, message: msg('info', `${action.note ?? 'Set'}: ${what} — Ctrl+Z to undo`) })
    }
    case 'card/place': {
      const code = temple.cards[action.index]
      const card = code === undefined ? null : parseCard(code)
      if (!card || !inGrid(action.x, action.y)) return state
      return place(state, { ...temple, cards: temple.cards.filter((_, i) => i !== action.index) }, card, action.x, action.y, 'Placed', action.confirm === true)
    }
    case 'medallion/upgradeSmithy': {
      if (temple.objective !== 'farming' || temple.farmingTarget !== 'smithy') return state
      const hint = upgradeHint(temple, deriveTemple(temple))
      if (!hint || action.index !== hint.index) return state
      const cell = temple.grid[hint.index]!
      const next = withCell(temple, { ...cell, medallion: 'quipolatl' })
      return setTemple(state, { ...next, medallions: takeMedallion(temple.medallions, 'quipolatl') }, {
        preview: null, message: msg('info', `Recorded Quipolatl at ${cellLabel(cell.x, cell.y)} · Ctrl+Z to undo`),
      })
    }
    case 'medallion/place': {
      const code = (temple.medallions[action.key] ?? 0) > 0 ? medallionCard(action.key) : null
      const card = code ? parseCard(code) : null
      if (!card || !inGrid(action.x, action.y)) return state
      const rest = { ...temple, medallions: takeMedallion(temple.medallions, action.key) }
      return place(state, rest, card, action.x, action.y, `Uromoti's Medallion: ${cardInGameName(card)} placed`, false)
    }
    case 'medallion/add': {
      const m = parseMedallion(action.key)
      if (!m) return { ...state, ui: { ...ui, message: msg('error', `Unknown medallion "${action.key}".`) } }
      if (medallionTotal(temple.medallions) >= MAX_MEDALLIONS) return { ...state, ui: { ...ui, message: msg('warn', 'The console holds at most 6 medallions.') } }
      // A room medallion is selected right away, like a new card: its best cell shows at once.
      const select: Partial<UiState> = m.type === 'room' ? { selectedMedallion: action.key, selectedCard: null, preview: null } : {}
      return setTemple(state, { ...temple, medallions: addMedallion(temple.medallions, action.key) }, { picker: null, ...select })
    }
    case 'medallion/remove': {
      if ((temple.medallions[action.key] ?? 0) <= 0) return state
      const medallions = takeMedallion(temple.medallions, action.key)
      const gone = (medallions[action.key] ?? 0) === 0 && ui.selectedMedallion === action.key
      return setTemple(state, { ...temple, medallions }, gone ? { selectedMedallion: null, preview: null } : {})
    }
    case 'card/placeMany': {
      let next = temple
      const placed: string[] = []
      for (const step of action.steps) {
        const index = next.cards.indexOf(step.code)
        const card = parseCard(step.code)
        if (index < 0 || !card || !inGrid(step.x, step.y)) break
        // Each step is checked against the temple as it stands after the previous ones.
        if (!checkPlacement(placementContext(next), card, step.x, step.y).strict.legal) break
        next = applyPlacement({ ...next, cards: next.cards.filter((_, i) => i !== index) }, card, step.x, step.y).state
        placed.push(cellLabel(step.x, step.y))
      }
      if (placed.length === 0) return { ...state, ui: { ...ui, message: msg('error', 'The plan no longer fits this temple — plan again.') } }
      const partial = placed.length < action.steps.length ? ` (stopped: step ${placed.length + 1} no longer fits)` : ''
      return setTemple(state, next, {
        selectedCard: null,
        selectedMedallion: null,
        selectedCell: null,
        preview: null,
        message: msg(partial ? 'warn' : 'info', `Placed ${placed.length}: ${placed.join(', ')}${partial} — Ctrl+Z undoes all`),
      })
    }
    case 'temple/objective':
      return setTemple(state, { ...temple, objective: action.objective }, { preview: null })
    case 'temple/farmingTarget':
      return setTemple(state, { ...temple, farmingTarget: action.target }, { preview: null })
    case 'temple/progression':
      return setTemple(state, { ...temple, progression: { ...temple.progression, ...action.patch } })
    case 'temple/nextCycle':
      return setTemple(state, nextCycle(temple), {
        selectedCard: null,
        selectedMedallion: null,
        preview: null,
        message: msg('info', 'Atziri killed ✓ — next cycle: kill the Architect for a new Royal Access Chamber · Ctrl+Z to undo'),
      })
    case 'temple/settings': {
      let next = temple
      if (action.gameVersion !== undefined) next = { ...next, gameVersion: action.gameVersion.trim() || temple.patch }
      if (action.templeAreaLevel !== undefined) {
        const lvl = action.templeAreaLevel
        next = { ...next, templeAreaLevel: lvl === null || !Number.isFinite(lvl) ? undefined : Math.max(1, Math.min(100, Math.round(lvl))) }
      }
      if (action.transcendentProgress !== undefined) {
        const others = next.atlasNotables.filter((n) => n !== TRANSCENDENT_PROGRESS)
        next = { ...next, atlasNotables: action.transcendentProgress ? [...others, TRANSCENDENT_PROGRESS] : others }
      }
      return setTemple(state, next)
    }
    case 'temple/load':
      return {
        ...state,
        temple: action.temple,
        ui: { ...initialUi(), mode: ui.mode, view: ui.view, message: msg('info', `${action.note ?? 'Temple loaded'} — Ctrl+Z to undo`) },
      }
    case 'temple/reset': {
      const fresh = createEmptyTemple()
      // Medallions stay: in game they are kept from one temple to the next.
      return {
        ...state,
        temple: {
          ...fresh,
          gameVersion: temple.gameVersion,
          atlasNotables: temple.atlasNotables,
          templeAreaLevel: temple.templeAreaLevel,
          objective: temple.objective,
          farmingTarget: temple.farmingTarget,
          medallions: temple.medallions,
        },
        ui: { ...initialUi(), mode: ui.mode, view: ui.view, message: msg('info', 'New empty temple — Ctrl+Z to undo') },
      }
    }
    case 'ui/mode': {
      const edit = action.mode === 'edit'
      return { ...state, ui: { ...ui, mode: action.mode, selectedCard: edit ? null : ui.selectedCard, selectedMedallion: edit ? null : ui.selectedMedallion } }
    }
    case 'ui/view':
      return { ...state, ui: { ...ui, view: action.view } }
    case 'ui/selectCard': {
      const index = action.index !== null && action.index >= 0 && action.index < temple.cards.length ? action.index : null
      return { ...state, ui: { ...ui, selectedCard: index, selectedMedallion: null, preview: null, mode: index !== null ? 'plan' : ui.mode } }
    }
    case 'ui/selectMedallion': {
      const key = action.key !== null && (temple.medallions[action.key] ?? 0) > 0 && medallionCard(action.key) ? action.key : null
      return { ...state, ui: { ...ui, selectedMedallion: key, selectedCard: null, preview: null, mode: key !== null ? 'plan' : ui.mode } }
    }
    case 'ui/selectCell':
      return { ...state, ui: { ...ui, selectedCell: action.cell } }
    case 'ui/preview':
      return { ...state, ui: { ...ui, preview: action.cell } }
    case 'ui/autoAdvanceDone':
      return { ...state, ui: { ...ui, autoAdvance: false } }
    case 'ui/picker':
      return { ...state, ui: { ...ui, picker: action.picker } }
    case 'ui/brush':
      return { ...state, ui: { ...ui, brush: action.brush } }
    case 'ui/message':
      return { ...state, ui: { ...ui, message: action.message } }
  }
}
