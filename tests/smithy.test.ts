import { describe, expect, it } from 'vitest'
import { TRANSCENDENT_PROGRESS, type TempleState } from '../src/domain/types'
import { cellIndex } from '../src/domain/coords'
import { deriveTemple } from '../src/engine/derive'
import { templeValue } from '../src/optimizer/farming'
import { planHand } from '../src/optimizer/handPlan'
import { recommendCard, recommendHand, recommendMedallions } from '../src/optimizer/recommend'
import { protectionHint, smithyCounts, smithyNeeds, upgradeHint } from '../src/optimizer/smithy'
import { parseTempleState, serializeTempleState } from '../src/persistence/io'
import { decodeShare, encodeShare } from '../src/persistence/share'
import { createInitialState, reducer } from '../src/state/store'
import { build, idx } from './helpers'

const farm = (rooms: Record<string, string>, cards: string[] = []): TempleState =>
  ({ ...build(rooms), objective: 'farming', farmingTarget: 'smithy', cards })
const forge = { E1: 'path:NESW', D1: 'smithy', C1: 'golem_works' }
const powered = { ...forge, F1: 'generator' }
const value = (s: TempleState) => templeValue(s, deriveTemple(s), 'smithy', 'strict').total
const bestIndex = (s: TempleState, code: string) => {
  const b = recommendCard(s, code)!.best!
  return cellIndex(b.x, b.y)
}

