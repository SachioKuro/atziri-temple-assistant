import type { Dispatch } from 'react'
import type { Point, TempleState } from '../domain/types'
import type { Action } from '../state/store'
import type { DerivedTemple } from '../engine/derive'
import type { CandidateEval, Recommendation, Tag } from '../optimizer/types'
import { getRoom, type RoomDef } from '../domain/catalog'
import { MAX_CARDS, cardForCell, cardInGameName, parseCard } from '../domain/cards'
import { cellLabel } from '../domain/coords'
import { getCell } from '../domain/state'
import { CONVERSIONS } from '../data/interactions'
import { CellDetails, upgradeSummary } from './CellDetails'
import { roman } from './visuals'

interface Props {
  temple: TempleState
  derived: DerivedTemple
  recommendation: Recommendation | null
  shown: CandidateEval | null
  isPreview: boolean
  /** What is being placed: a card from the hand or the room of an Uromoti's Medallion. */
  code: string | undefined
  /** Set when that is a medallion (placing it uses it up, MED-1). */
  medallion?: boolean
  medallionFinish?: boolean
  onPlace: (x: number, y: number) => void
  selectedCell: Point | null
  dispatch: Dispatch<Action>
}

export function Tags({ tags }: { tags: readonly Tag[] }) {
  if (tags.length === 0) return null
  return (
    <div className="tags">
      {tags.map((t) => (
        <span key={t.text} className={`tag ${t.tone}`} title={t.title}>
          {t.text}
        </span>
      ))}
    </div>
  )
}

