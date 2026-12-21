import type { HandPlan } from '../optimizer/handPlan'
import { cardTitle, parseCard } from '../domain/cards'
import { cellLabel } from '../domain/coords'
import { PathIcon, RoomIcon } from './Glyphs'

interface Props {
  plan: HandPlan
  diamond: boolean
  onPlace: () => void
  onCancel: () => void
}

function CardBadge({ code, diamond }: { code: string; diamond: boolean }) {
  const card = parseCard(code)
  if (!card) return null
  return card.type === 'path' ? <PathIcon exits={card.exits} size={30} diamond={diamond} /> : <RoomIcon roomId={card.roomId} size={30} />
}

/** Preview of the whole hand: numbered steps (also drawn on the grid), the end result, one button to place all. */
export function HandPlanPanel({ plan, diamond, onPlace, onCancel }: Props) {
  const { stall } = plan
  return (
    <section className="panel hand-plan">
      <header className="panel-head">
        <h2>Plan for the hand</h2>
        <span className={`chip ${stall ? 'warn' : 'on'}`} title={stall ? 'No card moves the goal forward this turn' : 'Where the temple ends up after the whole plan'}>
          {plan.result}
        </span>
      </header>
      {stall && (
        <>
          <ul className="plain">
            {stall.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <p className="muted small">
            {plan.steps.length > 0
              ? 'At least one card must be placed to run the temple (CARD-7). Least harm:'
              : 'Every card’s best cell carries a risk — compare the card hints and take the lesser one (CARD-7).'}
          </p>
        </>
      )}
      {plan.steps.length > 0 && (
        <ol className="plan-steps">
          {plan.steps.map((s, i) => {
            const card = parseCard(s.code)
            return (
              <li key={`${s.code}-${i}`}>
                <span className="plan-n">{i + 1}</span>
                <CardBadge code={s.code} diamond={diamond} />
                <span className="plan-text">
                  <span>
                    <b>{cellLabel(s.x, s.y)}</b> · {card ? cardTitle(card) : s.code}
                  </span>
                  <span className="muted small">{s.summary}</span>
                </span>
              </li>
            )
          })}
        </ol>
      )}
      {plan.kept.length > 0 && (
        <p className="muted small">
          {stall
            ? `${plan.steps.length > 0 ? 'The other cards' : 'Unused cards'} burn when you run the temple (CARD-1).`
            : `Stays in hand: ${plan.kept.map((c) => (parseCard(c) ? cardTitle(parseCard(c)!) : c)).join(', ')} — no cell helps the goal.`}
        </p>
      )}
      <div className="plan-actions">
        {plan.steps.length > 0 && (
          <button className="btn primary" onClick={onPlace}>
            {stall ? 'Place it' : `Place all ${plan.steps.length}`} <kbd>Enter</kbd>
          </button>
        )}
        <button className="btn" onClick={onCancel}>
          {plan.steps.length > 0 ? 'Cancel' : 'Close'} <kbd>Esc</kbd>
        </button>
      </div>
    </section>
  )
}
