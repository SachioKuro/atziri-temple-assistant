import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { emptyCell, withCell } from '../src/domain/state'
import { bossContext } from '../src/optimizer/bossRush'
import { planHand, planRoles } from '../src/optimizer/handPlan'
import { medallionFinishes, recommendCard, recommendHand, recommendMedallions } from '../src/optimizer/recommend'
import { CURRENT_KEY } from '../src/persistence/storage'
import { createInitialState, reducer } from '../src/state/store'
import { at, build, idx } from './helpers'

const spy = 'uromoti:spymaster'
const lab = 'uromoti:thaumaturge'
// The road through E9 is complete. D4 is a connected Path one gap away from the key.
const board = {
  ...build({
    E1: 'path:NS', E2: 'path:NES', E3: 'path:NSW', E4: 'path:NESW', E5: 'path:NESW',
    E6: 'path:NSW', E7: 'path:NES', E8: 'path:NSW', E9: 'path:NESW',
    D4: 'path:NEW', D5: 'corruption_chamber', D7: 'garrison', D8: 'golem_works', D9: 'alchemy_lab',
    F4: 'thaumaturge', F5: 'alchemy_lab', F7: 'alchemy_lab', F9: 'thaumaturge',
    G7: 'architect_chamber', B4: 'royal_access_chamber',
  }),
  medallions: { [spy]: 1, [lab]: 1 },
}
const shortRoad = withCell(board, emptyCell(at('E9').x, at('E9').y))

describe('Boss Rush with saved room medallions', () => {
  it('finds both C4 alternatives and chooses only one even with zero cards', () => {
    expect(bossContext(board).plan?.placements).toBe(1)
    const hints = recommendMedallions(board)
    expect(medallionFinishes(hints)).toHaveLength(2)
    for (const key of [spy, lab]) {
      expect(hints.get(key)).toMatchObject({ cell: 'C4', beneficial: true, summary: expect.stringContaining('B4') })
      const plan = planHand(board, key)!
      expect(plan.steps).toEqual([expect.objectContaining({ ...at('C4'), medallionKey: key })])
      expect(plan.architect?.verdict).toBe('skip')
      expect(plan.result).toBe('Road 1 → 0')
      expect(board.medallions).toEqual({ [spy]: 1, [lab]: 1 })
      const after = reducer(createInitialState(board), { type: 'card/placeMany', steps: plan.steps })
      expect(after.temple.medallions).toEqual({ [key === spy ? lab : spy]: 1 })
      expect(after.temple.grid[idx('C4')].roomId).toBe(plan.steps[0].code)
      const boss = bossContext(after.temple)
      expect(boss.base.reachStrict.has(idx('B4'))).toBe(true)
      expect(boss.base.atziri.strict).toBe(true)
      expect(boss.plan?.placements).toBe(0)
      expect(planHand(after.temple)).toBeNull()
      expect(reducer(after, { type: 'history/undo' }).temple).toEqual(board)
    }
  })

  it('shows the choice in the sidebar instead of telling the player to leave', () => {
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === CURRENT_KEY ? JSON.stringify(board) : null })
    try {
      const markup = renderToStaticMarkup(createElement(App))
      expect(markup).toContain('Royal Access at B4 → Atziri this run')
      expect(markup).toContain('Study → C4')
      expect(markup).toContain('Laboratory → C4')
      expect(markup).toContain('Plan with Uromoti')
      expect(markup).not.toContain('Hand placed — run the temple')
      expect(markup).not.toContain('Add the cards the console offered')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('saves medallions when a hand card can finish and prefers an available Path', () => {
    for (const cards of [['spymaster'], ['path:EW'], ['spymaster', 'path:EW']]) {
      const s = { ...board, cards }
      const plan = planHand(s)!
      expect(medallionFinishes(recommendMedallions(s), recommendHand(s))).toEqual([])
      expect(plan.steps[0]).toMatchObject({ ...at('C4'), code: cards.at(-1) })
      expect(plan.steps.some(step => step.medallionKey)).toBe(false)
      expect(reducer(createInitialState(s), { type: 'card/placeMany', steps: plan.steps }).temple.medallions).toEqual(board.medallions)
    }
  })

  it('never connects the key prematurely, then recalculates both resources after a card', () => {
    expect(planHand(shortRoad)).toBeNull()
    expect(medallionFinishes(recommendMedallions(shortRoad))).toEqual([])
    expect(recommendCard(shortRoad, 'spymaster', 'medallion')?.heldBack).toMatchObject(at('C4'))
    for (const code of ['path:NS', 'smithy']) {
      const s = { ...shortRoad, cards: [code] }
      const plan = planHand(s)!
      expect(plan.steps).toEqual([
        expect.objectContaining({ ...at('E9'), code }),
        expect.objectContaining({ ...at('C4'), medallionKey: spy }),
      ])
      const after = reducer(createInitialState(s), { type: 'card/placeMany', steps: plan.steps })
      expect(after.temple.cards).toEqual([])
      expect(after.temple.medallions).toEqual({ [lab]: 1 })
      expect(bossContext(after.temple).plan?.placements).toBe(0)
      expect(reducer(after, { type: 'history/undo' }).temple).toEqual(s)
    }
  })

  it('rejects stale inventory and never takes an identical card for a medallion', () => {
    const step = planHand(board, spy)!.steps[0]
    expect(planRoles(['spymaster'], [step])).toEqual([null])
    const before = createInitialState({ ...board, cards: ['spymaster'], medallions: { [lab]: 1 } })
    for (const key of [spy, lab]) {
      const result = reducer(before, { type: 'card/placeMany', steps: [{ ...step, medallionKey: key }] })
      expect(result.temple).toBe(before.temple)
    }
    const s = createInitialState({ ...board, cards: ['spymaster'], medallions: { [spy]: 2 } })
    const result = reducer(s, { type: 'card/placeMany', steps: [step] })
    expect(result.temple.medallions).toEqual({ [spy]: 1 })
    expect(result.temple.cards).toEqual(['spymaster'])
  })

  it('keeps vaults, generators, other medallions and farm inventories out of the shortcut', () => {
    expect(planHand({ ...board, medallions: { 'uromoti:treasure_vault': 1, 'uromoti:generator': 1, quipolatl: 1 } })).toBeNull()
    expect(planHand({ ...board, objective: 'farming', farmingTarget: 'smithy' })).toBeNull()
    expect(planHand({ ...board, medallions: { [spy]: 0 } })).toBeNull()
    expect(planHand({ ...board, medallions: {} })).toBeNull()
    const other = build({ B4: 'currency_vault', C4: 'spymaster' }, board)
    expect(bossContext(other).base.reachStrict.has(idx('B4'))).toBe(false)
  })
})
