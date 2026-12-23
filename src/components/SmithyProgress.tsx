import { useMemo, type Dispatch } from 'react'
import { cellLabel } from '../domain/coords'
import { roman } from '../domain/format'
import type { TempleState } from '../domain/types'
import type { DerivedTemple } from '../engine/derive'
import { protectionHint, smithyCounts, smithyNeeds, upgradeHint } from '../optimizer/smithy'
import type { Action } from '../state/store'
import { RoomIcon } from './Glyphs'

interface Props {
  temple: TempleState
  derived: DerivedTemple
  dispatch: Dispatch<Action>
}

function nextUpgrade(temple: TempleState, d: DerivedTemple, i: number): string {
  if (!d.reachStrict.has(i)) return 'Check the link to the Foyer'
  const { tier, powered, workshop, workshopSpace } = smithyNeeds(temple, d, i)
  if (d.cells[i]!.tier?.mismatch) return 'Check the observed tier'
  if (tier === d.tierCap) return tier === 4 ? 'Immaculate Forge' : 'At cap · unlock tier IV on the Atlas'
  const needs: string[] = []
  if (!workshop) needs.push(workshopSpace ? 'Workshop' : 'space for Workshop')
  if (!powered) needs.push('Dynamo power')
  if (!temple.grid[i]!.medallion && d.tierCap === 4) needs.push('Quipolatl')
  return needs.join(' + ')
}

export function SmithyProgress({ temple, derived, dispatch }: Props) {
  const { ready, maxed } = smithyCounts(temple, derived)
  const smithies = temple.grid.flatMap((c, i) => c.roomId === 'smithy' ? [i] : [])
  const upgrade = upgradeHint(temple, derived)
  const protect = useMemo(() => temple.medallions.juatalotli ? protectionHint(temple, derived) : null, [temple, derived])
  const label = (i: number) => cellLabel(temple.grid[i]!.x, temple.grid[i]!.y)
  return (
    <section className="panel smithy-progress" aria-label="Smithy progress">
      <header className="panel-head">
        <RoomIcon roomId="smithy" size={28} />
        <h2>Smithy farm</h2>
        <span className="chip" title="Linked Smithies at tier III or IV out of all Smithies">III+ <b>{ready}/{smithies.length}</b></span>
        <span className="chip" title="Linked tier IV Smithies">IV <b>{maxed}</b></span>
      </header>
      <label className="check">
        <input type="checkbox" checked={derived.tierCap === 4}
          onChange={e => dispatch({ type: 'temple/settings', transcendentProgress: e.target.checked })} />
        Transcendent Progress unlocked (tier IV)
      </label>
      {smithies.length === 0 ? (
        <div className="small">Place Bronzeworks by a Path exit. Add an adjacent Workshop and supply Dynamo power to reach tier III.</div>
      ) : (
        <details>
          <summary className="small">Upgrades by room · target tier {roman(derived.tierCap)}</summary>
          <ul className="plain small">
            {smithies.map(i => (
              <li key={i}>
                <strong>{label(i)} · {roman(derived.cells[i]!.tier!.strict)}</strong> {nextUpgrade(temple, derived, i)}
              </li>
            ))}
          </ul>
        </details>
      )}
      {upgrade && (
        <div className="smithy-upgrade">
          <span>Quipolatl · {label(upgrade.index)} {roman(upgrade.tier)} → {roman(upgrade.tier + 1)}</span>
          <button className="btn small" title="After use in game, record +1 tier and remove one held medallion"
            onClick={() => dispatch({ type: 'medallion/upgradeSmithy', index: upgrade.index })}>Mark used</button>
          {upgrade.tier === 3 && <span className="warn-text small">Confirm tier IV in game before using Quipolatl.</span>}
        </div>
      )}
      {protect && (
        <div className="small">If Juatalotli works in game, consider {protect.label}. Without this room, the model loses {protect.lost} tier III+ and {protect.lostIV} tier IV Smithies.</div>
      )}
      <div className="muted small">Keep spare rooms for destabilisation. Skip the Architect and Atziri while maintaining the farm.</div>
    </section>
  )
}
