import type { Dispatch } from 'react'
import type { TempleState } from '../domain/types'
import { TRANSCENDENT_PROGRESS } from '../domain/types'
import type { Action } from '../state/store'
import { CHECKED_VERSIONS, DATA_PATCH } from '../domain/catalog'

interface Props {
  temple: TempleState
  dispatch: Dispatch<Action>
}

export function TemplePanel({ temple, dispatch }: Props) {
  const p = temple.progression
  const tp = temple.atlasNotables.includes(TRANSCENDENT_PROGRESS)
  const lowLevel = temple.templeAreaLevel !== undefined && temple.templeAreaLevel < 75
  return (
    <details className="panel collapsible">
      <summary className="panel-head">
        <h2>Temple &amp; progression</h2>
        <span className="muted small">
          AL {temple.templeAreaLevel ?? '?'} · {tp ? 'T4 on' : 'T3 cap'}
        </span>
      </summary>
      <div className="form-grid">
        <label htmlFor="game-version">Game version</label>
        <input
          id="game-version"
          className="input"
          value={temple.gameVersion}
          onChange={(e) => dispatch({ type: 'temple/settings', gameVersion: e.target.value })}
          title={`Rules are checked for PoE2 ${CHECKED_VERSIONS.join(' and ')} (data from the ${DATA_PATCH} game files)`}
        />

        <label htmlFor="area-level">Temple area level</label>
        <input
          id="area-level"
          className="input"
          type="number"
          min={1}
          max={100}
          value={temple.templeAreaLevel ?? ''}
          placeholder="unknown"
          onChange={(e) => dispatch({ type: 'temple/settings', templeAreaLevel: e.target.value === '' ? null : Number(e.target.value) })}
        />
      </div>
      {lowLevel && <p className="warn-text small">Below 75 the Architect won't offer the Royal Access Chamber.</p>}

      <label className="check">
        <input type="checkbox" checked={tp} onChange={(e) => dispatch({ type: 'temple/settings', transcendentProgress: e.target.checked })} />
        Atlas notable “Transcendent Progress” (tier cap 4, TIER-1)
      </label>

      <fieldset className="progression">
        <legend className="small muted">Atziri progression</legend>
        <label className="check">
          <input type="checkbox" checked={p.royalAccessUnlocked} onChange={(e) => dispatch({ type: 'temple/progression', patch: { royalAccessUnlocked: e.target.checked } })} />
          Architect defeated — Royal Access Chamber card obtained
        </label>
        <label className="check" title="Mirrors the grid: place the Royal Access Chamber to set it">
          <input type="checkbox" checked={p.royalAccessPlaced} disabled readOnly />
          Royal Access Chamber placed (from grid)
        </label>
        <label className="check">
          <input type="checkbox" checked={p.royalAccessCompleted} onChange={(e) => dispatch({ type: 'temple/progression', patch: { royalAccessCompleted: e.target.checked } })} />
          Royal Access Chamber completed
        </label>
        <label className="check">
          <input type="checkbox" checked={p.atziriUnlocked} onChange={(e) => dispatch({ type: 'temple/progression', patch: { atziriUnlocked: e.target.checked } })} />
          Atziri's door unlocked
        </label>
      </fieldset>
    </details>
  )
}
