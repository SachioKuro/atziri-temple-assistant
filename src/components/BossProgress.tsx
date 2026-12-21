import type { Dispatch } from 'react'
import type { Action } from '../state/store'
import { type BossProgress as Progress, type ProgressAction, type StepId, RAC } from '../optimizer/progress'
import { PathIcon, RoomIcon } from './Glyphs'

const ICON: Record<Exclude<StepId, 'road'>, string> = { architect: 'architect_chamber', rac: 'royal_access_chamber', atziri: 'atziri_chamber' }

interface Props {
  progress: Progress
  cards: readonly string[]
  dispatch: Dispatch<Action>
}

/** Boss Rush at a glance: road → Architect → Royal Access Chamber → Atziri, what to do now, one-click progress. */
export function BossProgress({ progress, cards, dispatch }: Props) {
  const run = (a: ProgressAction) => {
    switch (a) {
      case 'mark_architect':
        dispatch({ type: 'ui/mode', mode: 'edit' })
        dispatch({ type: 'ui/brush', brush: { kind: 'room', roomId: 'architect_chamber' } })
        return
      case 'mark_slots':
        dispatch({ type: 'ui/mode', mode: 'edit' })
        dispatch({ type: 'ui/brush', brush: { kind: 'slot' } })
        return
      case 'killed_architect':
        dispatch({ type: 'temple/progression', patch: { royalAccessUnlocked: true } })
        dispatch({ type: 'ui/message', message: { kind: 'info', text: 'Architect killed ✓ — next: the Royal Access Chamber · Ctrl+Z to undo' } })
        return
      case 'rac_completed':
        dispatch({ type: 'temple/progression', patch: { royalAccessCompleted: true } })
        dispatch({ type: 'ui/message', message: { kind: 'info', text: 'Royal Access Chamber completed ✓ — only the road to Atziri is left · Ctrl+Z to undo' } })
        return
      case 'add_rac':
        dispatch({ type: 'card/add', code: RAC })
        return
      case 'select_rac':
        dispatch({ type: 'ui/selectCard', index: cards.indexOf(RAC) })
        return
    }
  }

  return (
    <section className="panel boss-progress" aria-label="Boss Rush progress">
      <header className="panel-head">
        <h2>Road to Atziri</h2>
        <span
          className="muted small"
          title="The road to Atziri first, over as many runs as it takes (STRAT-BR-6). Then at least two runs (PROG-5): 1 — link and kill the Architect for the Royal Access Chamber card; 2 — link the chamber, complete it, fight Atziri. With the road kept, a fight every other run."
        >
          road, then 2 runs
        </span>
      </header>
      <ol className="stepper">
        {progress.steps.map((s) => (
          <li key={s.id} className={`step ${s.state}`} aria-current={s.state === 'current' ? 'step' : undefined}>
            <span className="step-icon">
              {s.id === 'road' ? <PathIcon exits={['N', 'S']} size={40} diamond /> : <RoomIcon roomId={ICON[s.id]} size={42} />}
              {s.state === 'done' && <span className="step-check">✓</span>}
            </span>
            <span className="step-title">{s.title}</span>
            <span className="step-status">{s.status}</span>
          </li>
        ))}
      </ol>
      <div className="step-now">
        <p>{progress.now}</p>
        {progress.warn && <p className="warn-text small">{progress.warn}</p>}
        {progress.actions.length > 0 && (
          <div className="step-actions">
            {progress.actions.map((a) => (
              <button key={a.action} className={`btn small ${a.primary ? 'primary' : ''}`} onClick={() => run(a.action)}>
                {a.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
