import type { Objective } from '../domain/types'
import type { RuleId } from '../data/rules'

export type Confidence = 'high' | 'medium' | 'low'

export interface ScorePart {
  label: string
  value: string
  /** Higher-priority keys decide first (lexicographic order). */
  priority?: number
}

/** Short chip for the compact UI; the full sentence lives in `title`. */
export interface Tag {
  text: string
  tone: 'good' | 'warn' | 'info'
  title?: string
}

export interface CandidateEval {
  x: number
  y: number
  /** strict = passes every audited rule; lenient = legal only if an unverified rule allows it. */
  world: 'strict' | 'lenient'
  /** Ranking keys, larger is better, compared left to right (no hidden weights). */
  keys: number[]
  /** One-line summary of why this cell scores as it does. */
  summary: string
  /** Compact chips: effects, risks and key facts. */
  tags: Tag[]
  breakdown: ScorePart[]
  reasons: string[]
  effects: string[]
  risks: string[]
  ruleRefs: RuleId[]
  /** The evaluation relies on order-dependent or unverified outcomes. */
  uncertain: boolean
  /** Does this placement actually help the objective (false → "optional / can be skipped"). */
  beneficial: boolean
  /** This placement finishes the current Boss Rush route, including the return link to the Foyer. */
  finishesRoute?: boolean
  /** Comparable across different cards of the hand ("which card first?"). */
  handValue: number
}

export interface RoutePreview {
  placements: number
  emptyCells: number[]
  targets: string[]
  /** While the Architect is alive: placements for the road to Atziri alone (it comes first, STRAT-BR-6). */
  toAtziri?: number
}

export interface Recommendation {
  card: string
  objective: Objective
  best: CandidateEval | null
  alternatives: CandidateEval[]
  unverified: CandidateEval[]
  /** Number of strict-legal cells that were evaluated (the search is exhaustive for one move). */
  legalCount: number
  headline: string
  confidence: Confidence
  confidenceNotes: string[]
  /** Honest label — a single-move search under a heuristic objective is never "the optimal temple". */
  label: string
  advice: string[]
  route?: RoutePreview
  /** A cell held back on purpose: it would link the Royal Access Chamber before Atziri (PROG-4). */
  heldBack?: CandidateEval
}

export function compareKeys(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (b[i] ?? 0) - (a[i] ?? 0)
    if (Math.abs(d) > 1e-9) return d
  }
  return 0
}
