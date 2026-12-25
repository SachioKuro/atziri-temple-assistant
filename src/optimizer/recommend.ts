import type { TempleState } from '../domain/types'
import { cellIndex, cellLabel } from '../domain/coords'
import { CHECKED_VERSIONS, versionChecked } from '../domain/catalog'
import { parseCard } from '../domain/cards'
import { medallionCard } from '../domain/medallions'
import { checkPlacement, placementContext } from '../placement/legality'
import { deriveTemple } from '../engine/derive'
import { RAC_EARLY, bossContext, evalBossRush, routePreview } from './bossRush'
import { evalFarming, farmContext } from './farming'
import { type CandidateEval, type Confidence, type Recommendation, compareKeys } from './types'

const LEVELS: Confidence[] = ['low', 'medium', 'high']
const ALTERNATIVES = 4
const UNVERIFIED = 3

function sortEvals(list: CandidateEval[]): CandidateEval[] {
  return list.sort((a, b) => compareKeys(a.keys, b.keys) || cellIndex(a.x, a.y) - cellIndex(b.x, b.y))
}

/**
 * Best-next-move for one card (docs/architecture.md §7): every strict-legal cell is simulated
 * with the rules engine and ranked by the objective; nothing is guessed.
 */
export function recommendCard(state: TempleState, code: string, from: 'hand' | 'medallion' = 'hand'): Recommendation | null {
  const card = parseCard(code)
  if (!card) return null
  const base = deriveTemple(state)
  const ctx = placementContext(state)
  const boss = state.objective === 'boss_rush' ? bossContext(state, base) : null
  const farm = state.objective === 'farming' ? farmContext(state, base) : null

  const evals: CandidateEval[] = []
  for (const c of state.grid) {
    if (c.kind !== 'empty') continue
    const v = checkPlacement(ctx, card, c.x, c.y)
    const world = v.strict.legal ? 'strict' : v.lenient.legal ? 'lenient' : null
    if (!world) continue
    evals.push(boss ? evalBossRush(state, boss, card, c.x, c.y, world) : evalFarming(state, farm!, card, c.x, c.y, world))
  }
  const strict = sortEvals(evals.filter((e) => e.world === 'strict'))
  const lenient = sortEvals(evals.filter((e) => e.world === 'lenient'))
  const best = strict[0] ?? null
  const heldBack = boss ? strict.find((e) => e.tags.some((t) => t.text === RAC_EARLY)) : undefined

  // ---- confidence (architecture §7.3)
  const notes: string[] = []
  let level = 2
  if (!best) {
    level = 0
    notes.push('No cell passes every audited rule.')
  } else if (boss) {
    if (card.type === 'room') {
      level = 1
      notes.push('Where to put a room in a Boss Rush follows community heuristics (STRAT-BR-1/2), not game rules.')
    } else notes.push('Road progress is computed exactly from audited link rules (an exact Steiner tree on the grid).')
  } else {
    level = 1
    notes.push('Farming value is an ordinal model of documented room contents — not prices or profit.')
  }
  if (best?.uncertain) {
    level = Math.min(level, boss ? 1 : 0)
    notes.push('The evaluation depends on order-dependent or unverified outcomes.')
  }
  if (base.warnings.some((w) => w.severity === 'warn')) {
    level = Math.max(0, level - 1)
    notes.push('Your temple input disagrees with the rules somewhere (see Temple check).')
  }
  if (!versionChecked(state.gameVersion)) {
    level = 0
    notes.push(`Game version ${state.gameVersion} is not one the rules are checked for (${CHECKED_VERSIONS.join(', ')}); rules may have changed.`)
  }

  const advice = [...(boss?.advice ?? [])]
  if (best && !best.beneficial) {
    advice.push(
      from === 'medallion'
        ? 'This room brings little for the current goal right now — you can keep the medallion unused.'
        : 'This card brings little for the current goal. Unused cards are discarded when you run the temple (CARD-1), but at least one card must be placed (CARD-7).',
    )
  }
  if (!best && lenient.length > 0) advice.push(`${lenient.length} cell(s) would be legal only under unverified rules — check in game before relying on them.`)

  const objective = state.objective === 'boss_rush' ? 'Boss Rush' : `Farming (${state.farmingTarget.replace('_', ' ')})`
  const headline = !best
    ? 'No verified legal cell for this card'
    : best === heldBack
      ? `Skip it: at ${cellLabel(best.x, best.y)} it would link the Royal Access Chamber before Atziri`
      : `${best.beneficial ? 'Place at' : 'Optional: place at'} ${cellLabel(best.x, best.y)} — ${best.summary}`

  return {
    card: code,
    objective: state.objective,
    best,
    alternatives: strict.slice(1, 1 + ALTERNATIVES),
    unverified: lenient.slice(0, UNVERIFIED),
    legalCount: strict.length,
    headline,
    confidence: LEVELS[level]!,
    confidenceNotes: notes,
    label: `Best of ${strict.length} verified legal cell(s) for this card under ${objective} scoring. The search covers every cell for this one move; the objective itself is a transparent heuristic, not a guarantee for the whole temple.`,
    advice,
    route: boss ? routePreview(boss) : undefined,
    ...(heldBack ? { heldBack } : {}),
  }
}

