import type { Dir } from '../domain/types'
import { DIRS, GRID_SIZE } from '../domain/coords'
import { INNER, type IconTemplate, type RgbaImage, edgeNcc, edges, innerNcc, lum, lumPatch, maskedNcc } from './image'
import { type BoardFit, locateBoard } from './locate'

/**
 * Where the Temple Console grid sits on a screenshot. Measured on a 16:9 capture of PoE2 0.5.5
 * (2000×1125): the board is centred horizontally, scales with the screen height and is drawn
 * without perspective, so cell positions are affine.
 */
export interface ConsoleGeometry {
  width: number
  height: number
  /** Screen centre of the middle cell E5. */
  cx: number
  cy: number
  /** Screen offset of one step east (x + 1) and one step north (row + 1, towards Atziri). */
  east: [number, number]
  north: [number, number]
}

export interface GeometryAdjust {
  dx: number
  dy: number
  scale: number
}

export const NO_ADJUST: GeometryAdjust = { dx: 0, dy: 0, scale: 1 }

const REF_H = 1125

/**
 * Grid placement. With a lattice fit (locate.ts) the board can be anywhere in the image at any size;
 * without one, a full-screen 16:9 capture is assumed (board centred, scale from the height).
 */
export function consoleGeometry(width: number, height: number, adjust: GeometryAdjust = NO_ADJUST, fit?: BoardFit | null): ConsoleGeometry {
  const s = fit ? fit.s : height / REF_H
  const k = s * adjust.scale
  return {
    width,
    height,
    cx: (fit ? fit.cx : width / 2) + adjust.dx,
    cy: (fit ? fit.cy : 545 * s) + adjust.dy,
    east: [54 * k, 46 * k],
    north: [54 * k, -46 * k],
  }
}

/** Screen centre of app cell (x, y); y = 0 is row 9 next to Atziri, y = 8 is row 1 next to the Foyer. */
export function cellCenter(g: ConsoleGeometry, x: number, y: number): [number, number] {
  const dx = x - 4
  const dRow = 4 - y
  return [g.cx + dx * g.east[0] + dRow * g.north[0], g.cy + dx * g.east[1] + dRow * g.north[1]]
}

/** Screen corners of a cell (right, bottom, left, top) — for drawing overlays. */
export function cellCorners(g: ConsoleGeometry, x: number, y: number): Array<[number, number]> {
  const [cx, cy] = cellCenter(g, x, y)
  const a: [number, number] = [(g.east[0] + g.north[0]) / 2, (g.east[1] + g.north[1]) / 2]
  const b: [number, number] = [(g.east[0] - g.north[0]) / 2, (g.east[1] - g.north[1]) / 2]
  return [
    [cx + a[0], cy + a[1]],
    [cx + b[0], cy + b[1]],
    [cx - a[0], cy - a[1]],
    [cx - b[0], cy - b[1]],
  ]
}

export function dirVector(g: ConsoleGeometry, d: Dir): [number, number] {
  switch (d) {
    case 'N':
      return g.north
    case 'S':
      return [-g.north[0], -g.north[1]]
    case 'E':
      return g.east
    case 'W':
      return [-g.east[0], -g.east[1]]
  }
}

export type CellGuess =
  | { x: number; y: number; kind: 'empty'; confidence: number }
  | { x: number; y: number; kind: 'path'; exits: Dir[] | null; confidence: number }
  | { x: number; y: number; kind: 'room'; roomId: string; score: number; runnerUp: string | null; confidence: number }


/** Raw measurements, exposed for tuning and for the "why" of a guess. */
export interface CellFeatures {
  bestRoom: string | null
  bestScore: number
  secondRoom: string | null
  secondScore: number
  /** Luminance spread in the middle of the cell; icons are detailed, empty stone is flat. */
  detail: number
  bg: number
  center: number
  arms: Record<Dir, number>
}

