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
  get_key: 'Road to Atziri, then the Architect',
  no_architect: "Mark the Architect's Chamber",
  place_rac: 'Place the Royal Access Chamber',
  connect_rac: 'Link Royal Access + Atziri',
  reach_atziri: 'Reach Atziri',
}

/** Tag of a placement that would link the Royal Access Chamber before Atziri (PROG-4). */
export const RAC_EARLY = 'Royal Access too early'

/**
 * The Royal Access Chamber is linked to the Foyer while Atziri's Chamber is not. Once linked it burns when
 * you leave (PROG-4) before it can open her door (PROG-3), and a new one takes another Architect kill (PROG-1).
 */
export function racLinkedAlone(state: TempleState, derived: DerivedTemple): boolean {
  const i = state.grid.findIndex((c) => c.roomId === 'royal_access_chamber')
  return i >= 0 && derived.reachStrict.has(i) && !derived.atziri.strict
}

export interface BossContext {
  base: DerivedTemple
  phase: BossPhase
  terminals: number[]
  targetNames: string[]
  plan: RoutePlan | null
  /** The road Foyer → Atziri alone. While the Architect is alive it is built before his branch (STRAT-BR-6). */
  roadPlan: RoutePlan | null
  /** get_key only: the way Foyer → Architect alone (0 placements = he is linked); null in other phases. */
  keyPlan: RoutePlan | null
  /** get_key only: the cheapest road to Atziri runs through his chamber — he is in the way (STRAT-BR-6). */
  architectOnRoad: boolean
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
    advice.push('Once linked, the chamber burns when you leave (PROG-4): it is linked last, in a run that also reaches Atziri.')
  } else if (racDone) {
    phase = 'reach_atziri'
    advice.push("Atziri's door is open — only the road to her chamber matters now. After the fight the chamber is gone (PROG-4): the next one comes from the Architect.")
  } else if (p.royalAccessUnlocked || state.cards.includes('royal_access_chamber')) {
    phase = 'place_rac'
    advice.push("Place the Royal Access Chamber card on one of the tiles Xipocado's Console offers (mark them as Restricted slots).")
  } else if (arch) {
    phase = 'get_key'
    terminals.push(cellIndex(arch.x, arch.y))
    targetNames.push(`Architect's Chamber (${cellLabel(arch.x, arch.y)})`)
    advice.push(
      'Build the road to Atziri first unless the Architect stands on the road. Killing him moves his chamber and adds destabilisation (STRAT-BR-6, DESTAB-1, GRID-7).',
    )
    if (state.templeAreaLevel === undefined) advice.push('Set the temple area level: the Royal Access Chamber is only offered at 75+ (CARD-6).')
    else if (state.templeAreaLevel < 75) advice.push(`Temple area level ${state.templeAreaLevel} < 75: the Architect will NOT offer the Royal Access Chamber (CARD-6).`)
  } else {
    phase = 'no_architect'
    advice.push("Mark the Architect's Chamber in Edit mode — its position is an input and is never guessed (GRID-7). Until then only the road to Atziri is planned.")
  }

  const rg = buildRouteGraph(state, base.graph)
  const plan = steinerTree(rg, terminals)
  const roadPlan = terminals.length === 2 ? plan : steinerTree(rg, [FOYER_NODE, ATZIRI_NODE])
  const archNode = phase === 'get_key' && arch ? cellIndex(arch.x, arch.y) : null
  return {
    base,
    phase,
    terminals,
    targetNames,
    plan,
    roadPlan,
    keyPlan: archNode === null ? null : steinerTree(rg, [FOYER_NODE, archNode]),
    architectOnRoad: archNode !== null && (roadPlan?.nodes.includes(archNode) ?? false),
    advice,
  }
}

export function routePreview(ctx: BossContext): RoutePreview | undefined {
  if (!ctx.plan) return undefined
  return {
    placements: ctx.plan.placements,
    emptyCells: ctx.plan.emptyCells,
    targets: ctx.targetNames,
    ...(ctx.phase === 'get_key' && ctx.roadPlan ? { toAtziri: ctx.roadPlan.placements } : {}),
  }
}

