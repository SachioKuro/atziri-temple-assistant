import type { TempleState } from '../domain/types'
import { ATZIRI_ADJACENT, FOYER_ADJACENT, cellIndex, cellLabel, gridNeighbours } from '../domain/coords'
import { getRoom, tierDef } from '../domain/catalog'
import type { Card } from '../domain/cards'
import { ATZIRI_NODE, FOYER_NODE } from '../graph/connections'
import { type RoutePlan, buildRouteGraph, steinerTree } from '../graph/routes'
import { applyPlacement } from '../placement/apply'
import { type DerivedTemple, deriveTemple } from '../engine/derive'
import type { RuleId } from '../data/rules'
import type { CandidateEval, RoutePreview, Tag } from './types'

export type BossPhase = 'get_key' | 'no_architect' | 'place_rac' | 'connect_rac' | 'reach_atziri'

export const PHASE_LABEL: Record<BossPhase, string> = {
  get_key: 'Reach the Architect',
  no_architect: "Mark the Architect's Chamber",
  place_rac: 'Place the Royal Access Chamber',
  connect_rac: 'Link Royal Access + Atziri',
  reach_atziri: 'Reach Atziri',
}

export interface BossContext {
  base: DerivedTemple
  phase: BossPhase
  terminals: number[]
  targetNames: string[]
  plan: RoutePlan | null
  /** Reach the Architect: the way to him alone, which comes before the rest of the road (PROG-1/5); null in other phases. */
  keyPlan: RoutePlan | null
  keyTerminals: number[] | null
  advice: string[]
}

/** Deterministic progression state machine (PROG-1..5, STRAT-BR-*). */
export function bossContext(state: TempleState, base: DerivedTemple = deriveTemple(state)): BossContext {
  const p = state.progression
  const rac = state.grid.find((c) => c.roomId === 'royal_access_chamber')
  const arch = state.grid.find((c) => c.roomId === 'architect_chamber')
  const terminals = [FOYER_NODE, ATZIRI_NODE]
  const targetNames = ["Atziri's Chamber"]
  const advice: string[] = []
  let phase: BossPhase

  const racDone = p.royalAccessCompleted || p.atziriUnlocked || rac?.completed === true
  if (rac && !racDone) {
    phase = 'connect_rac'
    terminals.push(cellIndex(rac.x, rac.y))
    targetNames.push(`Royal Access Chamber (${cellLabel(rac.x, rac.y)})`)
    advice.push('Link the Royal Access Chamber and Atziri\'s Chamber to the Foyer, complete the chamber, then fight Atziri (PROG-2/3).')
    advice.push('Accessible Restricted rooms destabilise when you leave — link the chamber in the run you fight Atziri (PROG-4).')
  } else if (racDone) {
    phase = 'reach_atziri'
    advice.push("Atziri's door is open — only the road to her chamber matters now.")
  } else if (p.royalAccessUnlocked) {
    phase = 'place_rac'
    advice.push("Place the Royal Access Chamber card on one of the tiles Xipocado's Console offers (mark them as Restricted slots).")
  } else if (arch) {
    phase = 'get_key'
    terminals.push(cellIndex(arch.x, arch.y))
    targetNames.push(`Architect's Chamber (${cellLabel(arch.x, arch.y)})`)
    advice.push(
      'Reach and defeat the Architect first — he gives the Royal Access Chamber card (PROG-1). Paths toward him rank first; where the way is shared, the road to Atziri grows with it (STRAT-BR-1).',
    )
    if (state.templeAreaLevel === undefined) advice.push('Set the temple area level: the Royal Access Chamber is only offered at 75+ (CARD-6).')
    else if (state.templeAreaLevel < 75) advice.push(`Temple area level ${state.templeAreaLevel} < 75: the Architect will NOT offer the Royal Access Chamber (CARD-6).`)
  } else {
    phase = 'no_architect'
    advice.push("Mark the Architect's Chamber in Edit mode — its position is an input and is never guessed (GRID-7). Until then only the road to Atziri is planned.")
  }

  const rg = buildRouteGraph(state, base.graph)
  const keyTerminals = phase === 'get_key' && arch ? [FOYER_NODE, cellIndex(arch.x, arch.y)] : null
  return { base, phase, terminals, targetNames, plan: steinerTree(rg, terminals), keyPlan: keyTerminals && steinerTree(rg, keyTerminals), keyTerminals, advice }
}

