// Runtime state contract. Compatible with knowledge/runtime-state-schema.md;
// fields marked "extension" are additions documented in docs/architecture.md §5.

/** N points toward Atziri's Chamber, S toward the Foyer (see GRID-3). */
export type Dir = 'N' | 'E' | 'S' | 'W'

export interface Point {
  x: number
  y: number
}

export type CellKind = 'empty' | 'path' | 'room' | 'special'

export interface Cell {
  x: number
  y: number
  kind: CellKind
  roomId?: string
  /** User-entered tier. Source of truth only for manually-upgraded rooms (TIER-8/9); otherwise an in-game observation. */
  tier?: number
  /** Printed exits of a Path tile; undefined = shape unknown. */
  pathExits?: Dir[]
  confirmedByUser: boolean
  /** extension: tile offered by Xipocado's Console for Restricted rooms (PLACE-7). */
  restrictedSlot?: boolean
  /** extension: Quipolatl's Medallion applied (TIER-14). */
  medallion?: 'quipolatl'
  /** extension: room completed in the current temple run (used for Royal Access Chamber). */
  completed?: boolean
}

export type Objective = 'boss_rush' | 'farming'
export type FarmingTarget = 'balanced' | 'currency' | 'smithy' | 'lineage_gems' | 'crafting' | 'experience'

export interface Progression {
  royalAccessUnlocked: boolean
  royalAccessPlaced: boolean
  royalAccessCompleted: boolean
  atziriUnlocked: boolean
}

export interface TempleState {
  /** extension */
  schemaVersion: 1
  /** Data patch the state was built against. */
  patch: string
  /** extension: game version the player is running (patch mismatch → warning, test 20). */
  gameVersion: string
  /** Exactly 81 cells, row-major (index = y * 9 + x). */
  grid: Cell[]
  foyer: Point
  atziriEndpoint: Point
  architect: { x: number; y: number; discovered: boolean } | null
  progression: Progression
  /** Current Room Cards (≤ 6). Encoding: room id, "path:<EXITS>", or restricted room id. */
  cards: string[]
  medallions: Record<string, number>
  energisedCrystals?: number
  templeAreaLevel?: number
  atlasNotables: string[]
  objective: Objective
  farmingTarget: FarmingTarget
}

export const TRANSCENDENT_PROGRESS = 'transcendent_progress'