export interface Recognition {
  geometry: ConsoleGeometry
  cells: CellGuess[]
  features: CellFeatures[]
  /** K×K grey patch of each cell's icon area, in grid order. */
  patches: Float32Array[]
  /** Where the board was found; null = not found, the full-screen 16:9 layout was assumed. */
  fit: BoardFit | null
  ms: number
}

/** Minimum correlation with the frame template to trust an automatic board position. */
export const LOCATE_MIN = 0.45

/** Resolution of icon comparisons (K×K samples); templates must be built with the same value. */
export const TEMPLATE_K = 20
const K = TEMPLATE_K
/** Icon window half-sizes, as a fraction of one cell step (|east|). Covers small UI-scale differences. */
const ICON_HALVES = [0.25, 0.29, 0.33, 0.37, 0.41, 0.45]
const ICON_ASPECTS = [1, 0.86]
/** Icons sit a little above the tile centre (measured ≈ 7 px at 1125 p), so the vertical search leans upwards. */
const OFFSETS_X = [-2, 0, 2]
const OFFSETS_Y = [-8, -5, -2, 1]
/** Thresholds measured on in-game captures; see tests/recognition.test.ts. */
export const ROOM_MIN = 0.55
export const ARM_MIN = 10
/** A Path tile's crossing is brighter than its corners; empty stone is flat (measured: paths 10–26, empty ≤ 3). */
export const HUB_MIN = 6
/** Below this spread a cell holds no icon, so it is not compared with room icons at all. */
export const DETAIL_MIN = 14

interface Match {
  id: string
  score: number
}

/** Where on the screen an icon was compared: centre, half-size and vertical squash. */
interface IconWindow {
  cx: number
  cy: number
  half: number
  aspect: number
}

function bestMatches(img: RgbaImage, cx: number, cy: number, halves: number[], templates: readonly IconTemplate[], unit: number): { matches: Match[]; window: IconWindow | null } {
  const best = new Map<string, { score: number; w: IconWindow }>()
  const px = unit / 71
  let top = -2
  let window: IconWindow | null = null
  for (const f of halves) {
    for (const aspect of ICON_ASPECTS) {
      for (const oy of OFFSETS_Y) {
        for (const ox of OFFSETS_X) {
          const w = { cx: cx + ox * px, cy: cy + oy * px, half: f * unit, aspect }
          const patch = lumPatch(img, w.cx, w.cy, w.half, K, aspect)
          const patchEdges = edges(patch, K)
          for (const t of templates) {
            // Plain luminance is sharp on coloured icons; edges hold up on greyed-out (inactive) ones.
            const s = Math.max(maskedNcc(patch, t), edgeNcc(patchEdges, t))
            if (s > (best.get(t.id)?.score ?? -2)) best.set(t.id, { score: s, w })
            if (s > top) {
              top = s
              window = w
            }
          }
        }
      }
    }
  }
  // The search grid is 3 px coarse: polish the leaders' windows to the pixel and ±4 % size.
  const leaders = [...best.entries()].sort((p, q) => q[1].score - p[1].score).slice(0, 6)
  for (const [id, entry] of leaders) {
    const own = templates.filter((t) => t.id === id)
    const start = entry.w
    for (const hf of [0.96, 1, 1.04]) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const w = { cx: start.cx + dx * px, cy: start.cy + dy * px, half: start.half * hf, aspect: start.aspect }
          const patch = lumPatch(img, w.cx, w.cy, w.half, K, w.aspect)
          const patchEdges = edges(patch, K)
          for (const t of own) {
            const s = Math.max(maskedNcc(patch, t), edgeNcc(patchEdges, t))
            if (s > entry.score) {
              entry.score = s
              entry.w = w
              if (s > top) {
                top = s
                window = w
              }
            }
          }
        }
      }
    }
  }
  // Second look at the icon centre, where look-alike icons (the reward vaults' shared frame) differ.
  const matches: Match[] = []
  for (const [id, { score, w }] of best) {
    const centre = lumPatch(img, w.cx, w.cy, w.half * INNER, K, w.aspect)
    let inner: number | null = null
    for (const t of templates) {
      if (t.id !== id) continue
      const s = innerNcc(centre, t)
      if (s !== null && (inner === null || s > inner)) inner = s
    }
    matches.push({ id, score: inner === null ? score : (score + inner) / 2 })
  }
  return { matches: matches.sort((a, b) => b.score - a.score), window }
}