export function RecommendationPanel({ temple, derived, recommendation: rec, shown, isPreview, code, medallion, medallionFinish, onPlace, selectedCell, dispatch }: Props) {
  const card = code ? parseCard(code) : null
  const alternatives = rec ? [...(isPreview && rec.best ? [rec.best] : []), ...rec.alternatives, ...rec.unverified].filter((c) => !(shown && c.x === shown.x && c.y === shown.y)) : []

  return (
    <section className="panel recommendation">
      <header className="panel-head">
        <h2>Recommendation</h2>
        {rec && (
          <span className={`confidence ${rec.confidence}`} title={rec.confidenceNotes.join('\n')}>
            {rec.confidence} confidence
          </span>
        )}
      </header>

      {!card && (
        <div className="empty-state">
          <div className="empty-title">{medallionFinish ? 'Check the Uromoti route above before running the temple.' : temple.cards.length > 0 ? 'Pick a card — ★ goes first' : 'Add the cards the console offered'}</div>
        </div>
      )}

      {card && medallion && (
        <div className="muted small" title="The medallion adds the room shown on it; the app assumes it is placed by the same rules as a Room Card of that room.">
          Uromoti's Medallion · {cardInGameName(card)} — placed like a Room Card (MED-1, unverified)
        </div>
      )}

      {card && rec && !shown && card.type === 'restricted' && (
        <div className="rec weak">
          {temple.grid.some((c) => c.kind === 'empty' && c.restrictedSlot) ? (
            <div className="rec-summary">None of the marked tiles can take it</div>
          ) : (
            <>
              <div className="rec-summary">Mark the tiles the console offers</div>
              <div className="muted small">Restricted rooms go only there (PLACE-7).</div>
              <div className="rec-actions">
                <button
                  className="btn primary small"
                  onClick={() => {
                    dispatch({ type: 'ui/mode', mode: 'edit' })
                    dispatch({ type: 'ui/brush', brush: { kind: 'slot' } })
                  }}
                >
                  ▢ Mark offered tiles
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {card && rec && !shown && card.type !== 'restricted' && (
        <div className="rec weak">
          <div className="rec-summary">No verified cell for this {medallion ? 'room' : 'card'}</div>
          <div className="muted small">{medallion ? 'Keep the medallion for later.' : 'You can keep it unplaced — unused cards are discarded.'}</div>
        </div>
      )}

      {card && rec && shown && (
        <div className={`rec ${shown.beneficial ? '' : 'weak'}`}>
          <div className="rec-top">
            <div className={`rec-cell ${shown.world}`}>{cellLabel(shown.x, shown.y)}</div>
            <div className="rec-verdict">
              <div className="rec-summary">
                {isPreview ? 'Preview · ' : shown.beneficial ? '' : 'Optional · '}
                {shown.summary}
              </div>
              <Tags tags={shown.tags} />
            </div>
          </div>

          <div className="rec-actions">
            <button className="btn primary wide" onClick={() => onPlace(shown.x, shown.y)} title="Enter">
              Place at {cellLabel(shown.x, shown.y)} <kbd>Enter</kbd>
            </button>
            {isPreview && (
              <button className="btn ghost" onClick={() => dispatch({ type: 'ui/preview', cell: null })}>
                Best
              </button>
            )}
          </div>

          {alternatives.length > 0 && (
            <div className="alt-row">
              <span className="muted small">Other:</span>
              {alternatives.map((c) => (
                <button key={`${c.x},${c.y}`} className={`alt-chip ${c.world}`} title={`${c.summary}${c.world === 'lenient' ? ' · unverified' : ''}`} onClick={() => dispatch({ type: 'ui/preview', cell: { x: c.x, y: c.y } })}>
                  {cellLabel(c.x, c.y)}
                </button>
              ))}
            </div>
          )}

          <details className="more">
            <summary>Why</summary>
            <ul className="plain">
              {shown.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
              {shown.effects.map((r) => (
                <li key={r} className="effect">
                  {r}
                </li>
              ))}
              {shown.risks.map((r) => (
                <li key={r} className="risk">
                  {r}
                </li>
              ))}
            </ul>
            <table className="score-table">
              <tbody>
                {shown.breakdown.map((b) => (
                  <tr key={b.label}>
                    <td>{b.label}</td>
                    <td className={b.value.length > 16 ? 'long' : 'num'}>{b.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rec.advice.length > 0 && (
              <ul className="plain muted">
                {rec.advice.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            )}
            <p className="small muted">
              Rules: {[...shown.ruleRefs, ...(medallion ? ['MED-1'] : [])].join(', ')}. {rec.label}
            </p>
          </details>
        </div>
      )}

      {card && card.type !== 'path' && (
        <details className="more">
          <summary>Room info</summary>
          <RoomFacts roomId={card.roomId} />
        </details>
      )}

      {selectedCell && !card && (
        <>
          <CellDetails temple={temple} derived={derived} at={selectedCell} />
          <TileActions temple={temple} at={selectedCell} dispatch={dispatch} />
        </>
      )}
    </section>
  )
}

/** Taking a placed tile off the grid: back into the hand (when it is a Room Card) or just removed. */
function TileActions({ temple, at, dispatch }: { temple: TempleState; at: Point; dispatch: Dispatch<Action> }) {
  const cell = getCell(temple, at.x, at.y)
  if (cell.kind === 'empty') return null
  const code = cardForCell(cell)
  const full = temple.cards.length >= MAX_CARDS
  const toHand = code !== null && !full
  return (
    <div className="tile-actions">
      {code && (
        <button
          className="btn primary small"
          disabled={full}
          onClick={() => dispatch({ type: 'cell/remove', x: at.x, y: at.y, toHand: true })}
          title={full ? 'Your hand already holds 6 cards' : 'Take the tile off the grid and put the card back in your hand'}
        >
          ↩ Back to hand {toHand && <kbd>Del</kbd>}
        </button>
      )}
      <button className="btn small" onClick={() => dispatch({ type: 'cell/remove', x: at.x, y: at.y, toHand: false })} title="Take the tile off the grid without returning a card">
        Remove {!toHand && <kbd>Del</kbd>}
      </button>
    </div>
  )
}

function RoomFacts({ roomId }: { roomId: string }) {
  const room: RoomDef | undefined = getRoom(roomId)
  if (!room) return null
  const conversions = CONVERSIONS.filter((c) => c.by === room.id || c.from === room.id)
  return (
    <>
      <table className="tier-table">
        <tbody>
          {room.tiers.map((t) => (
            <tr key={t.tier}>
              <td className="tier-num">{roman(t.tier)}</td>
              <td>
                <div className="small strong">{t.name ?? room.name}</div>
                {t.effects.map((e) => (
                  <div key={e} className="small muted">
                    {e}
                  </div>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {room.roomClass !== 'restricted' && (
        <dl className="facts">
          <dt>Upgraded by</dt>
          <dd>{upgradeSummary(room.id)}</dd>
          {room.upgrades.length > 0 && (
            <>
              <dt>Upgrades</dt>
              <dd>{room.upgrades.map((id) => getRoom(id)?.name ?? id).join(', ')}</dd>
            </>
          )}
          {conversions.length > 0 && (
            <>
              <dt>Converts</dt>
              <dd>{conversions.map((c) => `${getRoom(c.from)?.name} + ${getRoom(c.by)?.name} → ${getRoom(c.to)?.name}`).join('; ')}</dd>
            </>
          )}
        </dl>
      )}
    </>
  )
}
