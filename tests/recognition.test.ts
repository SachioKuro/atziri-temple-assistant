import { describe, expect, it } from 'vitest'
import { type ConsoleGeometry, NO_ADJUST, type Recognition, TEMPLATE_K, cellCenter, consoleGeometry, recognizeConsole } from '../src/recognition/console'
import { type RgbaImage, makeTemplate } from '../src/recognition/image'
import { draftTemple } from '../src/recognition/draft'
import { createEmptyTemple, getCell } from '../src/domain/state'
import { at } from './helpers'

const W = 2000
const H = 1125

function blank(w: number, h: number, v: number): RgbaImage {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) data.set([v, v, v, 255], i * 4)
  return { width: w, height: h, data }
}

function put(img: RgbaImage, x: number, y: number, v: number) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return
  img.data.set([v, v, v, 255], (y * img.width + x) * 4)
}

/** Paints a cell pixel by pixel from its grid-local coordinates (u east, v north, each −0.5…0.5). */
function paintCell(img: RgbaImage, g: ConsoleGeometry, label: string, shade: (u: number, v: number) => number | null) {
  const { x, y } = at(label)
  const [cx, cy] = cellCenter(g, x, y)
  const [ex, ey] = g.east
  const [nx, ny] = g.north
  const det = ex * ny - ey * nx
  for (let py = Math.floor(cy - 50); py <= cy + 50; py++) {
    for (let px = Math.floor(cx - 60); px <= cx + 60; px++) {
      const dx = px - cx
      const dy = py - cy
      const u = (dx * ny - dy * nx) / det
      const v = (ex * dy - ey * dx) / det
      if (Math.abs(u) > 0.5 || Math.abs(v) > 0.5) continue
      const s = shade(u, v)
      if (s !== null) put(img, px, py, s)
    }
  }
}

/** A Path tile: bright crossing plus corridors towards each exit. */
function paintPath(img: RgbaImage, g: ConsoleGeometry, label: string, exits: string) {
  paintCell(img, g, label, (u, v) => {
    const w = 0.13
    if (Math.abs(u) <= w && Math.abs(v) <= w) return 70
    if (exits.includes('N') && v > 0 && Math.abs(u) <= w) return 62
    if (exits.includes('S') && v < 0 && Math.abs(u) <= w) return 62
    if (exits.includes('E') && u > 0 && Math.abs(v) <= w) return 62
    if (exits.includes('W') && u < 0 && Math.abs(v) <= w) return 62
    return null
  })
}

function icon(pattern: (dx: number, dy: number) => number): RgbaImage {
  const img: RgbaImage = { width: 59, height: 59, data: new Uint8ClampedArray(59 * 59 * 4) }
  for (let y = 0; y < 59; y++) {
    for (let x = 0; x < 59; x++) {
      const dx = x - 29.5
      const dy = y - 29.5
      const inside = Math.hypot(dx, dy) <= 27
      const v = pattern(dx, dy)
      img.data.set([v, v, v, inside ? 255 : 0], (y * 59 + x) * 4)
    }
  }
  return img
}

const RING = icon((dx, dy) => {
  const r = Math.hypot(dx, dy)
  return r > 17 && r < 24 ? 220 : Math.abs(dx - dy) < 4 ? 180 : 35
})
const STRIPES = icon((dx) => (Math.floor((dx + 30) / 8) % 2 ? 200 : 40))

/** A room tile: light frame across the tile, the icon drawn upright on top. */
function paintRoom(img: RgbaImage, g: ConsoleGeometry, label: string, ic: RgbaImage) {
  paintCell(img, g, label, () => 75)
  const { x, y } = at(label)
  const [cx, cy] = cellCenter(g, x, y)
  const half = 0.33 * Math.hypot(g.east[0], g.east[1])
  for (let py = Math.floor(cy - half); py <= cy + half; py++) {
    for (let px = Math.floor(cx - half); px <= cx + half; px++) {
      const ix = Math.round(((px - cx) / half) * 29.5 + 29.5)
      const iy = Math.round(((py - cy) / half) * 29.5 + 29.5)
      if (ix < 0 || iy < 0 || ix > 58 || iy > 58) continue
      const o = (iy * 59 + ix) * 4
      if (ic.data[o + 3]! > 127) put(img, px, py, ic.data[o]!)
    }
  }
}