function meanLum(img: RgbaImage, pts: Array<[number, number]>): number {
  let s = 0
  for (const [x, y] of pts) s += lum(img, x, y)
  return s / pts.length
}

function detailAt(img: RgbaImage, g: ConsoleGeometry, cx: number, cy: number): number {
  const [ex, ey] = g.east
  const [nx, ny] = g.north
  let sum = 0
  let sum2 = 0
  let n = 0
  for (let i = -3; i <= 3; i++) {
    for (let j = -3; j <= 3; j++) {
      const a = (i / 3) * 0.22
      const b = (j / 3) * 0.22
      const v = lum(img, cx + a * ex + b * nx, cy + a * ey + b * ny)
      sum += v
      sum2 += v * v
      n++
    }
  }
  return Math.sqrt(Math.max(0, sum2 / n - (sum / n) ** 2))
}

/** Brightness of the four corridor arms, the centre and the dark stone between arms. */
function corridorFeatures(img: RgbaImage, g: ConsoleGeometry, cx: number, cy: number): Pick<CellFeatures, 'bg' | 'center' | 'arms'> {
  const [ex, ey] = g.east
  const [nx, ny] = g.north
  const bgPts: Array<[number, number]> = []
  for (const [a, b] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ] as const) {
    for (const t of [0.29, 0.33]) bgPts.push([cx + t * (a * ex + b * nx), cy + t * (a * ey + b * ny)])
  }
  const centerPts: Array<[number, number]> = []
  for (const t of [-0.06, 0, 0.06]) for (const u of [-0.06, 0, 0.06]) centerPts.push([cx + t * ex + u * nx, cy + t * ey + u * ny])
  const arms = {} as Record<Dir, number>
  for (const d of DIRS) {
    const [vx, vy] = dirVector(g, d)
    const [px, py] = d === 'N' || d === 'S' ? g.east : g.north
    const pts: Array<[number, number]> = []
    // Sample beyond the half-width of a crossing corridor, so a straight Path does not light up its side arms.
    for (const t of [0.34, 0.39, 0.44]) for (const u of [-0.07, 0, 0.07]) pts.push([cx + t * vx + u * px, cy + t * vy + u * py])
    arms[d] = meanLum(img, pts)
  }
  return { bg: meanLum(img, bgPts), center: meanLum(img, centerPts), arms }
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

/**
 * A room tile has a light frame around its icon, so the stone between the corridor arms is far
 * brighter than on Path or empty tiles. Measured against the median tile (most tiles are empty).
 */
export const FRAME_MIN = 20
/** A tile without a frame is only a room on a near-certain icon match (a Path's corridors can reach ~0.55). */
export const UNFRAMED_ROOM_MIN = 0.8

