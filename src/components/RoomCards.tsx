import type { Dispatch } from 'react'
import type { Action } from '../state/store'
import type { HandHint } from '../optimizer/recommend'
import { MAX_CARDS, cardInGameName, cardTitle, parseCard, pathShapeLabel } from '../domain/cards'
import { PathIcon, RoomIcon } from './Glyphs'

interface Props {
  cards: readonly string[]
  selected: number | null
  diamond: boolean
  /** Best move of each card (optimizer); ★ = place first. */
  hints?: readonly HandHint[]
  /** While a whole-hand plan is shown: each card's step and cell, or null = skipped. */
  roles?: ReadonlyArray<{ n: number; cell: string } | null>
  /** Opens the screenshot reader for a new run (shown when the hand is empty). */
  onNextRun?: () => void
  /** Plan mode: work out the whole hand at once. */
  onPlanAll?: () => void
  /** A Boss Rush may finish with a room medallion even after all cards are used. */
  planWithMedallion?: boolean
  planBusy?: boolean
  /** Opens the screenshot reader for the hand. */
  onFromScreenshot?: () => void
  dispatch: Dispatch<Action>
}

export function RoomCards({ cards, selected, diamond, hints, roles, onPlanAll, planWithMedallion, planBusy, onFromScreenshot, onNextRun, dispatch }: Props) {
  const slots = Array.from({ length: MAX_CARDS }, (_, i) => cards[i])
  const showPlan = !!onPlanAll && (cards.length >= 2 || planWithMedallion)
  // Nothing in the hand helps any more: time to run the temple and bring in the next state.
  const allSkip = !roles && !!hints && cards.length > 0 && hints.length === cards.length && hints.every((h) => !h.beneficial)
  const nextRun =
    onNextRun && !roles && (cards.length === 0 || allSkip) ? (
      <div className="next-run">
        <div>
          <strong>{cards.length === 0 ? 'Hand placed — run the temple' : cards.length === MAX_CARDS ? 'No card helps right now' : 'Nothing useful left — run the temple'}</strong>
          <span className="muted small">
            {cards.length === MAX_CARDS
              ? 'One card is still needed to run the temple (CARD-7) — ▶ Plan all picks the least harmful.'
              : `${cards.length > 0 ? 'The other cards burn (CARD-1). ' : ''}Then Ctrl+V a new console screenshot: board, cards and medallions update, progress stays.`}
          </span>
        </div>
        {cards.length < MAX_CARDS && (
          <button className="btn primary small" onClick={onNextRun} title="Or just press Ctrl+V with the screenshot in the clipboard">
            Paste new screenshot
          </button>
        )}
      </div>
    ) : null
  return (
    <section className="panel">
      <header className="panel-head">
        <h2>Room Cards</h2>
        <span className="muted">{cards.length}/{MAX_CARDS}</span>
        {cards.length > 0 && (
          <button className="btn ghost small" onClick={() => dispatch({ type: 'card/clearAll' })} title="Remove all cards">
            Clear
          </button>
        )}
      </header>
      {cards.length === 0 && nextRun}
      <div className="card-grid">
        {slots.map((code, i) => {
          if (code === undefined) {
            return (
              <button
                key={`empty-${i}`}
                className="room-card empty"
                onClick={() => dispatch({ type: 'ui/picker', picker: { purpose: 'add' } })}
                disabled={i !== cards.length}
                aria-label="Add Room Card"
              >
                <span className="plus">+</span>
                <span className="muted small">{i === cards.length ? 'Add card' : ''}</span>
              </button>
            )
          }
          const card = parseCard(code)
          if (!card) return null
          const isSel = selected === i
          const inGame = cardInGameName(card)
          const title = cardTitle(card)
          const hint = roles ? undefined : hints?.[i]
          const role = roles?.[i]
          const skipped = roles !== undefined && !role
          return (
            <div key={`${code}-${i}`} className={`room-card ${isSel ? 'selected' : ''} type-${card.type} ${hint?.star ? 'starred' : ''} ${role ? 'planned' : ''} ${skipped ? 'skipped' : ''}`}>
              {role && (
                <span className="card-hint plan-role" title={`Step ${role.n} of the plan: ${role.cell}`}>
                  <b>{role.n}</b> → {role.cell}
                </span>
              )}
              {skipped && (
                <span className="card-hint skip" title="No useful cell — leave it: unused cards burn when you run the temple (CARD-1)">
                  skip
                </span>
              )}
              {hint &&
                (card.type === 'restricted' && !hint.cell ? (
                  <span className="card-hint skip" title="Goes only on tiles the console offers — mark them: Edit → ▢ Slot (PLACE-7)">
                    mark tiles
                  </span>
                ) : (
                  <span
                    className={`card-hint ${hint.beneficial ? 'good' : 'skip'}`}
                    title={hint.beneficial ? hint.summary : hint.cell ? `No useful cell now — optional: ${hint.cell} · ${hint.summary}` : 'No legal cell now'}
                  >
                    {hint.beneficial ? `${hint.star ? '★ ' : ''}→ ${hint.cell}` : 'skip'}
                  </span>
                ))}
              <button
                className="room-card-main"
                onClick={() => dispatch({ type: 'ui/selectCard', index: isSel ? null : i })}
                aria-pressed={isSel}
                title={isSel ? 'Deselect card' : 'Select card for placement'}
              >
                {card.type === 'path' ? <PathIcon exits={card.exits} size={46} diamond={diamond} /> : <RoomIcon roomId={card.roomId} size={46} />}
                <span className="room-card-text">
                  <span className="room-card-name">{inGame}</span>
                  <span className="muted small">
                    {card.type === 'path' ? pathShapeLabel(card.exits) : title !== inGame ? title : card.type === 'restricted' ? 'Restricted room' : 'Room'}
                  </span>
                </span>
              </button>
              <div className="room-card-actions">
                <button className="icon-btn" title="Replace card" aria-label="Replace card" onClick={() => dispatch({ type: 'ui/picker', picker: { purpose: 'replace', index: i } })}>
                  ↺
                </button>
                <button className="icon-btn" title="Remove card" aria-label="Remove card" onClick={() => dispatch({ type: 'card/remove', index: i })}>
                  ✕
                </button>
              </div>
            </div>
          )
        })}
      </div>
      {cards.length > 0 && nextRun}
      {(onFromScreenshot || showPlan) && (
        <div className="cards-actions">
          {onFromScreenshot && (
            <button className="btn" onClick={onFromScreenshot} title="Read the cards from a screenshot of the console (full screen or just the card column)">
              From screenshot
            </button>
          )}
          {showPlan && (
            <button className="btn plan-all" onClick={onPlanAll} disabled={planBusy} title="Preview the plan before placing anything">
              {planBusy ? 'Planning…' : !cards.length ? '▶ Plan with Uromoti' : cards.length === 1 ? '▶ Plan route' : `▶ Plan all ${cards.length}`}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