export function routePreview(ctx: BossContext): RoutePreview | undefined {
  if (!ctx.plan) return undefined
  return { placements: ctx.plan.placements, emptyCells: ctx.plan.emptyCells, targets: ctx.targetNames, ...(ctx.keyPlan ? { toArchitect: ctx.keyPlan.placements } : {}) }
}

/** Tier effects that make monsters tougher or more numerous; item rarity and experience from monsters do not count. */
const TOUGHER_MONSTERS = /Monsters have .*increased Effectiveness|Monster Packs|increased (?:Rare|Magic) Monsters/

function createsLoop(base: DerivedTemple, after: DerivedTemple, n: number): boolean {
  const linkedBefore = after.graph.adjacency.strict[n]!.filter((m) => base.reachStrict.has(m))
  return linkedBefore.length >= 2
}

function nextBuildable(after: DerivedTemple, state: TempleState, plan: RoutePlan): number {
  let count = 0
  for (const e of plan.emptyCells) {
    const c = state.grid[e]!
    const nearPath = gridNeighbours(c.x, c.y).some((nb) => {
      const i = cellIndex(nb.x, nb.y)
      return state.grid[i]!.kind === 'path' && after.reachStrict.has(i)
    })
    const nearFoyer = c.x === FOYER_ADJACENT.x && c.y === FOYER_ADJACENT.y
    if (nearPath || nearFoyer) count++
  }
  return count
}

