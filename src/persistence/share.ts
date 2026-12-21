import type { Cell, Dir, FarmingTarget, TempleState } from '../domain/types'
import { CELL_COUNT, GRID_SIZE } from '../domain/coords'
import { exitsCode } from '../domain/cards'
import { DATA_PATCH, GAME_VERSION } from '../domain/catalog'
import { type ImportResult, parseTempleState } from './io'

/**
 * Compact, URL-safe encoding of a temple for share links (`#t=<code>`).
 * Only non-empty cells are stored; decoding goes through parseTempleState, so a shared
 * temple is validated exactly like an imported JSON file.
 *
 * Cell token: "<index>:<content><flags>"
 *   content  p<EXITS> | p? | <roomId> | (nothing for an empty Restricted slot)
 *   flags    @<tier>  +q (Quipolatl)  !c (completed)  #s (Restricted slot)
 * Hand: `h` (card codes); medallions held: `m` (key → count).
 */

interface CompactV1 {
  v: 1
  c: string[]
  h?: string[]
  m?: Record<string, number>
  p?: number
  o?: 'f'
  t?: FarmingTarget
  l?: number
  n?: string[]
  g?: string
}

const PROGRESSION_BITS = [
  ['royalAccessUnlocked', 1],
  ['royalAccessCompleted', 4],
  ['atziriUnlocked', 8],
] as const

function encodeCell(c: Cell): string | null {
  const isRoom = (c.kind === 'room' || c.kind === 'special') && !!c.roomId
  let content = ''
  if (c.kind === 'path') content = c.pathExits ? `p${exitsCode(c.pathExits)}` : 'p?'
  else if (isRoom) content = c.roomId!
  let flags = ''
  if (c.tier !== undefined && isRoom) flags += `@${c.tier}`
  if (c.medallion === 'quipolatl') flags += '+q'
  if (c.completed) flags += '!c'
  if (c.restrictedSlot) flags += '#s'
  if (!content && !flags) return null
  return `${c.y * GRID_SIZE + c.x}:${content}${flags}`
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(code: string): string {
  const b64 = code.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

export function encodeShare(temple: TempleState): string {
  const compact: CompactV1 = { v: 1, c: temple.grid.map(encodeCell).filter((t): t is string => t !== null) }
  if (temple.cards.length) compact.h = [...temple.cards]
  if (Object.keys(temple.medallions).length) compact.m = { ...temple.medallions }
  let p = 0
  for (const [key, bit] of PROGRESSION_BITS) if (temple.progression[key]) p |= bit
  if (p) compact.p = p
  if (temple.objective === 'farming') compact.o = 'f'
  if (temple.farmingTarget !== 'balanced') compact.t = temple.farmingTarget
  if (temple.templeAreaLevel !== undefined) compact.l = temple.templeAreaLevel
  if (temple.atlasNotables.length) compact.n = [...temple.atlasNotables]
  if (temple.gameVersion !== GAME_VERSION) compact.g = temple.gameVersion
  return toBase64Url(JSON.stringify(compact))
}

const TOKEN = /^(\d{1,2}):(p(?:[NESW]{2,4}|\?)|[a-z_]+)?(?:@(\d))?(\+q)?(!c)?(#s)?$/

export function decodeShare(code: string): ImportResult {
  let compact: unknown
  try {
    compact = JSON.parse(fromBase64Url(code.trim()))
  } catch {
    return { ok: false, errors: ['The share code is damaged or incomplete.'] }
  }
  if (typeof compact !== 'object' || compact === null || (compact as { v?: unknown }).v !== 1 || !Array.isArray((compact as { c?: unknown }).c)) {
    return { ok: false, errors: ['Unsupported share code version.'] }
  }
  const c = compact as CompactV1
  const grid: Array<Record<string, unknown>> = []
  for (let i = 0; i < CELL_COUNT; i++) grid.push({ x: i % GRID_SIZE, y: Math.floor(i / GRID_SIZE), kind: 'empty', confirmedByUser: true })
  for (const token of c.c) {
    const m = typeof token === 'string' ? TOKEN.exec(token) : null
    if (!m) return { ok: false, errors: [`Bad cell token ${JSON.stringify(token)}.`] }
    const idx = Number(m[1])
    if (idx >= CELL_COUNT) return { ok: false, errors: [`Cell index ${idx} is outside the grid.`] }
    const cell = grid[idx]!
    const content = m[2]
    if (content?.startsWith('p') && (content === 'p?' || /^p[NESW]+$/.test(content))) {
      cell.kind = 'path'
      if (content !== 'p?') cell.pathExits = content.slice(1).split('') as Dir[]
    } else if (content) {
      cell.kind = 'room' // parseTempleState corrects the schema kind for special rooms
      cell.roomId = content
    }
    if (m[3]) cell.tier = Number(m[3])
    if (m[4]) cell.medallion = 'quipolatl'
    if (m[5]) cell.completed = true
    if (m[6]) cell.restrictedSlot = true
  }
  const bits = typeof c.p === 'number' ? c.p : 0
  const result = parseTempleState({
    patch: DATA_PATCH,
    gameVersion: typeof c.g === 'string' ? c.g : GAME_VERSION,
    grid,
    foyer: { x: 4, y: GRID_SIZE },
    atziriEndpoint: { x: 4, y: -1 },
    progression: Object.fromEntries(PROGRESSION_BITS.map(([key, bit]) => [key, (bits & bit) !== 0])),
    cards: Array.isArray(c.h) ? c.h : [],
    medallions: c.m,
    templeAreaLevel: c.l,
    atlasNotables: Array.isArray(c.n) ? c.n : [],
    objective: c.o === 'f' ? 'farming' : 'boss_rush',
    farmingTarget: c.t ?? 'balanced',
  })
  // Kind corrections for special rooms are expected here, not something to report.
  return result.ok ? { ...result, warnings: result.warnings.filter((w) => !w.includes('corrected to "special"')) } : result
}

/** Full share URL for the current page. */
export function shareUrl(temple: TempleState, location: { origin: string; pathname: string }): string {
  return `${location.origin}${location.pathname}#t=${encodeShare(temple)}`
}

/** Extracts the share code from a location hash like "#t=…". */
export function shareCodeFromHash(hash: string): string | null {
  const m = /^#t=([A-Za-z0-9_-]+)$/.exec(hash)
  return m ? m[1]! : null
}
