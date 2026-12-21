import type { TempleState } from '../domain/types'
import { cellLabel } from '../domain/coords'
import type { DerivedTemple } from '../engine/derive'
import { type BossContext, racLinkedAlone } from './bossRush'

/**
 * The Boss Rush progression as four steps the player can follow (STRAT-BR-6, PROG-1..5): build the road
 * to Atziri → kill the Architect → place, link and complete the Royal Access Chamber → fight Atziri.
 * Pure view model of `bossContext`; the UI only renders it and maps actions to dispatches.
 */

export type StepId = 'road' | 'architect' | 'rac' | 'atziri'
export type StepState = 'done' | 'current' | 'todo'
export type ProgressAction = 'mark_architect' | 'killed_architect' | 'add_rac' | 'mark_slots' | 'select_rac' | 'killed_atziri'

export interface ProgressStep {
  id: StepId
  title: string
  state: StepState
  /** Two or three words under the step: "4 tiles to go", "killed". */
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

/** After the fight: the chamber burns when you leave (PROG-4), the next one comes from the Architect (PROG-1). */
const KILLED_ATZIRI = { action: 'killed_atziri', label: '✓ Killed her — next cycle', primary: true } as const

const tiles = (n: number) => `${n} tile${n === 1 ? '' : 's'}`

export function bossProgress(state: TempleState, ctx: BossContext, derived: DerivedTemple): BossProgress {
  const atziriLinked = derived.atziri.strict
  const lowLevel = state.templeAreaLevel !== undefined && state.templeAreaLevel < 75
  const step = (id: StepId, title: string, s: StepState, status: string): ProgressStep => ({ id, title, state: s, status })

  // The road Foyer → Atziri alone: it comes first while the Architect is alive (STRAT-BR-6).
  const r = ctx.roadPlan?.placements ?? null
  const roadBuilt = atziriLinked || r === 0
  const road = (current: boolean) => step('road', 'Road', roadBuilt ? 'done' : current ? 'current' : 'todo', roadBuilt ? 'built' : r === null ? 'cut off' : `${tiles(r)} to go`)
  const roadNow = r === null ? 'No road can reach Atziri — check the grid (Temple check).' : `Build the road to Atziri: ${tiles(r)} to go.`
  const killed = step('architect', 'Architect', 'done', 'killed')
  const atziriLater = step('atziri', 'Atziri', 'todo', atziriLinked ? 'linked' : 'final fight')

  switch (ctx.phase) {
    case 'no_architect':
      return {
        steps: [road(true), step('architect', 'Architect', roadBuilt ? 'current' : 'todo', 'not marked'), step('rac', 'Royal Access', 'todo', 'his reward'), atziriLater],
        now: roadBuilt
          ? "Road built — mark where the Architect's Chamber is: the app never guesses it (GRID-7)."
          : `${roadNow} Mark the Architect's Chamber too — the app plans his branch but never guesses where he is (GRID-7).`,
        actions: [
          { action: 'mark_architect', label: 'Mark him on the grid', primary: true },
          { action: 'killed_architect', label: 'Already killed him', primary: false },
        ],
      }
    case 'get_key': {
      const k = ctx.keyPlan?.placements ?? null
      const all = ctx.plan?.placements ?? null
      // His branch: placements beyond the road to Atziri.
      const extra = all !== null && r !== null ? all - r : null
      const onRoad = ctx.architectOnRoad
      const ready = roadBuilt || onRoad
      let now: string
      if (r === null) now = roadNow
      else if (!ready)
        now = `Build the road to Atziri first: ${tiles(r)} to go. Leave the Architect for later — his death destabilises ~30% of the temple instead of ~10% and moves his chamber (STRAT-BR-6).`
      else if (k === 0)
        now = roadBuilt
          ? 'Road built and the way is open — kill him: he gives the Royal Access Chamber card (PROG-1).'
          : `He stands on the road — kill him on the way (PROG-1), then finish the road: ${tiles(r)} to go.`
      else if (extra === null) now = 'No road can reach the Architect — check the grid (Temple check).'
      else
        now = roadBuilt
          ? `Road built — now link the Architect: ${tiles(extra)} more, then kill him for the Royal Access Chamber card (PROG-1).`
          : `He stands on the road to Atziri — build on to him and kill him on the way (PROG-1): ${tiles(r)} to go.`
      return {
        steps: [
          road(true),
          step(
            'architect',
            'Architect',
            roadBuilt ? 'current' : 'todo',
            k === 0 ? 'way open' : onRoad ? 'on the road' : extra === null ? 'cut off' : extra === 0 ? 'beside the road' : `+${tiles(extra)}`,
          ),
          step('rac', 'Royal Access', 'todo', 'his reward'),
          atziriLater,
        ],
        now,
        actions: [{ action: 'killed_architect', label: '✓ Killed him', primary: ready && k === 0 }],
        ...(lowLevel ? { warn: `Area level ${state.templeAreaLevel} < 75: he won't offer the Royal Access Chamber (CARD-6).` } : {}),
      }
    }
    case 'place_rac': {
      const inHand = state.cards.includes(RAC)
      const slots = state.grid.filter((c) => c.kind === 'empty' && c.restrictedSlot).length
      if (!inHand) {
        return {
          steps: [road(false), killed, step('rac', 'Royal Access', 'current', 'add the card'), atziriLater],
          now: "Add the Royal Access Chamber card you took from Xipocado's console.",
          actions: [{ action: 'add_rac', label: '+ Add the card', primary: true }],
          ...(lowLevel ? { warn: `Area level ${state.templeAreaLevel} < 75: the console won't offer it (CARD-6).` } : {}),
        }
      }
      if (slots === 0) {
        return {
          steps: [road(false), killed, step('rac', 'Royal Access', 'current', 'mark tiles'), atziriLater],
          now: 'It goes only on tiles the console offers — mark them on the grid (PLACE-7).',
          actions: [{ action: 'mark_slots', label: '▢ Mark offered tiles', primary: true }],
        }
      }
      return {
        steps: [road(false), killed, step('rac', 'Royal Access', 'current', 'place it'), atziriLater],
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
        steps: [road(false), killed, step('rac', 'Royal Access', 'current', n === null ? 'cut off' : n === 0 ? 'linked' : `link: ${tiles(n)}`), atziriLater],
        now:
          n === null
            ? 'No road can link it and Atziri — check the grid (Temple check).'
            : n === 0
              ? 'All linked — in the run: complete the Royal Access Chamber, then fight Atziri (PROG-2/3).'
              : `Link it${at} and Atziri: ${tiles(n)} more, in the run you fight her. It is linked last: once linked, it burns when you leave (PROG-4).`,
        actions: n === 0 ? [KILLED_ATZIRI] : [],
        ...(racLinkedAlone(state, derived) ? { warn: "It is linked, Atziri is not — link her in this run, or it burns when you leave (PROG-4)." } : {}),
      }
    }
    case 'reach_atziri':
      return {
        steps: [road(true), killed, step('rac', 'Royal Access', 'done', 'completed'), step('atziri', 'Atziri', roadBuilt ? 'current' : 'todo', roadBuilt ? 'fight her' : 'final fight')],
        now: roadBuilt ? "Atziri's Chamber is linked — go fight her." : roadNow,
        actions: [KILLED_ATZIRI],
      }
  }
}
