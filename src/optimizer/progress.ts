import type { TempleState } from '../domain/types'
import { cellLabel } from '../domain/coords'
import type { DerivedTemple } from '../engine/derive'
import type { BossContext } from './bossRush'

/**
 * The Boss Rush progression as three steps the player can follow (PROG-1..5):
 * kill the Architect → place, link and complete the Royal Access Chamber → reach Atziri.
 * Pure view model of `bossContext`; the UI only renders it and maps actions to dispatches.
 */

export type StepId = 'architect' | 'rac' | 'atziri'
export type StepState = 'done' | 'current' | 'todo'
export type ProgressAction = 'mark_architect' | 'killed_architect' | 'add_rac' | 'mark_slots' | 'select_rac' | 'rac_completed'

export interface ProgressStep {
  id: StepId
  title: string
  state: StepState
  /** Two or three words under the step: "2 tiles away", "killed". */
  status: string
}

export interface BossProgress {
  steps: ProgressStep[]
  /** What to do now, in one sentence. */
  now: string
  actions: Array<{ action: ProgressAction; label: string; primary: boolean }>
  /** A blocker worth a warning colour (CARD-6). */
  warn?: string
}

export const RAC = 'royal_access_chamber'

const tiles = (n: number) => `${n} tile${n === 1 ? '' : 's'}`

export function bossProgress(state: TempleState, ctx: BossContext, derived: DerivedTemple): BossProgress {
  const atziriLinked = derived.atziri.strict
  const lowLevel = state.templeAreaLevel !== undefined && state.templeAreaLevel < 75
  const step = (id: StepId, title: string, s: StepState, status: string): ProgressStep => ({ id, title, state: s, status })
  const atziriLater = step('atziri', 'Atziri', 'todo', atziriLinked ? 'linked' : 'final fight')

  switch (ctx.phase) {
    case 'no_architect':
      return {
        steps: [step('architect', 'Architect', 'current', 'not marked'), step('rac', 'Royal Access', 'todo', 'his reward'), atziriLater],
        now: "Mark where the Architect's Chamber is — the app never guesses it (GRID-7).",
        actions: [
          { action: 'mark_architect', label: 'Mark him on the grid', primary: true },
          { action: 'killed_architect', label: 'Already killed him', primary: false },
        ],
      }
    case 'get_key': {
      const n = ctx.keyPlan?.placements ?? null
      return {
        steps: [
          step('architect', 'Architect', 'current', n === null ? 'cut off' : n === 0 ? 'way open' : `${tiles(n)} away`),
          step('rac', 'Royal Access', 'todo', 'his reward'),
          atziriLater,
        ],
        now:
          n === null
            ? 'No road can reach the Architect — check the grid (Temple check).'
            : n === 0
              ? 'The way is open — kill him: he gives the Royal Access Chamber card (PROG-1).'
              : `Build the way to him: ${tiles(n)} more, then kill him for the Royal Access Chamber card (PROG-1).`,
        actions: [{ action: 'killed_architect', label: '✓ Killed him', primary: n === 0 }],
        ...(lowLevel ? { warn: `Area level ${state.templeAreaLevel} < 75: he won't offer the Royal Access Chamber (CARD-6).` } : {}),
      }
    }
    case 'place_rac': {
      const inHand = state.cards.includes(RAC)
      const slots = state.grid.filter((c) => c.kind === 'empty' && c.restrictedSlot).length
      const done = step('architect', 'Architect', 'done', 'killed')
      if (!inHand) {
        return {
          steps: [done, step('rac', 'Royal Access', 'current', 'add the card'), atziriLater],
          now: "Add the Royal Access Chamber card you took from Xipocado's console.",
          actions: [{ action: 'add_rac', label: '+ Add the card', primary: true }],
          ...(lowLevel ? { warn: `Area level ${state.templeAreaLevel} < 75: the console won't offer it (CARD-6).` } : {}),
        }
      }
      if (slots === 0) {
        return {
          steps: [done, step('rac', 'Royal Access', 'current', 'mark tiles'), atziriLater],
          now: 'It goes only on tiles the console offers — mark them on the grid (PLACE-7).',
          actions: [{ action: 'mark_slots', label: '▢ Mark offered tiles', primary: true }],
        }
      }
      return {
        steps: [done, step('rac', 'Royal Access', 'current', 'place it'), atziriLater],
        now: `Place it on one of the ${tiles(slots)} offered — the app picks the one cheapest to link together with Atziri (PROG-2/3).`,
        actions: [
          { action: 'select_rac', label: 'Show the best tile', primary: true },
          { action: 'mark_slots', label: '▢ Mark tiles', primary: false },
        ],
      }
    }
    case 'connect_rac': {
      const rac = state.grid.find((c) => c.roomId === RAC)
      const at = rac ? ` (${cellLabel(rac.x, rac.y)})` : ''
      const n = ctx.plan?.placements ?? null
      return {
        steps: [
          step('architect', 'Architect', 'done', 'killed'),
          step('rac', 'Royal Access', 'current', n === null ? 'cut off' : n === 0 ? 'linked' : `link: ${tiles(n)}`),
          atziriLater,
        ],
        now:
          n === null
            ? 'No road can link it and Atziri — check the grid (Temple check).'
            : n === 0
              ? 'All linked — complete the Royal Access Chamber, then fight Atziri (PROG-2/3).'
              : `Link it${at} and Atziri to the Foyer: ${tiles(n)} more — in the run you fight her: it destabilises when you leave (PROG-4).`,
        actions: [{ action: 'rac_completed', label: '✓ Completed it', primary: n === 0 }],
      }
    }
    case 'reach_atziri': {
      const n = ctx.plan?.placements ?? null
      const linked = atziriLinked || n === 0
      return {
        steps: [
          step('architect', 'Architect', 'done', 'killed'),
          step('rac', 'Royal Access', 'done', 'completed'),
          step('atziri', 'Atziri', 'current', linked ? 'linked' : n === null ? 'cut off' : `${tiles(n)} away`),
        ],
        now: linked ? "Atziri's Chamber is linked — go fight her." : n === null ? 'No road can reach Atziri — check the grid (Temple check).' : `Build the road to Atziri: ${tiles(n)} more.`,
        actions: [],
      }
    }
  }
}
