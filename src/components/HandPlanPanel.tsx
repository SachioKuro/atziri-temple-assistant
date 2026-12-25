import type { Point } from '../domain/types'
import type { HandPlan } from '../optimizer/handPlan'
import { cardInGameName, parseCard } from '../domain/cards'
import { cellLabel } from '../domain/coords'
import { PathIcon, RoomIcon } from './Glyphs'

interface Props {
  plan: HandPlan
  diamond: boolean
  onPlace: () => void
  onCancel: () => void
  /** A step under the mouse: its cell is ringed on the grid. */
  onHover: (cell: Point | null) => void
}

function CardBadge({ code, diamond, size = 30 }: { code: string; diamond: boolean; size?: number }) {
  const card = parseCard(code)
  if (!card) return null
  return card.type === 'path' ? <PathIcon exits={card.exits} size={size} diamond={diamond} /> : <RoomIcon roomId={card.roomId} size={size} />
}

/** Name as on the in-game card; Paths with their exits. */
export function cardLabel(code: string): string {
  const card = parseCard(code)
  if (!card) return code
  return card.type === 'path' ? `Path ${card.exits.join('·')}` : cardInGameName(card)
}

/** Preview of the whole hand: what goes where (numbered like on the grid), what to skip and why, one button to place all. */
export function HandPlanPanel({ plan, diamond, onPlace, onCancel, onHover }: Props) {
  const { stall } = plan
  const usesMedallion = plan.steps.some(s => s.medallionKey)
  // Skipped cards grouped by reason, duplicates counted: "Guardhouse ×2".
  const groups = new Map<string, string[]>()
  for (const code of plan.kept) {
    const why = plan.skipped.find((s) => s.code === code)?.why ?? ''
    groups.set(why, [...(groups.get(why) ?? []), code])
  }
  const names = (codes: string[]) =>
    [...new Set(codes)].map((c) => {
      const n = codes.filter((x) => x === c).length
      return n > 1 ? `${cardLabel(c)} ×${n}` : cardLabel(c)
    })

  return (
    <section className="panel hand-plan">
      <header className="panel-head">
        <h2>{usesMedallion ? 'Plan with Uromoti' : 'Plan for the hand'}</h2>
        <span className={`chip ${stall ? 'warn' : 'on'}`} title={stall ? 'No card moves the goal forward this turn' : 'Where the temple ends up after the whole plan'}>
          {plan.result}
        </span>
      </header>

      {stall && (
        <ul className="plain stall-reasons">
          {stall.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
          {plan.steps.length === 0 && <li>Every card’s best cell carries a risk — one card is still needed to run the temple (CARD-7): take the lesser risk.</li>}
        </ul>
      )}

      {plan.steps.length > 0 && (
        <div className="plan-block">
          <div className="plan-block-head place">{stall ? 'Place 1 — least harm' : `Place ${plan.steps.length}`}</div>
          {stall && <span className="muted small">One card must be placed to run the temple (CARD-7).</span>}
          <ol className="plan-steps">
            {plan.steps.map((s, i) => (
              <li key={`${s.code}-${i}`} onMouseEnter={() => onHover({ x: s.x, y: s.y })} onMouseLeave={() => onHover(null)}>
                <span className="plan-n">{i + 1}</span>
                <span className="plan-cell">{cellLabel(s.x, s.y)}</span>
                <CardBadge code={s.code} diamond={diamond} />
                <span className="plan-text">
                  <span className="plan-name">{s.medallionKey && 'Uromoti · '}{cardLabel(s.code)}</span>
                  <span className="muted small">{s.summary}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {plan.kept.length > 0 && (
        <div className="plan-block skip">
          <div className="plan-block-head skip">Skip {plan.kept.length} — no useful cell</div>
          <ul className="skip-list">
            {[...groups].map(([why, codes]) => (
              <li key={why}>
                <span className="skip-icons">
                  {codes.map((c, i) => (
                    <CardBadge key={`${c}-${i}`} code={c} diamond={diamond} size={26} />
                  ))}
                </span>
                <span className="plan-text">
                  <span className="plan-name">{names(codes).join(', ')}</span>
                  <span className="muted small">{why}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="muted small">Leave them in the hand — unused cards burn when you run the temple (CARD-1).</p>
        </div>
      )}

      {usesMedallion && <p className="small warn-text">Check the link in game first. This plan uses one saved Uromoti.</p>}
      <div className="plan-actions">
        {plan.steps.length > 0 && (
          <button className="btn primary" onClick={onPlace}>
            {usesMedallion ? 'Place all · use 1 Uromoti' : stall ? 'Place it' : `Place all ${plan.steps.length}`} <kbd>Enter</kbd>
          </button>
        )}
        <button className="btn" onClick={onCancel}>
          {plan.steps.length > 0 ? 'Cancel' : 'Close'} <kbd>Esc</kbd>
        </button>
      </div>
    </section>
  )
}