export interface HandHint {
  index: number
  code: string
  cell: string | null
  beneficial: boolean
  summary: string
  star: boolean
  finishesRoute?: boolean
}

export interface MedallionFinish {
  medallionKey: string
  code: string
  x: number
  y: number
  summary: string
}

export interface MedallionHint {
  cell: string | null
  beneficial: boolean
  summary: string
  finish?: MedallionFinish
}

/** Only use a saved item for a known boss objective. Keep it when a card can finish for free. */
export function medallionFinishes(hints?: ReadonlyMap<string, MedallionHint>, hand: readonly HandHint[] = []): MedallionFinish[] {
  if (!hints || hand.some(h => h.finishesRoute)) return []
  return [...hints.values()].flatMap(h => h.finish ? [h.finish] : [])
}

/** Best move of each kind of Uromoti's Medallion held (placed like a Room Card, MED-1), by medallion key. */
export function recommendMedallions(state: TempleState): Map<string, MedallionHint> {
  const out = new Map<string, MedallionHint>()
  if (!Object.keys(state.medallions).some(key => medallionCard(key))) return out
  const boss = state.objective === 'boss_rush' ? bossContext(state) : null
  const canFinish = boss && (boss.phase === 'connect_rac' || boss.phase === 'reach_atziri' ||
    (boss.phase === 'get_key' && (state.templeAreaLevel ?? 0) >= 75))
  for (const key of Object.keys(state.medallions)) {
    const code = medallionCard(key)
    if (!code || !(state.medallions[key] > 0)) continue
    const b = recommendCard(state, code, 'medallion')?.best ?? null
    const finish = canFinish && b?.finishesRoute && b.beneficial
      ? { medallionKey: key, code, x: b.x, y: b.y, summary: b.summary }
      : undefined
    out.set(key, { cell: b ? cellLabel(b.x, b.y) : null, beneficial: b?.beneficial ?? false, summary: b ? b.summary : 'no verified cell', finish })
  }
  return out
}

/** "Which card first?" — the best move of every card, with the most valuable one starred. */
export function recommendHand(state: TempleState): HandHint[] {
  const recs = state.cards.map((code) => recommendCard(state, code))
  let starIndex = -1
  let starValue = 0
  recs.forEach((r, i) => {
    const v = r?.best?.beneficial ? r.best.handValue : 0
    if (v > starValue + 1e-9) {
      starValue = v
      starIndex = i
    }
  })
  return state.cards.map((code, i) => {
    const b = recs[i]?.best ?? null
    return {
      index: i,
      code,
      cell: b ? cellLabel(b.x, b.y) : null,
      beneficial: b?.beneficial ?? false,
      summary: b ? b.summary : 'no verified cell',
      star: i === starIndex,
      finishesRoute: b?.finishesRoute,
    }
  })
}