function classify(x: number, y: number, f: CellFeatures, darkLevel: number): CellGuess {
  const framed = f.bg - darkLevel >= FRAME_MIN
  // Room tiles are recognised by their frame; without one only a near-certain icon match counts.
  if (f.bestRoom && (framed || f.bestScore >= UNFRAMED_ROOM_MIN)) {
    // A framed tile always holds a room; an icon that matches no template well is kept as the best guess to check.
    const margin = f.bestScore - f.secondScore
    return {
      x,
      y,
      kind: 'room',
      roomId: f.bestRoom,
      score: f.bestScore,
      runnerUp: f.secondRoom,
      confidence: f.bestScore < ROOM_MIN ? 0 : clamp01(Math.min((f.bestScore - ROOM_MIN) / 0.15, margin / 0.12)),
    }
  }
  const contrast = DIRS.map((d) => f.arms[d] - f.bg)
  const exits = DIRS.filter((_, i) => contrast[i]! >= ARM_MIN)
  const hub = f.center - f.bg >= HUB_MIN
  if (exits.length >= 2 && hub) {
    const nearest = Math.min(...contrast.map((c) => Math.abs(c - ARM_MIN)))
    return { x, y, kind: 'path', exits, confidence: clamp01(nearest / 6) }
  }
  // Light edges around a dark centre: the outline the game draws on the tile under the mouse, not corridors.
  if (exits.length >= 2) return { x, y, kind: 'empty', confidence: 0 }
  if (exits.length === 1 || hub) return { x, y, kind: 'path', exits: null, confidence: 0 }
  return { x, y, kind: 'empty', confidence: clamp01((ARM_MIN - Math.max(...contrast)) / 3) }
}

/** Icon match at an arbitrary point (Room Cards panel); `halves` are fractions of `unit` (one cell step in px). */
export function matchIcon(img: RgbaImage, cx: number, cy: number, halves: number[], templates: readonly IconTemplate[], unit: number): Match[] {
  return bestMatches(img, cx, cy, halves, templates, unit).matches
}

/** Best score of every template at one cell, highest first (diagnostics and tests). */
export function scoreCell(img: RgbaImage, templates: readonly IconTemplate[], x: number, y: number, adjust: GeometryAdjust = NO_ADJUST, fit?: BoardFit | null): Match[] {
  const g = consoleGeometry(img.width, img.height, adjust, fit)
  const [cx, cy] = cellCenter(g, x, y)
  return bestMatches(img, cx, cy, ICON_HALVES, templates, Math.hypot(g.east[0], g.east[1])).matches
}

/**
 * Reads the 9×9 grid from a Temple Console screenshot. The Room Cards panel is not read yet:
 * Path cards show their shape too small to read reliably, so cards are added by hand.
 */
export function recognizeConsole(img: RgbaImage, templates: readonly IconTemplate[], adjust: GeometryAdjust = NO_ADJUST, fit?: BoardFit | null): Recognition {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const located = fit === undefined ? locateBoard(img) : fit
  const usable = located && located.score >= LOCATE_MIN ? located : null
  const g = consoleGeometry(img.width, img.height, adjust, usable)
  const unit = Math.hypot(g.east[0], g.east[1])
  const features: CellFeatures[] = []
  const patches: Float32Array[] = []
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const [cx, cy] = cellCenter(g, x, y)
      const detail = detailAt(img, g, cx, cy)
      const found = detail >= DETAIL_MIN ? bestMatches(img, cx, cy, ICON_HALVES, templates, unit) : null
      const matches = found?.matches ?? []
      // The icon as it looks on this screen — kept so a correction by the user can teach it (learned.ts).
      const w = found?.window ?? { cx, cy: cy - 5 * (unit / 71), half: 0.33 * unit, aspect: 1 }
      patches.push(lumPatch(img, w.cx, w.cy, w.half, K, w.aspect))
      const f: CellFeatures = {
        detail,
        bestRoom: matches[0]?.id ?? null,
        bestScore: matches[0]?.score ?? 0,
        secondRoom: matches[1]?.id ?? null,
        secondScore: matches[1]?.score ?? 0,
        ...corridorFeatures(img, g, cx, cy),
      }
      features.push(f)
    }
  }
  const sortedBg = features.map((f) => f.bg).sort((a, b) => a - b)
  const darkLevel = sortedBg[Math.floor(sortedBg.length / 2)]!
  const cells = features.map((f, i) => classify(i % GRID_SIZE, Math.floor(i / GRID_SIZE), f, darkLevel))
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now()
  return { geometry: g, cells, features, patches, fit: usable, ms: Math.round(t1 - t0) }
}
