import type { TempleState } from '../domain/types'
import { parseCard } from '../domain/cards'
import { DIRS, FOYER_ADJACENT, cellIndex, cellLabel, inGrid, step as stepFrom } from '../domain/coords'
import { applyPlacement } from '../placement/apply'
import { type PlacementPiece, spendPiece } from '../placement/pieces'
import { type DerivedTemple, deriveTemple } from '../engine/derive'
import { bossContext, racLinkedAlone } from './bossRush'
import { type ArchitectAdvice, architectAdvice } from './architect'
import { smithyCounts } from './smithy'
import { templeValue } from './farming'
import { medallionFinishes, recommendCard, recommendMedallions } from './recommend'
import { type CandidateEval, compareKeys } from './types'

export interface PlanStep extends PlacementPiece {
  summary: string
}

export interface SkippedCard {
  code: string
  /** Why it has no useful cell once the plan is placed. */
  why: string
}

export interface HandPlan {
  steps: PlanStep[]
  /** Forecast for the preview only. The live advice still uses the committed grid. */
  architect?: ArchitectAdvice
  /** Cards left in the hand: no cell helps the objective once the plan is placed. */
  kept: string[]
  /** The same cards with the reason, one entry per kind of card. */
  skipped: SkippedCard[]
  /** End-state ranking keys (larger is better), see `outcome`. */
  keys: number[]
  /** Human summary of the end state, e.g. "Road 9 → 3" or "+14.5 pts". */
  result: string
  /**
   * Set when no card advances the goal: why, in order. `steps` then holds at most one placement —
   * the one that does the least harm, because the game runs the temple only with a card placed (CARD-7).
   */
  stall?: { reasons: string[] }
}

const PHASE_RANK = { no_architect: 0, get_key: 1, place_rac: 2, connect_rac: 3, reach_atziri: 4 } as const

/**
 * Whole-temple comparison of where a plan ends: Boss Rush = phase, then no Royal Access Chamber linked
 * before Atziri (it would burn when you leave, PROG-4), then fewer placements left (the road to Atziri
 * first while the Architect is alive, STRAT-BR-6); Farming = temple value.
 */
function outcome(state: TempleState): { keys: number[]; roomsOnRoute?: number; text: (start: number[]) => string } {
  const derived = deriveTemple(state)
  if (state.objective === 'boss_rush') {
    const ctx = bossContext(state, derived)
    const left = ctx.plan ? ctx.plan.placements : 99
    const safe = racLinkedAlone(state, derived) ? 0 : 1
    if (ctx.phase === 'get_key') {
      const road = ctx.roadPlan ? ctx.roadPlan.placements : 99
      return {
        keys: [PHASE_RANK[ctx.phase], safe, -road, -left],
        roomsOnRoute: ctx.plan?.roomsOnRoute,
        text: (start) => {
          const [road0, left0] = [-start[2]!, -start[3]!]
          const [arch0, arch1] = [left0 - road0, left - road]
          if (road0 === 0 && road === 0) return `Architect ${arch0} → ${arch1}`
          return `Road ${road0} → ${road}${arch0 !== arch1 ? ` · Architect +${arch0} → +${arch1}` : ''}`
        },
      }
    }
    return {
      keys: [PHASE_RANK[ctx.phase], safe, -left],
      roomsOnRoute: ctx.plan?.roomsOnRoute,
      text: (start) => `Road ${-start[2]!} → ${left}${safe ? '' : ' · Royal Access burns'}`,
    }
  }
  const value = templeValue(state, derived, state.farmingTarget, 'strict').total
  if (state.farmingTarget === 'smithy') {
    const { ready, maxed } = smithyCounts(state, derived)
    return { keys: [ready, maxed, value], text: start => `III+ ${start[0]} → ${ready} · IV ${start[1]} → ${maxed}` }
  }
  return { keys: [value], text: (start) => `+${(value - start[0]!).toFixed(1)} pts` }
}

function place(state: TempleState, step: PlacementPiece): TempleState {
  const rest = spendPiece(state, step)
  if (!rest) throw new Error('The planned piece is missing from inventory')
  return applyPlacement(rest, parseCard(step.code)!, step.x, step.y).state
}

/** The card worth placing next and where (the ★ of the hand), or null when no card helps any more. */
function bestMove(state: TempleState): { code: string; best: CandidateEval } | null {
  let pick: { code: string; best: CandidateEval } | null = null
  for (const code of new Set(state.cards)) {
    const best = recommendCard(state, code)?.best
    if (!best?.beneficial) continue
    if (!pick || best.handValue > pick.best.handValue + 1e-9) pick = { code, best }
  }
  return pick
}

