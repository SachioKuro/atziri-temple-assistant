import { FOYER_PATH_BONUS, SMITHY_SCALE, smithyNeeds, smithyValue } from './smithy'
import type { FarmingTarget, TempleState } from '../domain/types'
import { FOYER_ADJACENT, cellIndex, cellLabel, gridNeighbours } from '../domain/coords'
import { getRoom } from '../domain/catalog'
import type { Card } from '../domain/cards'
import { FOYER_NODE } from '../graph/connections'
import { buildRouteGraph, steinerTree } from '../graph/routes'
import { applyPlacement } from '../placement/apply'
import { type DerivedTemple, deriveTemple } from '../engine/derive'
import { CATEGORY_LABEL, DIMINISHED_CATEGORIES, PROFILE_WEIGHTS, type ValueCategory, levelsFor } from '../data/farmingValues'
import type { RuleId } from '../data/rules'
import { roman } from '../domain/format'
import type { CandidateEval, Tag } from './types'

/** Weight of one newly room-placeable empty cell when scoring Path cards (documented tie-break). */
export const EXPANSION_WEIGHT = 0.2

interface TempleValue {
  total: number
  perCell: Map<number, number>
}

/**
 * Sum of room values (ordinal levels × profile weights) over rooms linked to the Foyer (CONN-9),
 * with diminishing returns from the 4th copy of a room type (DESTAB-5).
 */
export function templeValue(state: TempleState, derived: DerivedTemple, target: FarmingTarget, world: 'strict' | 'lenient'): TempleValue {
  if (target === 'smithy') return smithyValue(state, derived, world)
  const weights = PROFILE_WEIGHTS[target]
  const reach = world === 'strict' ? derived.reachStrict : derived.reachLenient
  const groups = new Map<string, Array<{ i: number; tier: number }>>()
  state.grid.forEach((c, i) => {
    if ((c.kind !== 'room' && c.kind !== 'special') || !c.roomId || !reach.has(i)) return
    const t = derived.cells[i]!.tier
    const tier = t ? (world === 'strict' ? t.strict : t.lenient) : 1
    const list = groups.get(c.roomId) ?? []
    list.push({ i, tier })
    groups.set(c.roomId, list)
  })
  const perCell = new Map<number, number>()
  let total = 0
  for (const [roomId, list] of groups) {
    list.sort((a, b) => b.tier - a.tier)
    list.forEach(({ i, tier }, rank) => {
      const levels = levelsFor(roomId, tier)
      let v = 0
      for (const [cat, level] of Object.entries(levels) as Array<[ValueCategory, number]>) {
        const dr = DIMINISHED_CATEGORIES.has(cat) && rank >= 3 ? 0.9 ** (rank - 2) : 1
        v += weights[cat] * level * dr
      }
      perCell.set(i, v)
      total += v
    })
  }
  return { total, perCell }
}

function frontier(state: TempleState, derived: DerivedTemple): number {
  let count = 0
  for (const c of state.grid) {
    if (c.kind !== 'empty') continue
    const near = gridNeighbours(c.x, c.y).some((nb) => {
      const i = cellIndex(nb.x, nb.y)
      return state.grid[i]!.kind === 'path' && derived.reachStrict.has(i)
    })
    if (near || (c.x === FOYER_ADJACENT.x && c.y === FOYER_ADJACENT.y)) count++
  }
  return count
}

export interface FarmContext {
  base: DerivedTemple
  target: FarmingTarget
  before: { strict: TempleValue; lenient: TempleValue }
  frontier: number
}

export function farmContext(state: TempleState, base: DerivedTemple = deriveTemple(state)): FarmContext {
  return {
    base,
    target: state.farmingTarget,
    before: { strict: templeValue(state, base, state.farmingTarget, 'strict'), lenient: templeValue(state, base, state.farmingTarget, 'lenient') },
    frontier: frontier(state, base),
  }
}

const fmt = (v: number) => (Math.abs(v) < 0.05 ? '0' : `${v > 0 ? '+' : ''}${v.toFixed(1)}`)