/** Tier effects that make monsters tougher or more numerous; item rarity and experience from monsters do not count. */
const TOUGHER_MONSTERS = /Monsters have .*increased Effectiveness|Monster Packs|increased (?:Rare|Magic) Monsters|chance of Monster Modifiers/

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
  // The Royal Access Chamber is linked last, in the run that reaches Atziri: once linked it burns when you leave (PROG-4).
  const racEarly = !racLinkedAlone(state, ctx.base) && racLinkedAlone(applied.state, after)
  const harm = blocks || racEarly
  const progress = Number.isFinite(before) && Number.isFinite(left) ? before - left : 0
  // While the Architect is alive the road to Atziri alone ranks before the whole tree: build it first, link
  // and kill him after (STRAT-BR-6) — his death destabilises ~30% (DESTAB-1) and moves his chamber (GRID-7).
  const roadFirst = ctx.phase === 'get_key'
  const roadPlan = roadFirst ? steinerTree(rg, [FOYER_NODE, ATZIRI_NODE]) : null
  const roadBefore = ctx.roadPlan?.placements ?? Infinity
  const roadLeft = roadPlan?.placements ?? Infinity
  const roadProgress = roadFirst && Number.isFinite(roadBefore) && Number.isFinite(roadLeft) ? roadBefore - roadLeft : 0
  const loop = createsLoop(ctx.base, after, n)
  const onRoute = (plan?.nodes.includes(n) ?? false) || (roadPlan?.nodes.includes(n) ?? false)
  const padding = plan ? Math.min(2, gridNeighbours(x, y).filter((nb) => plan.nodes.includes(cellIndex(nb.x, nb.y))).length) : 0
  const central = -Math.abs(x - 4)
  const targets = ctx.targetNames.join(' + ')

  const reasons: string[] = []
  const risks: string[] = []
  const effects = applied.events.filter((e) => e.kind !== 'placed').map((e) => e.message)
  const ruleRefs: RuleId[] = []
  const tags: Tag[] = []
  const finishesRoute = !harm && before > 0 && left === 0 && world === 'strict' &&
    after.atziri.strict && terminals.every(t => after.reachStrict.has(t))
  const finishesRoad = !harm && ctx.phase === 'connect_rac' && !ctx.base.atziri.strict &&
    after.atziri.strict && progress > 0 && left === 1
  const royalLink = card.type === 'room' && after.graph.edges.some(e => e.rule === 'CONN-8a' && (e.a === n || e.b === n))
  const uncertain = world === 'lenient' || royalLink || applied.events.some((e) => e.kind === 'uncertain')
  let keys: number[]
  let summary: string
  let beneficial: boolean

  if (blocks) risks.push(`Cuts off ${targets}: no route would remain.`)
  if (loop) risks.push('Creates a loop in the temple — Boss Rush guides advise against loops (STRAT-BR-2, community heuristic).')
  if (racEarly) {
    risks.push(
      "Links the Royal Access Chamber while Atziri's Chamber is not linked: it burns when you leave, and a new one takes another Architect kill (PROG-4, PROG-1). Link it last, in the run that reaches Atziri.",
    )
  }

  if (card.type === 'path') {
    const buildable = plan ? nextBuildable(after, applied.state, plan) : 0
    keys = roadFirst ? [harm ? 0 : 1, roadProgress, progress, loop ? 0 : 1, buildable, central] : [harm ? 0 : 1, progress, loop ? 0 : 1, buildable, central]
    beneficial = !harm && (progress > 0 || roadProgress > 0)
    ruleRefs.push('PLACE-2', 'CONN-1', 'CONN-9')
    // Only the Architect's branch gets shorter (the road to Atziri stays as it is).
    const branchOnly = roadFirst && roadProgress === 0 && progress > 0
    const branch = (total: number, road: number) => total - road
    if (roadProgress > 0) {
      reasons.push(
        roadLeft === 0
          ? 'Completes the road to Atziri. Check the link to the Architect for Royal Access (STRAT-BR-6, PROG-1).'
          : `Advances the road to Atziri: placements ${roadBefore} → ${roadLeft}. The road comes before the Architect (STRAT-BR-6).`,
      )
    } else if (branchOnly) {
      reasons.push(
        left === 0
          ? 'Reaches the Architect. Royal Access requires temple area level 75+ (CARD-6).'
          : `Brings the Architect closer: ${branch(before, roadBefore)} → ${branch(left, roadLeft)} placement(s) beyond the road.`,
      )
      if (roadBefore > 0) reasons.push('Finish the road to Atziri first. An early kill adds destabilisation (STRAT-BR-6, DESTAB-1).')
    } else if (progress > 0) {
      reasons.push(`Advances the road: placements still needed ${before} → ${left} (${targets}).`)
    }
    if (progress > 1) reasons.push('Joins an existing section of road, saving several placements at once.')
    if (left === 0 && progress > 0 && !branchOnly) reasons.push(`Completes the route — ${targets} linked to the Foyer.`)
    if (progress === 0 && roadProgress === 0) {
      reasons.push(Number.isFinite(before) && before === 0 ? 'The route is already complete; this Path adds no Boss Rush value.' : 'No legal cell for this Path shape advances the road right now.')
    }
    const roadGrows = roadFirst ? roadProgress > 0 : progress > 0
    if (x === 4 && roadGrows) reasons.push('Stays in the central column E — the straight central road every guide uses (STRAT-BR-1).')
    if (progress === 0 && roadProgress === 0 && buildable > 0) reasons.push(`Leaves ${buildable} road cell(s) ready to be built next turn.`)
    summary = racEarly
      ? RAC_EARLY
      : roadProgress > 0
        ? roadLeft === 0
          ? 'Completes the road'
          : `Road ${roadBefore} → ${roadLeft}`
        : branchOnly
          ? left === 0
            ? 'Reaches the Architect'
            : `Architect ${branch(before, roadBefore)} → ${branch(left, roadLeft)}`
          : progress > 0
            ? left === 0
              ? 'Completes the route'
              : `Road ${before} → ${left}`
            : 'No road progress'
    if (roadProgress > 0 && roadLeft === 0) tags.push({ text: 'Road complete', tone: 'good', title: reasons[0] })
    if (branchOnly && left === 0) tags.push({ text: 'Reaches the Architect', tone: 'good', title: reasons[0] })
    if (branchOnly && roadBefore > 0) tags.push({ text: 'Architect early', tone: 'info', title: 'Finish the road to Atziri first (STRAT-BR-6)' })
    if (!roadFirst && left === 0 && progress > 0) tags.push({ text: 'Route complete', tone: 'good', title: reasons.find((r) => r.startsWith('Completes')) })
    if (x === 4 && roadGrows) tags.push({ text: 'Column E', tone: 'info', title: 'Central road (STRAT-BR-1)' })
  } else if (card.type === 'room' && (finishesRoute || finishesRoad)) {
    // Completing a route this run beats padding. A Path from hand still wins a tie.
    keys = [1, finishesRoute ? 3 : 2, loop ? 0 : 1, central]
    beneficial = true
    ruleRefs.push('PLACE-3', 'CONN-10')
    if (finishesRoad) {
      summary = 'Reaches Atziri with one tile left for Royal Access'
    } else if (ctx.phase === 'connect_rac') {
      const rac = state.grid.find(c => c.roomId === 'royal_access_chamber')!
      summary = `Royal Access at ${cellLabel(rac.x, rac.y)} → Atziri this run`
      reasons.push('Complete Royal Access first, then fight Atziri in the same run.')
    } else if (ctx.phase === 'get_key') {
      summary = 'Completes the road and the link to the Architect'
    } else {
      summary = 'Completes the road to Atziri'
    }
    if (royalLink) {
      ruleRefs.push('CONN-8a')
      risks.push('Check the link to Royal Access in the game preview before placing this room.')
    }
    if (!royalLink) reasons.push('Check the connections in the console before placing this room.')
    tags.push({ text: finishesRoute ? 'Finishes route' : 'Road complete', tone: 'good', title: summary })
  } else if (card.type === 'room') {
    keys = roadFirst
      ? [harm ? 0 : 1, onRoute ? 0 : 1, roadProgress, progress, loop ? 0 : 1, padding, central]
      : [harm ? 0 : 1, onRoute ? 0 : 1, progress, loop ? 0 : 1, padding, central]
    beneficial = !harm && !onRoute && padding > 0
    ruleRefs.push('PLACE-3', 'CONN-10')
    const room = getRoom(card.roomId)
    if (onRoute) risks.push('Puts a room on the main road — it must be cleared on every run (STRAT-BR-1/4).')
    else reasons.push('Kept off the main road, so the road stays Path-only (STRAT-BR-1).')
    if (roadProgress < 0) risks.push(`Blocks the road to Atziri: ${-roadProgress} extra placement(s) needed.`)
    else if (progress < 0) risks.push(`Blocks the planned road: ${-progress} extra placement(s) needed.`)
    if (!onRoute && padding > 0) reasons.push('Sits beside the road as destabilisation padding (STRAT-BR-2 — a community heuristic, not a guarantee).')
    const t1 = room ? tierDef(room, room.startsAtTier) : undefined
    const monsterMod = t1?.effects.find((e) => TOUGHER_MONSTERS.test(e))
    if (monsterMod) risks.push(`Adds a temple-wide modifier that makes monsters tougher: “${monsterMod}”.`)
    reasons.push('This room is optional for the current route (CARD-1/7).')
    summary = onRoute ? 'On the road — avoid' : padding > 0 ? 'Padding beside the road' : 'Off the road'
    tags.push(
      onRoute
        ? { text: 'On the road', tone: 'warn', title: 'Must be cleared every run (STRAT-BR-1/4)' }
        : padding > 0
          ? { text: 'Padding', tone: 'good', title: 'Beside the road as destabilisation padding (STRAT-BR-2, heuristic)' }
          : { text: 'Off the road', tone: 'info' },
    )
    const detour = Math.max(-roadProgress, -progress)
    if (detour > 0) tags.push({ text: `+${detour} detour`, tone: 'warn', title: roadProgress < 0 ? 'Blocks the road to Atziri' : 'Blocks the planned road' })
    if (monsterMod) tags.push({ text: 'Tougher monsters', tone: 'warn', title: monsterMod })
  } else {
    // Restricted card: choose the offered tile that is cheapest to keep linked (PLACE-7).
    keys = [blocks || !plan ? 0 : 1, racEarly ? 0 : 1, -(left === Infinity ? 99 : left), central]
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
  if (racEarly) tags.unshift({ text: RAC_EARLY, tone: 'warn', title: 'Once linked it burns when you leave — link it in the run that reaches Atziri (PROG-4)' })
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
      ...(roadFirst
        ? [{ label: 'Placements for the road to Atziri', value: `${roadBefore === Infinity ? '—' : roadBefore} → ${roadLeft === Infinity ? 'blocked' : roadLeft}`, priority: 1 }]
        : []),
      {
        label: roadFirst ? 'Placements in all, with the Architect' : 'Placements still needed',
        value: `${before === Infinity ? '—' : before} → ${left === Infinity ? 'blocked' : left}`,
        priority: 1,
      },
      ...(racEarly ? [{ label: 'Links Royal Access before Atziri', value: 'yes', priority: 1 }] : []),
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
    finishesRoute,
    // Road progress first (the road to Atziri counts double while the Architect is alive, STRAT-BR-6); a
    // Royal Access Chamber that can be linked is always worth placing; padding last.
    handValue: card.type === 'path' ? 2 * roadProgress + progress : card.type === 'restricted' ? (card.roomId === 'royal_access_chamber' && plan ? 1 : 0.05) : finishesRoute ? 0.9 : beneficial ? 0.1 : 0,
  }
}
