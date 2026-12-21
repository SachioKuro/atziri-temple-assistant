import { describe, expect, it } from 'vitest'
import { planHand, planRoles } from '../src/optimizer/handPlan'
import { createInitialState, reducer } from '../src/state/store'
import { getCell } from '../src/domain/state'
import type { TempleState } from '../src/domain/types'
import { at, build } from './helpers'

const withHand = (t: TempleState, cards: string[]): TempleState => ({ ...t, cards })

describe('plan the whole hand', { timeout: 30_000 }, () => {
  it('Boss Rush: Paths build the road from the Foyer and the road left shrinks', () => {
    const temple = withHand(build({ G7: 'architect_chamber' }), ['path:NS', 'path:NS', 'path:NESW'])
    const plan = planHand(temple)!
    expect(plan.steps.length).toBe(3)
    expect(plan.steps.map((s) => `${s.x},${s.y}`)).toContain(`${at('E1').x},${at('E1').y}`)
    const [from, to] = plan.result.match(/\d+/g)!.map(Number)
    expect(to).toBeLessThan(from!)
    expect(plan.kept).toEqual([])
  })

  it('placing the plan is one undo step, and each placement is legal in order', () => {
    const temple = withHand(build({ G7: 'architect_chamber' }), ['path:NS', 'path:NESW', 'path:NS'])
    const plan = planHand(temple)!
    const s0 = createInitialState(temple)
    const s1 = reducer(s0, { type: 'card/placeMany', steps: plan.steps.map(({ code, x, y }) => ({ code, x, y })) })
    for (const step of plan.steps) expect(getCell(s1.temple, step.x, step.y).kind).toBe('path')
    expect(s1.temple.cards).toEqual(plan.kept)
    expect(s1.history.past).toHaveLength(1)
    expect(reducer(s1, { type: 'history/undo' }).temple.cards).toEqual(temple.cards)
  })

  it('a plan that no longer fits stops at the first step that fails', () => {
    const s0 = createInitialState(withHand(build({ E1: 'path:NS' }), ['path:NS']))
    const s1 = reducer(s0, { type: 'card/placeMany', steps: [{ code: 'path:NS', x: at('E1').x, y: at('E1').y }] })
    expect(s1.temple).toBe(s0.temple)
    expect(s1.ui.message?.kind).toBe('error')
  })

  it('Farming: the plan raises the temple value', () => {
    const base = build({ E1: 'path:NESW', E2: 'path:NESW' })
    const plan = planHand({ ...withHand(base, ['garrison', 'commander', 'armoury']), objective: 'farming', farmingTarget: 'balanced' })!
    expect(plan.steps.length).toBeGreaterThan(0)
    expect(Number(plan.result.match(/[\d.]+/)![0])).toBeGreaterThan(0)
  })

  it('an empty hand → no plan', () => {
    expect(planHand(withHand(build({}), []))).toBeNull()
  })

  it('nothing advances the road: the plan says where it goes on, and offers the least harmful card (CARD-7)', () => {
    // A user's temple: the road stops at E3 heading north; the Architect sits at H8.
    const temple = withHand(
      build({
        E1: 'path:NES',
        E2: 'path:NESW',
        E3: 'path:NESW',
        D2: 'path:EW',
        C2: 'path:NESW',
        F1: 'path:ESW',
        C1: 'garrison',
        F3: 'garrison',
        G1: 'garrison',
        H8: 'architect_chamber',
      }),
      ['path:NEW', 'alchemy_lab', 'smithy', 'path:NE', 'thaumaturge', 'corruption_chamber'],
    )
    const plan = planHand(temple)!
    expect(plan.stall).toBeDefined()
    expect(plan.stall!.reasons[0]).toContain('E4')
    expect(plan.stall!.reasons[0]).toContain('toward E3')
    expect(plan.result).toBe('No progress')
    expect(plan.steps).toHaveLength(1)
    const [step] = plan.steps
    expect(['path:NEW', 'path:NE']).not.toContain(step!.code)
    expect(plan.kept).toHaveLength(5)
    const s1 = reducer(createInitialState(temple), { type: 'card/placeMany', steps: [{ code: step!.code, x: step!.x, y: step!.y }] })
    expect(getCell(s1.temple, step!.x, step!.y).roomId).toBe(step!.code)
    // Every skipped card says why.
    const why = new Map(plan.skipped.map((s) => [s.code, s.why]))
    expect(why.get('path:NE')).toBe('No cell brings the road closer.')
    expect(why.get('smithy')).toContain('No spot beside the road')
    expect(plan.kept.every((c) => why.has(c))).toBe(true)
  })

  it('a Restricted card with no marked tile is skipped with the reason (PLACE-7)', () => {
    const plan = planHand(withHand(build({ G7: 'architect_chamber' }), ['path:NS', 'currency_vault']))!
    expect(plan.kept).toEqual(['currency_vault'])
    expect(plan.skipped).toEqual([{ code: 'currency_vault', why: 'Goes only on tiles the console offers — none are marked (PLACE-7).' }])
  })

  it('plan roles: each step takes the first unused card of its kind, the rest are skipped', () => {
    const roles = planRoles(
      ['garrison', 'path:NS', 'garrison', 'smithy'],
      [
        { code: 'path:NS', x: at('E1').x, y: at('E1').y, summary: '' },
        { code: 'garrison', x: at('D1').x, y: at('D1').y, summary: '' },
      ],
    )
    expect(roles).toEqual([{ n: 2, cell: 'D1' }, { n: 1, cell: 'E1' }, null, null])
  })
})