describe('Smithy profile', () => {
  it('prefers a Smithy over an Alchemy Lab and leaves Currency unchanged', () => {
    const s = farm({ E1: 'path:NESW' }, ['alchemy_lab', 'smithy'])
    expect(recommendHand(s).find(h => h.star)?.code).toBe('smithy')
    expect(recommendHand({ ...s, farmingTarget: 'currency' }).find(h => h.star)?.code).toBe('alchemy_lab')
    expect(planHand(s)?.kept).toEqual(['alchemy_lab'])
  })

  it('considers the Path before blocking the Foyer with a room', () => {
    const s = farm({}, ['smithy', 'path:NESW', 'generator', 'golem_works'])
    expect(recommendHand(s).find(h => h.star)?.code).toBe('path:NESW')
    const plan = planHand(s)!
    expect(plan.steps[0]!.code).toBe('path:NESW')
    const end = reducer(createInitialState(s), { type: 'card/placeMany', steps: plan.steps }).temple
    expect(smithyCounts(end, deriveTemple(end))).toEqual({ ready: 1, maxed: 0 })
    expect(plan.result).toContain('III+ 0 → 1')
  })

  it('places a Workshop where it serves both Smithies', () => {
    const s = farm({ E1: 'path:NESW', E2: 'path:NESW', D1: 'smithy', E3: 'path:NESW', D3: 'smithy' })
    expect(bestIndex(s, 'golem_works')).toBe(idx('D2'))
    const hint = recommendMedallions({ ...s, medallions: { 'uromoti:golem_works': 1 } })
    expect(hint.get('uromoti:golem_works')).toMatchObject({ cell: 'D2', beneficial: true })
  })

  it('prefers a powerable site with space for a Workshop', () => {
    const s = farm({ E1: 'path:NES' })
    expect([idx('E2'), idx('F1')]).toContain(bestIndex(s, 'smithy'))
    expect(value(farm(forge))).toBeGreaterThan(value(farm({ ...forge, E2: 'garrison', F1: 'garrison' })))
    expect(value(farm({ ...forge, E1: 'path:?' }))).toBeLessThan(value(farm(forge)))
  })

  it('only credits verified power, connections and the real tier cap', () => {
    const s = farm({ ...powered, D1: 'smithy+q', H8: 'smithy', H9: 'golem_works' })
    expect(smithyCounts(s, deriveTemple(s))).toEqual({ ready: 1, maxed: 0 })
    expect(templeValue(s, deriveTemple(s), 'smithy', 'strict').perCell.has(idx('H8'))).toBe(false)
    s.atlasNotables = [TRANSCENDENT_PROGRESS]
    expect(smithyCounts(s, deriveTemple(s))).toEqual({ ready: 1, maxed: 1 })
    const unknown = farm({ ...powered, E1: 'path:?' })
    expect(smithyNeeds(unknown, deriveTemple(unknown), idx('D1')).powered).toBe(false)
    expect(smithyCounts(unknown, deriveTemple(unknown)).ready).toBe(0)
    expect(recommendCard(unknown, 'generator')!.best).toBeNull()
  })

  it('warns when consuming the last Workshop space', () => {
    const s = farm({ E1: 'path:NESW', E2: 'path:NESW', D1: 'smithy', C1: 'garrison' })
    const r = recommendCard(s, 'alchemy_lab')!
    const conflict = [r.best!, ...r.alternatives].find(m => cellIndex(m.x, m.y) === idx('D2'))
    expect(conflict?.risks.join(' ')).toContain('last Workshop')
    expect(conflict?.beneficial).toBe(false)
  })

  it('flags blocking the last direct power slot or opening a new boss route', () => {
    const s = farm({ ...forge, E1: 'path:ESW', F2: 'architect_chamber' })
    const placement = recommendCard(s, 'alchemy_lab')!.alternatives.find(m => cellIndex(m.x, m.y) === idx('F1'))
    expect(placement?.risks.join(' ')).toContain('last direct Dynamo')
    expect(placement?.risks.join(' ')).toContain('boss route')
    expect(placement?.beneficial).toBe(false)
  })

  it('builds a shared farm from six cards without spending held medallions', () => {
    const s = farm({}, ['path:NESW', 'smithy', 'golem_works', 'generator', 'smithy', 'alchemy_lab'])
    s.medallions = { quipolatl: 1 }
    const plan = planHand(s)!
    const end = reducer(createInitialState(s), { type: 'card/placeMany', steps: plan.steps }).temple
    expect(smithyCounts(end, deriveTemple(end))).toEqual({ ready: 2, maxed: 0 })
    expect(end.medallions).toEqual({ quipolatl: 1 })
    expect(end.cards).toEqual(['alchemy_lab'])
  })

  it('finds a shared Dynamo as the most costly single loss', () => {
    const s = farm({ ...forge, F1: 'smithy', G1: 'golem_works', E2: 'generator' })
    expect(protectionHint(s, deriveTemple(s))).toEqual({ label: 'E2', lost: 2, lostIV: 0 })
  })

  it('only spends a tier-up on explicit confirmation and undoes both changes', () => {
    const s = farm(powered)
    s.medallions = { quipolatl: 1 }
    expect(upgradeHint(s, deriveTemple(s))).toBeNull()
    s.atlasNotables = [TRANSCENDENT_PROGRESS]
    const start = createInitialState(s)
    const upgrade = { type: 'medallion/upgradeSmithy', index: idx('D1') } as const
    expect(reducer(start, { ...upgrade, index: idx('C1') })).toBe(start)
    const used = reducer(start, upgrade)
    expect(used.temple.medallions).toEqual({})
    expect(smithyCounts(used.temple, deriveTemple(used.temple)).maxed).toBe(1)
    expect(reducer(used, upgrade)).toBe(used)
    expect(reducer(used, { type: 'history/undo' }).temple).toEqual(s)
  })

  it('prioritizes a tier II upgrade, never stacks or recommends a disputed tier', () => {
    const s = farm({ ...powered, E2: 'smithy' })
    s.medallions = { quipolatl: 1 }
    s.atlasNotables = [TRANSCENDENT_PROGRESS]
    expect(upgradeHint(s, deriveTemple(s))?.index).toBe(idx('E2'))
    for (const room of ['smithy+q', 'smithy@1']) {
      const t = { ...farm({ ...forge, D1: room }), medallions: s.medallions }
      expect(upgradeHint(t, deriveTemple(t))).toBeNull()
    }
  })

  it('round-trips JSON and share codes without changing older saves', () => {
    const s = farm(powered)
    for (const result of [parseTempleState(JSON.parse(serializeTempleState(s))), decodeShare(encodeShare(s))]) {
      expect(result).toMatchObject({ ok: true, state: { farmingTarget: 'smithy', objective: 'farming' } })
    }
    expect(parseTempleState({ ...s, farmingTarget: undefined })).toMatchObject({ state: { farmingTarget: 'balanced' } })
  })
})