function greedy(state: TempleState, first?: PlanStep, preferredMedallion?: string | null): { steps: PlanStep[]; end: TempleState } {
  let s = state
  const steps: PlanStep[] = []
  if (first) {
    s = place(s, first)
    steps.push(first)
  }
  for (let move = bestMove(s); move; move = bestMove(s)) {
    const step = { code: move.code, x: move.best.x, y: move.best.y, summary: move.best.summary }
    steps.push(step)
    s = place(s, step)
  }
  // Cards expire. Recompute the final gap after placing them, and only spend a
  // saved Uromoti if it completes the route. Two alternatives are never stacked.
  if (s.objective === 'boss_rush') {
    const options = medallionFinishes(recommendMedallions(s))
    const finish = options.find(f => f.medallionKey === preferredMedallion) ?? options[0]
    if (finish) {
      steps.push(finish)
      s = place(s, finish)
    }
  }
  return { steps, end: s }
}

/**
 * Where the planned road meets what is built: empty road cells next to a Path linked to the Foyer
 * (or the cell in front of the Foyer), with the neighbours a new Path there must face (PLACE-2).
 */
function roadEnds(state: TempleState, derived: DerivedTemple, cells: readonly number[]): Array<{ at: string; toward: string[] }> {
  const out: Array<{ at: string; toward: string[] }> = []
  for (const i of [...cells].sort((a, b) => a - b)) {
    const c = state.grid[i]!
    const toward: string[] = []
    if (c.x === FOYER_ADJACENT.x && c.y === FOYER_ADJACENT.y) toward.push('the Foyer')
    for (const d of DIRS) {
      const nb = stepFrom(c, d)
      if (!inGrid(nb.x, nb.y)) continue
      const j = cellIndex(nb.x, nb.y)
      if (state.grid[j]!.kind === 'path' && derived.reachStrict.has(j)) toward.push(cellLabel(nb.x, nb.y))
    }
    if (toward.length > 0) out.push({ at: cellLabel(c.x, c.y), toward })
  }
  return out
}

/** A card of the hand that would link the Royal Access Chamber before Atziri, and where (PROG-4). */
function heldBack(state: TempleState): { code: string; at: string } | null {
  for (const code of new Set(state.cards)) {
    const h = recommendCard(state, code)?.heldBack
    if (h) return { code, at: cellLabel(h.x, h.y) }
  }
  return null
}

/** Why no card of the hand moves a Boss Rush forward. */
function bossStallReasons(state: TempleState, derived: DerivedTemple): string[] {
  const ctx = bossContext(state, derived)
  const held = heldBack(state)
  // While the Architect is alive the road to Atziri comes first (STRAT-BR-6); a held-back Royal Access
  // Chamber waits for it too (PROG-4).
  const roadOnly = (ctx.phase === 'get_key' || held !== null) && ctx.roadPlan && ctx.roadPlan.placements > 0
  const plan = roadOnly ? ctx.roadPlan : ctx.plan
  const cards = state.cards.map(parseCard)
  const reasons: string[] = []
  if (held) reasons.push(`${held.at} would link the Royal Access Chamber, but not Atziri — it would burn when you leave (PROG-4). Link it in a run that reaches her.`)
  if (!plan) reasons.push(`No road can link ${ctx.targetNames.join(' + ')} to the Foyer — check the grid (Temple check).`)
  else if (plan.placements === 0) reasons.push('The road is complete — Paths add nothing now.')
  else if (cards.some((c) => c?.type === 'path')) {
    // A new Path must face a Path or the Foyer (PLACE-2).
    const ends = roadEnds(state, derived, plan.emptyCells).slice(0, 3)
    if (ends.length === 1) reasons.push(`The road goes on at ${ends[0]!.at}: a Path there needs an exit toward ${ends[0]!.toward.join(' or ')} — none of your Paths has one.`)
    else if (ends.length > 1) reasons.push(`The road goes on at ${ends.map((e) => `${e.at} (exit toward ${e.toward.join(' or ')})`).join(' or ')} — none of your Paths fits.`)
    else reasons.push('None of your Paths fits a cell next to the built road.')
  }
  if (cards.some((c) => c?.type === 'room')) reasons.push('No room in this hand can finish the route safely.')
  return reasons
}

/**
 * The one placement that does the least harm when nothing helps: a card whose best cell carries no
 * risk, the most valuable room first (Boss Rush spends spare placements on side rooms — strategy
 * priority 4), then hand order.
 */
function leastHarm(state: TempleState, derived: DerivedTemple): PlanStep | null {
  const target = state.objective === 'boss_rush' && state.farmingTarget === 'smithy' ? 'balanced' : state.farmingTarget
  const base = templeValue(state, derived, target, 'strict').total
  let pick: { step: PlanStep; value: number } | null = null
  for (const code of new Set(state.cards)) {
    const best = recommendCard(state, code)?.best
    if (!best || best.risks.length > 0) continue
    const after = place(state, { code, x: best.x, y: best.y })
    const value = templeValue(after, deriveTemple(after), target, 'strict').total - base
    if (!pick || value > pick.value + 1e-9) pick = { step: { code, x: best.x, y: best.y, summary: best.summary }, value }
  }
  return pick?.step ?? null
}

