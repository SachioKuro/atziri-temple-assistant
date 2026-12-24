import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ArchitectCall } from '../src/components/ArchitectCall'
import { withCell } from '../src/domain/state'
import type { TempleState } from '../src/domain/types'
import { type ArchitectAdvice, architectAdvice } from '../src/optimizer/architect'
import { bossContext } from '../src/optimizer/bossRush'
import { planHand } from '../src/optimizer/handPlan'
import { bossProgress, RAC } from '../src/optimizer/progress'
import { createInitialState, reducer } from '../src/state/store'
import { build, idx } from './helpers'

const start = { E1: 'path:NS', E2: 'path:NS', E3: 'path:NS', E4: 'path:NS', E5: 'path:NS', E6: 'path:NS' }
const branch = { ...start, E7: 'path:NESW', D7: 'path:EW', C7: 'architect_chamber' }
const road = { ...branch, E8: 'path:NS', E9: 'path:NS' }
const ready = { ...build(road), templeAreaLevel: 75 }

function render(temple: TempleState, preview?: ArchitectAdvice) {
  const boss = temple.objective === 'boss_rush' ? bossContext(temple) : null
  return renderToStaticMarkup(createElement(ArchitectCall, { temple, boss, preview }))
}

describe('Architect advice for the current run', () => {
  it('skips reachable C7 with unlinked Royal Access at C9, even without manual progression or level', () => {
    const s = build({ ...branch, C9: RAC })
    const ctx = bossContext(s)
    expect(ctx.base.reachStrict.has(idx('C7'))).toBe(true)
    expect(ctx.base.reachStrict.has(idx('C9'))).toBe(false)
    expect(ctx.plan?.placements).toBe(3)
    const html = render(s)
    expect(html).toContain('Architect · C7')
    expect(html).toContain('Skip this run')
    expect(html).toContain('Royal Access is at C9')
    expect(bossProgress(s, ctx, ctx.base).steps[1].status).toBe('card earned')
  })

  it('waits through the Atziri fight and re-evaluates once the player has left', () => {
    const linked = build({ D9: 'path:EW', C9: RAC }, ready)
    expect(bossContext(linked).plan?.placements).toBe(0)
    expect(architectAdvice(linked)).toMatchObject({ verdict: 'skip', reason: expect.stringContaining('even after fighting Atziri') })
    const completed = withCell(linked, { ...linked.grid[idx('C9')], completed: true })
    expect(architectAdvice(completed).verdict).toBe('skip')
    const next = reducer(createInitialState(completed), { type: 'temple/nextCycle' })
    expect(render(next.temple)).toContain('Kill this run')
  })

  it('respects the card in hand, manually recorded access and an unlocked door independently', () => {
    const hand = { ...ready, cards: [RAC] }
    expect(bossContext(hand).phase).toBe('place_rac')
    expect(architectAdvice(hand)).toMatchObject({ verdict: 'skip', reason: expect.stringContaining('in your hand') })
    for (const flag of ['royalAccessUnlocked', 'royalAccessCompleted', 'atziriUnlocked']) {
      expect(architectAdvice({ ...ready, progression: { ...ready.progression, [flag]: true } }).verdict).toBe('skip')
    }
  })

  it('requires a link, a complete road or on-road chamber, and area level 75+', () => {
    expect(architectAdvice(build(start)).verdict).toBe('mark')
    expect(architectAdvice({ ...build(branch), templeAreaLevel: 80 }).verdict).toBe('skip')
    const isolated = { ...build({ ...road, C7: 'garrison', A7: 'architect_chamber' }), templeAreaLevel: 80 }
    expect(architectAdvice(isolated).verdict).toBe('skip')
    const blocked = build({ E9: 'generator' }, ready)
    expect(architectAdvice(blocked).verdict).toBe('skip')
    const low = { ...ready, templeAreaLevel: 74 }
    const ctx = bossContext(low)
    expect(architectAdvice(low).verdict).toBe('skip')
    expect(bossProgress(low, ctx, ctx.base).actions).toEqual([])
    expect(architectAdvice(build(road)).verdict).toBe('checkLevel')
    expect(render(build(road))).toContain('Kill only at area level 75+')
    expect(architectAdvice(ready).verdict).toBe('kill')
  })

  it('flags a route through him differently when Royal Access already exists', () => {
    const onRoad = { ...build({ ...start, E7: 'architect_chamber', E8: 'path:NS' }), templeAreaLevel: 80 }
    expect(architectAdvice(onRoad).verdict).toBe('kill')
    const access = build({ D8: RAC, E9: 'path:NS' }, onRoad)
    expect(architectAdvice(access).verdict).toBe('checkRoute')
    expect(render(access)).toContain('Bypass him')
  })

  it('keeps the forecast separate until Place all actually completes the road', () => {
    const s = { ...build({ ...branch, E8: 'path:NS' }), templeAreaLevel: 75, cards: ['path:NS'] }
    const plan = planHand(s)!
    expect(architectAdvice(s).verdict).toBe('skip')
    expect(plan.architect?.verdict).toBe('kill')
    const html = render(s, plan.architect)
    expect(html).toContain('Skip this run')
    expect(html).toContain('After “Place all”')
    const next = reducer(createInitialState(s), { type: 'card/placeMany', steps: plan.steps })
    expect(architectAdvice(next.temple)).toEqual(plan.architect)
    expect(render(next.temple)).not.toContain('Skip this run')
  })

  it('protects the farm in every farming profile even on a boss-ready board', () => {
    for (const farmingTarget of ['smithy', 'currency', 'balanced', 'lineage_gems', 'crafting', 'experience'] as const) {
      const s: TempleState = { ...ready, objective: 'farming', farmingTarget }
      expect(architectAdvice(s).verdict).toBe('skip')
      if (farmingTarget === 'smithy') expect(render(s)).toContain('Smithies')
    }
  })
})
