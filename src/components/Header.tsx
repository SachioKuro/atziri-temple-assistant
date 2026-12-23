import type { Dispatch } from 'react'
import type { FarmingTarget, TempleState } from '../domain/types'
import type { Action, Mode, ViewMode } from '../state/store'
import { DATA_PATCH, GAME_VERSION, versionChecked } from '../domain/catalog'

interface Props {
  temple: TempleState
  mode: Mode
  view: ViewMode
  canUndo: boolean
  canRedo: boolean
  onTemples: () => void
  onScreenshot: () => void
  dispatch: Dispatch<Action>
}

const TARGETS: Array<[FarmingTarget, string]> = [
  ['balanced', 'Balanced'],
  ['currency', 'Currency'],
  ['smithy', 'Smithy'],
  ['lineage_gems', 'Lineage Gems'],
  ['crafting', 'Crafting'],
  ['experience', 'Experience'],
]

export function Header({ temple, mode, view, canUndo, canRedo, onTemples, onScreenshot, dispatch }: Props) {
  const mismatch = !versionChecked(temple.gameVersion)
  return (
    <header className="app-header">
      <div className="brand">
        <span className="brand-mark" aria-hidden>
          ◆
        </span>
        <div>
          <h1>Atziri Temple Assistant</h1>
          <span
            className={`patch-badge ${mismatch ? 'bad' : ''}`}
            title={`Room data from the PoE2 ${DATA_PATCH} game files, compared with the ${GAME_VERSION} game files: the temple did not change (patch notes up to 1.0.0c agree)`}
          >
            PoE2 {GAME_VERSION} ✓
          </span>
        </div>
      </div>

      <div className="controls">
        <div className="segmented" role="radiogroup" aria-label="Objective">
          <button role="radio" aria-checked={temple.objective === 'boss_rush'} className={temple.objective === 'boss_rush' ? 'active' : ''} onClick={() => dispatch({ type: 'temple/objective', objective: 'boss_rush' })}>
            Boss Rush
          </button>
          <button role="radio" aria-checked={temple.objective === 'farming'} className={temple.objective === 'farming' ? 'active' : ''} onClick={() => dispatch({ type: 'temple/objective', objective: 'farming' })}>
            Farming
          </button>
        </div>
        {temple.objective === 'farming' && (
          <select className="input compact" aria-label="Farming target" value={temple.farmingTarget} onChange={(e) => dispatch({ type: 'temple/farmingTarget', target: e.target.value as FarmingTarget })}>
            {TARGETS.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        )}

        <div className="segmented" role="radiogroup" aria-label="Mode">
          <button role="radio" aria-checked={mode === 'plan'} className={mode === 'plan' ? 'active' : ''} onClick={() => dispatch({ type: 'ui/mode', mode: 'plan' })} title="Select cards and place them">
            Plan
          </button>
          <button role="radio" aria-checked={mode === 'edit'} className={mode === 'edit' ? 'active' : ''} onClick={() => dispatch({ type: 'ui/mode', mode: 'edit' })} title="Copy your in-game temple cell by cell">
            Edit
          </button>
        </div>

        <div className="segmented" role="radiogroup" aria-label="Grid view">
          <button role="radio" aria-checked={view === 'diamond'} className={view === 'diamond' ? 'active' : ''} onClick={() => dispatch({ type: 'ui/view', view: 'diamond' })} title="Rotated like the in-game console (Foyer bottom-left)">
            ◇ Game
          </button>
          <button role="radio" aria-checked={view === 'square'} className={view === 'square' ? 'active' : ''} onClick={() => dispatch({ type: 'ui/view', view: 'square' })} title="Square grid (Foyer at the bottom)">
            □ Square
          </button>
        </div>

        <div className="segmented history" aria-label="History">
          <button onClick={() => dispatch({ type: 'history/undo' })} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
            ↶
          </button>
          <button onClick={() => dispatch({ type: 'history/redo' })} disabled={!canRedo} title="Redo (Ctrl+Y)" aria-label="Redo">
            ↷
          </button>
        </div>

        <button className="btn" onClick={onScreenshot} title="Read or update the temple from a Temple Console screenshot — after every run too (or press Ctrl+V)">
          Screenshot
        </button>

        <button className="btn" onClick={onTemples} title="Save, load, share, import or export temples">
          Temples
        </button>
      </div>
    </header>
  )
}