export function evalBossRush(state: TempleState, ctx: BossContext, card: Card, x: number, y: number, world: 'strict' | 'lenient'): CandidateEval {
  const n = cellIndex(x, y)
  const applied = applyPlacement(state, card, x, y)
  const after = deriveTemple(applied.state)
  const terminals = card.type === 'restricted' ? [...ctx.terminals, n] : ctx.terminals
  const rg = buildRouteGraph(applied.state, after.graph)
  const plan = steinerTree(rg, terminals)
  const before = ctx.plan?.placements ?? Infinity
  const left = plan?.placements ?? Infinity
  const blocks = Number.isFinite(before) && !Number.isFinite(left)
  const progress = Number.isFinite(before) && Number.isFinite(left) ? before - left : 0
  // Reach the Architect: the way to him is measured on its own and ranks before the whole road (PROG-1/5).
  const toKey = ctx.keyTerminals !== null
  const keyPlan = ctx.keyTerminals ? steinerTree(rg, ctx.keyTerminals) : null
  const keyBefore = ctx.keyPlan?.placements ?? Infinity
  const keyLeft = keyPlan?.placements ?? Infinity
  const keyProgress = Number.isFinite(keyBefore) && Number.isFinite(keyLeft) ? keyBefore - keyLeft : 0
  const loop = createsLoop(ctx.base, after, n)
  const onRoute = (plan?.nodes.includes(n) ?? false) || (keyPlan?.nodes.includes(n) ?? false)
  const padding = plan ? Math.min(2, gridNeighbours(x, y).filter((nb) => plan.nodes.includes(cellIndex(nb.x, nb.y))).length) : 0
  const central = -Math.abs(x - 4)
  const targets = ctx.targetNames.join(' + ')

  const reasons: string[] = []
  const risks: string[] = []
  const effects = applied.events.filter((e) => e.kind !== 'placed').map((e) => e.message)
  const ruleRefs: RuleId[] = []
  const tags: Tag[] = []
  const uncertain = world === 'lenient' || applied.events.some((e) => e.kind === 'uncertain')
  let keys: number[]
  let summary: string
  let beneficial: boolean

  if (blocks) risks.push(`Cuts off ${targets}: no route would remain.`)
  if (loop) risks.push('Creates a loop in the temple — Boss Rush guides advise against loops (STRAT-BR-2, community heuristic).')

  if (card.type === 'path') {
    const buildable = plan ? nextBuildable(after, applied.state, plan) : 0
    keys = toKey ? [blocks ? 0 : 1, keyProgress, progress, loop ? 0 : 1, buildable, central] : [blocks ? 0 : 1, progress, loop ? 0 : 1, buildable, central]
    beneficial = !blocks && (progress > 0 || keyProgress > 0)
    ruleRefs.push('PLACE-2', 'CONN-1', 'CONN-9')
    if (keyProgress > 0) {
      reasons.push(
        keyLeft === 0
          ? 'Reaches the Architect — defeat him for the Royal Access Chamber card (PROG-1).'
          : `Brings the Architect closer: placements to reach him ${keyBefore} → ${keyLeft} (PROG-1).`,
      )
    }
    if (progress > 0) {
      reasons.push(`Advances the road: placements still needed ${before} → ${left} (${targets}).`)
      if (progress > 1) reasons.push('Joins an existing section of road, saving several placements at once.')
      if (left === 0) reasons.push(`Completes the route — ${targets} linked to the Foyer.`)
      if (toKey && keyProgress === 0 && keyLeft > 0) reasons.push('Builds toward Atziri only — while the Architect is unreached, Paths toward him come first (PROG-5).')
    } else if (keyProgress === 0) {
      reasons.push(Number.isFinite(before) && before === 0 ? 'The route is already complete; this Path adds no Boss Rush value.' : 'No legal cell for this Path shape advances the road right now.')
    }
    if (x === 4 && progress > 0) reasons.push('Stays in the central column E — the straight central road every guide uses (STRAT-BR-1).')
    if (progress === 0 && keyProgress === 0 && buildable > 0) reasons.push(`Leaves ${buildable} road cell(s) ready to be built next turn.`)
    summary =
      keyProgress > 0
        ? keyLeft === 0
          ? 'Reaches the Architect'
          : `Architect ${keyBefore} → ${keyLeft}`
        : progress > 0
          ? left === 0
            ? 'Completes the route'
            : `Road ${before} → ${left}`
          : 'No road progress'
    if (keyLeft === 0 && keyProgress > 0) tags.push({ text: 'Reaches the Architect', tone: 'good', title: reasons[0] })
    if (left === 0 && progress > 0) tags.push({ text: 'Route complete', tone: 'good', title: reasons.find((r) => r.startsWith('Completes')) })
    if (x === 4 && progress > 0) tags.push({ text: 'Column E', tone: 'info', title: 'Central road (STRAT-BR-1)' })
  } else if (card.type === 'room') {
    keys = toKey
      ? [blocks ? 0 : 1, onRoute ? 0 : 1, keyProgress, progress, loop ? 0 : 1, padding, central]
      : [blocks ? 0 : 1, onRoute ? 0 : 1, progress, loop ? 0 : 1, padding, central]
    beneficial = !blocks && !onRoute && padding > 0
    ruleRefs.push('PLACE-3', 'CONN-10')
    const room = getRoom(card.roomId)
    if (onRoute) risks.push('Puts a room on the main road — it must be cleared on every run (STRAT-BR-1/4).')
    else reasons.push('Kept off the main road, so the road stays Path-only (STRAT-BR-1).')
    if (progress < 0) risks.push(`Blocks the planned road: ${-progress} extra placement(s) needed.`)
    if (keyProgress < 0) risks.push(`Blocks the way to the Architect: ${-keyProgress} extra placement(s) needed.`)
    if (!onRoute && padding > 0) reasons.push('Sits beside the road as destabilisation padding (STRAT-BR-2 — a community heuristic, not a guarantee).')
    const t1 = room ? tierDef(room, room.startsAtTier) : undefined
    const monsterMod = t1?.effects.find((e) => TOUGHER_MONSTERS.test(e))
    if (monsterMod) risks.push(`Adds a temple-wide modifier that makes monsters tougher: “${monsterMod}”.`)
    reasons.push('Rooms do not shorten a Boss Rush; placing this card is optional (CARD-1/7).')
    summary = onRoute ? 'On the road — avoid' : padding > 0 ? 'Padding beside the road' : 'Off the road'
    tags.push(
      onRoute
        ? { text: 'On the road', tone: 'warn', title: 'Must be cleared every run (STRAT-BR-1/4)' }
        : padding > 0
          ? { text: 'Padding', tone: 'good', title: 'Beside the road as destabilisation padding (STRAT-BR-2, heuristic)' }
          : { text: 'Off the road', tone: 'info' },
    )
    if (progress < 0) tags.push({ text: `+${-progress} detour`, tone: 'warn', title: 'Blocks the planned road' })
    if (keyProgress < 0) tags.push({ text: `+${-keyProgress} to the Architect`, tone: 'warn', title: 'Blocks the way to the Architect' })
    if (monsterMod) tags.push({ text: 'Tougher monsters', tone: 'warn', title: monsterMod })
  } else {
    // Restricted card: choose the offered tile that is cheapest to keep linked (PLACE-7).
    keys = [blocks || !plan ? 0 : 1, -(left === Infinity ? 99 : left), central]
    beneficial = !!plan
    ruleRefs.push('PLACE-7')
    if (card.roomId === 'royal_access_chamber') {
      ruleRefs.push('PROG-2', 'PROG-3')
      reasons.push(`Fewest placements to link the Royal Access Chamber and Atziri's Chamber to the Foyer: ${left === Infinity ? 'not reachable' : left}.`)
      risks.push('Once accessible, Restricted rooms destabilise when you leave the temple — complete it and fight Atziri in the same run (PROG-4).')
    } else {
      reasons.push(`Cheapest offered tile to reach while keeping the road: ${left === Infinity ? 'not reachable' : `${left} placement(s)`} in total.`)
      reasons.push('Boss Rush does not value reward vaults; pick the reward you want — this only chooses the tile.')
    }
    summary = left === Infinity ? 'Cannot be linked' : `${left} placement${left === 1 ? '' : 's'} to link`
    if (card.roomId === 'royal_access_chamber') tags.push({ text: 'Link it in the Atziri run', tone: 'info', title: 'Accessible Restricted rooms destabilise when you leave (PROG-4)' })
  }

  if (n === cellIndex(ATZIRI_ADJACENT.x, ATZIRI_ADJACENT.y) && card.type !== 'path') {
    risks.push("Occupies the cell next to Atziri's Chamber; it will be part of the final road (GRID-6).")
  }
  if (blocks) tags.unshift({ text: 'Cuts the route', tone: 'warn', title: risks[0] })
  if (loop) tags.push({ text: 'Loop', tone: 'warn', title: 'Guides advise against loops (STRAT-BR-2)' })
  if (applied.events.some((e) => e.kind === 'converted')) tags.push({ text: 'Converts a room', tone: 'info', title: effects.join('\n') })
  if (world === 'lenient') tags.push({ text: 'Unverified', tone: 'warn', title: 'Legal only if an unverified rule holds — check in game' })

  return {
    x,
    y,
    world,
    keys,
    summary,
    tags,
    breakdown: [
      ...(toKey ? [{ label: 'Placements to the Architect', value: `${keyBefore === Infinity ? '—' : keyBefore} → ${keyLeft === Infinity ? 'blocked' : keyLeft}`, priority: 1 }] : []),
      { label: 'Placements still needed', value: `${before === Infinity ? '—' : before} → ${left === Infinity ? 'blocked' : left}`, priority: 1 },
      ...(card.type === 'room' ? [{ label: 'On the main road', value: onRoute ? 'yes' : 'no', priority: 2 }] : []),
      { label: 'Creates a loop', value: loop ? 'yes' : 'no', priority: card.type === 'room' ? 4 : 3 },
      ...(card.type === 'room' ? [{ label: 'Road cells beside it', value: String(padding), priority: 5 }] : []),
      { label: 'Distance from column E', value: String(Math.abs(x - 4)) },
    ],
    reasons,
    effects,
    risks,
    ruleRefs,
    uncertain,
    beneficial,
    // Road progress first (the way to the Architect counts double while he is unreached); a Royal Access
    // Chamber that can be linked is always worth placing; padding last.
    handValue: card.type === 'path' ? 2 * keyProgress + progress : card.type === 'restricted' ? (card.roomId === 'royal_access_chamber' && plan ? 1 : 0.05) : beneficial ? 0.1 : 0,
  }
}
