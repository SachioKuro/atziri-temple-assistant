import { cellIndex, cellLabel } from '../domain/coords'
import type { TempleState } from '../domain/types'
import { type BossContext, bossContext } from './bossRush'

export interface ArchitectAdvice {
  verdict: 'kill' | 'skip' | 'checkLevel' | 'mark' | 'checkRoute'
  reason: string
}

/** One run only. Re-evaluate from the board after placements, imports and cycle changes. */
export function architectAdvice(state: TempleState, boss?: BossContext | null): ArchitectAdvice {
  const skip = (reason: string): ArchitectAdvice => ({ verdict: 'skip', reason })
  if (state.objective === 'farming') {
    const farm = state.farmingTarget === 'smithy' ? 'your Smithies and their support rooms' : 'your farming layout'
    return skip(`Killing him adds destabilisation. Leave him alive to protect ${farm}.`)
  }

  const ctx = boss ?? bossContext(state)
  switch (ctx.phase) {
    case 'place_rac':
      return skip(state.cards.includes('royal_access_chamber')
        ? 'The Royal Access card is already in your hand. Place it on an offered tile.'
        : 'You already earned Royal Access this cycle. Use the card from his console.')
    case 'connect_rac':
    case 'reach_atziri': {
      const rac = state.grid.find(c => c.roomId === 'royal_access_chamber')
      const access = rac ? `Royal Access is at ${cellLabel(rac.x, rac.y)}.` : 'You already completed Royal Access.'
      const arch = state.architect
      if (arch && ctx.plan?.nodes.includes(cellIndex(arch.x, arch.y))) {
        return { verdict: 'checkRoute', reason: `${access} The planned route crosses his room. Bypass him if possible to avoid extra destabilisation.` }
      }
      if (ctx.phase === 'reach_atziri' || ctx.plan?.placements === 0) {
        return skip(`${access} Leave him alive even after fighting Atziri. Start the next cycle once you leave.`)
      }
      return skip(`${access} Another kill adds destabilisation without giving you a second chamber.`)
    }
    case 'no_architect':
      return { verdict: 'mark', reason: 'Mark his chamber in Edit so the planner can check the route.' }
    case 'get_key': {
      const level = state.templeAreaLevel
      if (level !== undefined && level < 75) {
        return skip(`Temple area level ${level} is too low. Royal Access requires level 75 or higher.`)
      }
      if (!ctx.roadPlan) return skip('The route to Atziri is blocked. Check the grid before risking extra destabilisation.')
      if (!ctx.base.atziri.strict && ctx.roadPlan.placements > 0 && !ctx.architectOnRoad) {
        return skip('Finish the road to Atziri first. Killing him early moves his chamber and adds destabilisation.')
      }
      if (ctx.keyPlan?.placements !== 0) return skip('His chamber has no confirmed link to the Foyer yet. Connect it first.')
      if (level === undefined) {
        return { verdict: 'checkLevel', reason: 'His chamber is reachable. Set the area level in Temple & progression to check if he can offer Royal Access.' }
      }
      return {
        verdict: 'kill',
        reason: ctx.architectOnRoad
          ? 'He stands on the road to Atziri. Take the Royal Access card from his console on the way.'
          : 'The road to Atziri is ready. Take the Royal Access card from his console for your next run.',
      }
    }
  }
}