describe('console geometry', () => {
  it('matches the cell centres measured on a 2000×1125 capture and scales with the height', () => {
    const g = consoleGeometry(W, H)
    expect(cellCenter(g, at('E5').x, at('E5').y)).toEqual([1000, 545])
    const [gx, gy] = cellCenter(g, at('G8').x, at('G8').y)
    expect(Math.abs(gx - 1270)).toBeLessThan(4)
    expect(Math.abs(gy - 499)).toBeLessThan(6)
    const big = consoleGeometry(2560, 1440)
    const [bx, by] = cellCenter(big, at('E5').x, at('E5').y)
    expect(bx).toBe(1280)
    expect(by).toBeCloseTo(545 * 1.28, 5)
  })
})

describe('recognition (synthetic console)', () => {
  const g = consoleGeometry(W, H)
  const img = blank(W, H, 18)
  paintRoom(img, g, 'D2', RING)
  paintRoom(img, g, 'G6', STRIPES)
  paintPath(img, g, 'E1', 'NS')
  paintPath(img, g, 'E2', 'NESW')
  paintPath(img, g, 'F4', 'NE')
  const templates = [makeTemplate('ring_room', RING, TEMPLATE_K)!, makeTemplate('stripe_room', STRIPES, TEMPLATE_K)!]
  const r = recognizeConsole(img, templates, NO_ADJUST, null)
  const cell = (label: string) => r.cells.find((c) => c.x === at(label).x && c.y === at(label).y)!

  it('finds rooms by their icon, confidently', () => {
    expect(cell('D2')).toMatchObject({ kind: 'room', roomId: 'ring_room' })
    expect(cell('G6')).toMatchObject({ kind: 'room', roomId: 'stripe_room' })
    expect(cell('D2').confidence).toBeGreaterThanOrEqual(0.5)
  })

  it('reads Path shapes from the corridors', () => {
    expect(cell('E1')).toMatchObject({ kind: 'path', exits: ['N', 'S'] })
    expect(cell('E2')).toMatchObject({ kind: 'path', exits: ['N', 'E', 'S', 'W'] })
    expect(cell('F4')).toMatchObject({ kind: 'path', exits: ['N', 'E'] })
  })

  it('everything else is confidently empty', () => {
    const others = r.cells.filter((c) => !['D2', 'G6', 'E1', 'E2', 'F4'].some((l) => at(l).x === c.x && at(l).y === c.y))
    expect(others.every((c) => c.kind === 'empty')).toBe(true)
    expect(others.every((c) => c.confidence >= 0.5)).toBe(true)
  })

  it('look-alike icons sharing one frame (like the reward vaults) are told apart by their centre', () => {
    const framed = (centre: (dx: number, dy: number) => number) => icon((dx, dy) => (Math.hypot(dx, dy) > 17 ? (Math.floor(Math.atan2(dy, dx) * 4) % 2 ? 210 : 120) : centre(dx, dy)))
    const CROSS = framed((dx, dy) => (Math.abs(dx) < 3 || Math.abs(dy) < 3 ? 230 : 30))
    const DOT = framed((dx, dy) => (Math.hypot(dx, dy) < 7 ? 230 : 30))
    const shot = blank(W, H, 18)
    paintRoom(shot, g, 'C5', CROSS)
    paintRoom(shot, g, 'G4', DOT)
    const cells = recognizeConsole(shot, [makeTemplate('cross_vault', CROSS, TEMPLATE_K)!, makeTemplate('dot_vault', DOT, TEMPLATE_K)!], NO_ADJUST, null).cells
    const at2 = (l: string) => cells.find((c) => c.x === at(l).x && c.y === at(l).y)
    expect(at2('C5')).toMatchObject({ kind: 'room', roomId: 'cross_vault' })
    expect(at2('G4')).toMatchObject({ kind: 'room', roomId: 'dot_vault' })
  })

  it('the light outline on the tile under the mouse is not a Path: the tile stays empty, flagged for checking', () => {
    const shot = blank(W, H, 18)
    paintCell(shot, g, 'I3', (u, v) => (Math.max(Math.abs(u), Math.abs(v)) > 0.43 ? 95 : null))
    paintPath(shot, g, 'E1', 'NS')
    const cells = recognizeConsole(shot, templates, NO_ADJUST, null).cells
    const c = cells.find((x) => x.x === at('I3').x && x.y === at('I3').y)!
    expect(c.kind).toBe('empty')
    expect(c.confidence).toBeLessThan(0.5)
    expect(cells.find((x) => x.x === at('E1').x && x.y === at('E1').y)).toMatchObject({ kind: 'path', exits: ['N', 'S'] })
  })

  it('a framed tile with an unknown icon is still a room, flagged for checking', () => {
    const odd = blank(W, H, 18)
    paintRoom(odd, g, 'C5', icon((dx, dy) => (Math.abs(dx) < 6 || Math.abs(dy) < 6 ? 210 : 50)))
    const c = recognizeConsole(odd, templates, NO_ADJUST, null).cells.find((x) => x.x === at('C5').x && x.y === at('C5').y)!
    expect(c.kind).toBe('room')
    expect(c.confidence).toBeLessThan(0.5)
  })
})