function tierText(t: { strict: number; lenient: number } | undefined): string {
  if (!t) return 'I'
  return t.strict === t.lenient ? roman(t.strict) : `${roman(t.strict)}–${roman(t.lenient)}`
}

export function evalFarming(state: TempleState, ctx: FarmContext, card: Card, x: number, y: number, world: 'strict' | 'lenient'): CandidateEval {
  const n = cellIndex(x, y)
  const applied = applyPlacement(state, card, x, y)
  const after = deriveTemple(applied.state)
  const vS = templeValue(applied.state, after, ctx.target, 'strict')
  const vL = templeValue(applied.state, after, ctx.target, 'lenient')
  const delta = vS.total - ctx.before.strict.total
  const deltaL = vL.total - ctx.before.lenient.total
  const own = vS.perCell.get(n) ?? 0
  const neighbours = delta - own
  const upside = Math.max(0, deltaL - delta)
  const expansion = card.type === 'path' ? frontier(applied.state, after) - ctx.frontier : 0
  const smithy = ctx.target === 'smithy'
  const firstPath = smithy && card.type === 'path' && x === FOYER_ADJACENT.x && y === FOYER_ADJACENT.y
  const score = delta + EXPANSION_WEIGHT * expansion

  const reasons: string[] = []
  const risks: string[] = []
  const effects: string[] = applied.events.filter((e) => e.kind !== 'placed').map((e) => e.message)
  const ruleRefs: RuleId[] = ['CONN-9', 'TIER-3']
  const tags: Tag[] = []
  const newCell = applied.state.grid[n]!
  const newRoom = getRoom(newCell.roomId)
  const linked = after.reachStrict.has(n)
  // For the one-line summary: rooms this move upgrades or links, in game terms.
  const raised: Array<{ text: string; jump: number }> = []
  const relinked: string[] = []

  // Tier and activation changes across the temple, strict world (what is certain).
  for (let i = 0; i < applied.state.grid.length; i++) {
    const c = applied.state.grid[i]!
    if (!c.roomId || i === n) continue
    const tb = ctx.base.cells[i]!.tier
    const ta = after.cells[i]!.tier
    const was = ctx.base.reachStrict.has(i)
    const now = after.reachStrict.has(i)
    const name = getRoom(c.roomId)?.name ?? c.roomId
    const where = cellLabel(c.x, c.y)
    if (tb && ta && tb.strict !== ta.strict) {
      effects.push(`${name} at ${where}: tier ${roman(tb.strict)} → ${roman(ta.strict)}${ta.lenient > ta.strict ? ` (up to ${roman(ta.lenient)} if unverified rules hold)` : ''}`)
      tags.push({ text: `${name} ${where} → ${roman(ta.strict)}`, tone: 'good', title: effects[effects.length - 1] })
      if (ta.strict > tb.strict) raised.push({ text: `${name} ${where} → ${roman(ta.strict)}`, jump: ta.strict - tb.strict })
    } else if (tb && ta && tb.lenient !== ta.lenient) {
      effects.push(`${name} at ${where}: stays tier ${roman(ta.strict)}; tier ${roman(ta.lenient)} only if unverified rules hold`)
    }
    if (!was && now && (c.kind === 'room' || c.kind === 'special')) {
      effects.push(`${name} at ${where} becomes linked to the Foyer (active again)`)
      tags.push({ text: `${name} ${where} linked`, tone: 'good' })
      relinked.push(`${name} ${where}`)
    }
  }

  if (newRoom && card.type !== 'path') {
    const t = after.cells[n]!.tier
    if (t) {
      const lifted = t.parts.filter((p) => p.amount > 0 && !p.lenientOnly).map((p) => `${p.label} (${p.rule})`)
      reasons.push(`${newRoom.name} enters at tier ${tierText(t)}${lifted.length ? ` thanks to ${lifted.join(', ')}` : ''}.`)
      ruleRefs.push(...t.parts.map((p) => p.rule))
    }
    if (!linked) risks.push('Not linked to the Foyer from this cell — it gives nothing until a Path links it (CONN-9).')
  }
  if (Math.abs(delta) >= 0.05) reasons.push(`Temple value ${fmt(delta)} pts (own ${fmt(own)}, other rooms ${fmt(neighbours)}) under the ${ctx.target.replace('_', ' ')} profile.`)
  if (card.type === 'path' && expansion > 0) reasons.push(`Opens ${expansion} new cell(s) where rooms can be placed (+${(EXPANSION_WEIGHT * expansion).toFixed(1)} tie-break).`)
  if (after.power.strict.size > ctx.base.power.strict.size) ruleRefs.push('POWER-1', 'POWER-2')
  if (upside >= 0.05) risks.push(`A further ${fmt(upside)} pts are possible only if unverified rules hold (see the tier/power ranges).`)
  if (newRoom && ['corruption_chamber', 'alchemy_lab', 'thaumaturge', 'sacrificial_chamber'].includes(newRoom.id) && (after.cells[n]!.tier?.strict ?? 1) >= 3) {
    risks.push('At tier III+ this room destabilises once its device is used (PoE2DB).')
  }
  if (newRoom?.id === 'flesh_surgeon' && (after.cells[n]!.tier?.strict ?? 1) >= 3) risks.push('Transcension Device limbs are lost when the character dies (Worst Guides Ever).')
  if (card.type === 'restricted') {
    if (card.roomId === 'royal_access_chamber') reasons.push('The Royal Access Chamber has no farming value — it unlocks Atziri (use Boss Rush to plan it).')
    if (!linked) reasons.push('Restricted rooms are one-time loot: link this tile with Paths in the run you want to open it (PROG-4).')
  }
  if (smithy) {
    if (firstPath) reasons.push(`Start with a Path at the Foyer to make room for a Dynamo (+${FOYER_PATH_BONUS}).`)
    if (newCell.kind === 'room' && x === FOYER_ADJACENT.x && y === FOYER_ADJACENT.y)
      risks.push('A room at the Foyer can block the first Path. Prefer a Path here when available.')
    if (newCell.roomId === 'smithy' && linked) {
      const need = smithyNeeds(applied.state, after, n)
      if (need.tier >= 3) tags.push({ text: 'Infuser tier', tone: 'good' })
      if (need.tier < after.tierCap && need.workshopSpace) reasons.push('Leaves space beside this Smithy for a Workshop (+2).')
      if (need.tier < after.tierCap && need.dynamoSpace) reasons.push('A facing Path has a free exit for a Dynamo (+3).')
    }
    for (const i of ctx.base.reachStrict) {
      const room = state.grid[i]
      if (room?.roomId !== 'smithy' || ctx.base.cells[i]!.tier!.strict >= ctx.base.tierCap) continue
      const where = cellLabel(room.x, room.y)
      const before = smithyNeeds(state, ctx.base, i)
      const next = smithyNeeds(applied.state, after, i)
      if (before.workshopSpace && !next.workshop && !next.workshopSpace)
        risks.push(`Uses the last Workshop space beside Smithy ${where}.`)
      if (before.dynamoSpace && !next.powered && !next.dynamoSpace)
        risks.push(`Uses the last direct Dynamo slot for Smithy ${where}. Check other power routes.`)
    }
    const arch = state.architect && cellIndex(state.architect.x, state.architect.y)
    if ((arch !== null && after.reachStrict.has(arch) && !ctx.base.reachStrict.has(arch)) || (after.atziri.strict && !ctx.base.atziri.strict))
      risks.push('This opens a boss route. Skip the fight to limit destabilisation.')
    if (newCell.roomId && !['smithy', 'golem_works', 'generator', 'armoury'].includes(newCell.roomId) && delta <= 0)
      reasons.push('No Smithy upgrade or expansion here. Keep useful support spaces open.')
  }
  if (ctx.target === 'lineage_gems') reasons.push('Regular rooms do not drop Lineage gems (they come from Atziri and the Lineage Gems Vault); general loot is used as a fallback.')
  if (reasons.length === 0) reasons.push('No measurable value change for this card here.')

  // Restricted cards: prefer tiles that are cheapest to reach (placements), then value.
  let reach = 0
  if (card.type === 'restricted') {
    const plan = steinerTree(buildRouteGraph(applied.state, after.graph), [FOYER_NODE, n])
    reach = plan ? plan.placements : 99
    reasons.push(`Reaching this tile needs ${reach === 99 ? 'an impossible route' : `${reach} placement(s)`}.`)
  }

  const ownTier = after.cells[n]!.tier
  if (newRoom && card.type !== 'path' && ownTier && ownTier.strict > 1) tags.unshift({ text: `Enters at ${tierText(ownTier)}`, tone: 'good', title: reasons[0] })
  if (newRoom && card.type !== 'path' && !linked) tags.push({ text: 'Not linked', tone: 'warn', title: 'Gives nothing until a Path links it (CONN-9)' })
  if (card.type === 'path' && expansion > 0) tags.push({ text: `+${expansion} room spots`, tone: 'info', title: reasons.find((r) => r.startsWith('Opens')) })
  if (card.type === 'restricted') tags.push({ text: reach === 99 ? 'Unreachable' : `${reach} to reach`, tone: reach === 99 ? 'warn' : 'info' })
  if (upside >= 0.05) tags.push({ text: `${fmt(upside)} if unverified`, tone: 'warn', title: 'Depends on unverified tier/power rules' })
  if (applied.events.some((e) => e.kind === 'converted')) tags.push({ text: 'Converts a room', tone: 'info', title: effects.join('\n') })
  if (world === 'lenient') tags.push({ text: 'Unverified', tone: 'warn', title: 'Legal only if an unverified rule holds — check in game' })

  // "Enters at II · Armoury E4 → III": the upgrade chain the move builds; points only when nothing else changes.
  const parts: string[] = []
  if (newRoom && card.type !== 'path' && linked && ownTier && ownTier.strict > 1) parts.push(`Enters at ${tierText(ownTier)}`)
  raised.sort((a, b) => b.jump - a.jump)
  if (raised.length > 0) parts.push(`${raised[0]!.text}${raised.length > 1 ? `, +${raised.length - 1} more` : ''}`)
  if (relinked.length > 0) parts.push(`links ${relinked[0]}${relinked.length > 1 ? `, +${relinked.length - 1} more` : ''}`)
  if (parts.length === 0 && card.type === 'path' && expansion > 0 && Math.abs(delta) < 0.05) parts.push(`+${expansion} room spots`)

  const weights = ctx.target === 'smithy' ? null : PROFILE_WEIGHTS[ctx.target]
  const scale = weights
    ? (Object.keys(weights) as ValueCategory[]).filter(c => weights[c] > 0).map(c => `${CATEGORY_LABEL[c]} ${weights[c]}`).join(' · ')
    : SMITHY_SCALE
  return {
    x,
    y,
    world,
    keys: card.type === 'restricted' && !smithy ? [-reach, score, upside] : [score, upside, -Math.abs(x - 4)],
    summary: parts.length > 0 ? parts.join(' · ') : Math.abs(score) < 0.05 ? 'No value' : `${fmt(score)} pts`,
    tags,
    breakdown: [
      { label: 'Own room value', value: fmt(own), priority: 1 },
      { label: 'Other rooms (tiers, power, links)', value: fmt(neighbours), priority: 1 },
      ...(card.type === 'path' ? [{ label: `New placeable cells × ${EXPANSION_WEIGHT}`, value: fmt(EXPANSION_WEIGHT * expansion), priority: 1 }] : []),
      { label: 'Possible extra (unverified rules)', value: fmt(upside), priority: 2 },
      { label: smithy ? 'Smithy tiers' : 'Profile weights', value: scale },
    ],
    reasons,
    effects,
    risks,
    ruleRefs: Array.from(new Set(ruleRefs)),
    uncertain: world === 'lenient' || applied.events.some((e) => e.kind === 'uncertain') || (Math.abs(delta) < 0.05 && upside >= 0.05),
    beneficial: score >= 0.5,
    handValue: card.type === 'restricted' ? score - 0.1 * reach : score,
  }
}