/** Why a card has no useful cell in `state` (the temple the plan leaves behind). */
function skipReason(state: TempleState, code: string): string {
  const card = parseCard(code)
  const r = recommendCard(state, code)
  if (!card || !r) return 'Unknown card.'
  if (!r.best) {
    if (card.type === 'restricted') {
      return state.grid.some((c) => c.kind === 'empty' && c.restrictedSlot) ? 'None of the marked tiles can take it.' : 'Goes only on tiles the console offers — none are marked (PLACE-7).'
    }
    return card.type === 'path' ? 'No free cell where an exit faces a Path (PLACE-2).' : 'No free cell next to a Path or a matching room (PLACE-3).'
  }
  if (state.objective === 'farming') return state.farmingTarget === 'smithy' ? 'No useful Smithy placement or support here.' : 'No cell adds value.'
  if (r.heldBack && !r.best.beneficial) return `At ${cellLabel(r.heldBack.x, r.heldBack.y)} it would link the Royal Access Chamber before Atziri — it burns when you leave (PROG-4).`
  if (card.type === 'path') return r.route?.placements === 0 ? 'The road is complete.' : 'No cell brings the road closer.'
  if (card.type === 'room') return 'No spot beside the road or safe way to finish the route.'
  return 'Cannot be linked from any marked tile.'
}

function skippedCards(end: TempleState): SkippedCard[] {
  return [...new Set(end.cards)].map((code) => ({ code, why: skipReason(end, code) }))
}

/**
 * Which hand card each plan step uses (the first unused card with the same code) — the rest are
 * skipped. `roles[i]` is the step number (1-based) and cell for card i, or null.
 */
export function planRoles(cards: readonly string[], steps: readonly PlanStep[]): Array<{ n: number; cell: string } | null> {
  const roles: Array<{ n: number; cell: string } | null> = cards.map(() => null)
  steps.forEach((s, k) => {
    if (s.medallionKey) return
    const i = cards.findIndex((c, j) => c === s.code && roles[j] === null)
    if (i >= 0) roles[i] = { n: k + 1, cell: cellLabel(s.x, s.y) }
  })
  return roles
}

function stalled(state: TempleState): HandPlan {
  const derived = deriveTemple(state)
  const reasons = state.objective === 'boss_rush' ? bossStallReasons(state, derived) : ['No card raises the temple value from any legal cell right now.']
  const step = leastHarm(state, derived)
  const end = step ? place(state, step) : state
  return {
    steps: step ? [step] : [], kept: end.cards, skipped: skippedCards(end), keys: outcome(end).keys,
    result: 'No progress', stall: { reasons }, architect: architectAdvice(end),
  }
}

/**
 * Places the whole hand: every card's best first move is tried, the rest follows the ★ order
 * (the same choice as step-by-step play), and plans are compared on the temple they leave
 * behind — so a Path that opens a better spot for a room can go first. A heuristic over move
 * orders, not an exhaustive search of every cell combination. When no card helps, the plan says
 * why and offers the least harmful single placement instead. An empty hand can still
 * have a finishing move from a held Uromoti.
 */
export function planHand(state: TempleState, preferredMedallion?: string | null): HandPlan | null {
  if (!state.cards.length && (state.objective !== 'boss_rush' || !Object.keys(state.medallions).length)) return null
  const firsts: PlanStep[] = []
  for (const code of new Set(state.cards)) {
    const rec = recommendCard(state, code)
    if (!rec?.best) continue
    // A second anchor can leave room to share the Workshop or Dynamo later in this hand.
    const options = state.objective === 'farming' && state.farmingTarget === 'smithy'
      ? [rec.best, ...rec.alternatives.slice(0, 1)] : [rec.best]
    for (const move of options) {
      if (move.beneficial) firsts.push({ code, x: move.x, y: move.y, summary: move.summary })
    }
  }
  const start = outcome(state)
  let chosen: { steps: PlanStep[]; end: TempleState; keys: number[]; text: string } | null = null
  for (const first of firsts.length ? firsts : [undefined]) {
    const run = greedy(state, first, preferredMedallion)
    if (!run.steps.length) return state.cards.length ? stalled(state) : null
    const o = outcome(run.end)
    // On equal progress, keep saved items first, then prefer Paths to rooms on the route.
    const keys = [...o.keys, run.steps.some(s => s.medallionKey) ? -1 : 0, -(o.roomsOnRoute ?? 0), -run.steps.length]
    if (!chosen || compareKeys(keys, chosen.keys) < 0) {
      chosen = { ...run, keys, text: o.text(start.keys) }
    }
  }
  const { steps, end, keys, text } = chosen!
  return { steps, kept: end.cards, skipped: skippedCards(end), keys, result: text, architect: architectAdvice(end) }
}