describe('draft from a recognition (MVP tests 17–18)', () => {
  const base = { ...createEmptyTemple(), cards: ['garrison'], objective: 'farming' as const }
  const g = consoleGeometry(W, H)
  const empty = (x: number, y: number) => ({ x, y, kind: 'empty' as const, confidence: 1 })
  function recognition(over: Record<string, Recognition['cells'][number]>): Recognition {
    const cells: Recognition['cells'] = []
    for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) cells.push(empty(x, y))
    for (const [label, c] of Object.entries(over)) {
      const p = at(label)
      cells[p.y * 9 + p.x] = { ...c, x: p.x, y: p.y }
    }
    return { geometry: g, cells, features: [], patches: [], fit: null, ms: 0 }
  }

  it('produces the same schema as manual input, unconfirmed, and keeps the hand and settings', () => {
    const d = draftTemple(
      recognition({
        E1: { x: 0, y: 0, kind: 'path', exits: ['N', 'S'], confidence: 0.9 },
        D2: { x: 0, y: 0, kind: 'room', roomId: 'garrison', score: 0.8, runnerUp: 'smithy', confidence: 0.9 },
        B4: { x: 0, y: 0, kind: 'room', roomId: 'currency_vault', score: 0.5, runnerUp: 'tablets_vault', confidence: 0 },
      }),
      base,
    )
    expect(d.result.ok).toBe(true)
    if (!d.result.ok) return
    expect(getCell(d.result.state, at('E1').x, at('E1').y)).toMatchObject({ kind: 'path', pathExits: ['N', 'S'], confirmedByUser: false })
    expect(getCell(d.result.state, at('B4').x, at('B4').y)).toMatchObject({ kind: 'special', roomId: 'currency_vault' })
    expect(d.result.state.cards).toEqual(['garrison'])
    expect(d.result.state.objective).toBe('farming')
    expect(d.check).toEqual(['B4'])
  })

  it("GRID-7: two Architect matches keep the stronger one; the other falls back to its runner-up", () => {
    const d = draftTemple(
      recognition({
        D7: { x: 0, y: 0, kind: 'room', roomId: 'architect_chamber', score: 0.7, runnerUp: 'commander', confidence: 0.6 },
        H3: { x: 0, y: 0, kind: 'room', roomId: 'architect_chamber', score: 0.6, runnerUp: 'smithy', confidence: 0.5 },
      }),
      base,
    )
    expect(d.result.ok).toBe(true)
    if (!d.result.ok) return
    expect(d.result.state.architect).toMatchObject(at('D7'))
    expect(getCell(d.result.state, at('H3').x, at('H3').y).roomId).toBe('smithy')
    expect(d.check).toContain('H3')
  })
})
