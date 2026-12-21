import { useEffect, useMemo, useRef, useState, type Dispatch } from 'react'
import type { TempleState } from '../domain/types'
import type { Action, ViewMode } from '../state/store'
import { deriveTemple } from '../engine/derive'
import { type GeometryAdjust, NO_ADJUST, type Recognition, cellCorners, recognizeConsole, scoreCell } from '../recognition/console'
import { CARD_DIAMOND, type CardColumn, type CardGuess, cardCodes } from '../recognition/cards'
import { type Diamond, frameParts } from '../recognition/frames'
import { type Scan, scanScreenshot } from '../recognition/scan'
import { MEDALLION_DIAMOND, medallionRecord, slotCentre } from '../recognition/medallionPanel'
import { medallionLabel, medallionName, medallionTotal, parseMedallion } from '../domain/medallions'
import { MedallionGlyph, PathIcon, RoomIcon } from './Glyphs'
import { getRoom } from '../domain/catalog'
import { type Screenshot, imageFromTransfer, loadTemplates, screenshotFromBlob } from '../recognition/browser'
import { CHECK_BELOW, draftTemple } from '../recognition/draft'
import { forgetLearned, learnedCount, rememberImport } from '../recognition/learned'
import { architectMove, cellContentName, racSpent, templeChanges } from '../domain/diff'
import { nextCycle } from '../domain/state'
import { TempleGrid } from './TempleGrid'

/** Changes listed by name before the rest is summed up as "+N more". */
const CHANGES_SHOWN = 10

interface Props {
  blob: Blob | null
  /** Opened from the Room Cards / Medallions panel: by default only that part is replaced. */
  mode: 'temple' | 'cards' | 'medallions'
  temple: TempleState
  view: ViewMode
  onClose: () => void
  dispatch: Dispatch<Action>
}

const key = (x: number, y: number) => `${x},${y}`

export function ScreenshotImport({ blob: initialBlob, mode, temple, view, onClose, dispatch }: Props) {
  const [useGrid, setUseGrid] = useState(mode === 'temple')
  const [blob, setBlob] = useState<Blob | null>(initialBlob)
  const [shot, setShot] = useState<Screenshot | null>(null)
  const [adjust, setAdjust] = useState<GeometryAdjust>(NO_ADJUST)
  const [result, setResult] = useState<Recognition | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [learned, setLearned] = useState(() => learnedCount())
  const [hand, setHand] = useState<{ column: CardColumn; cards: CardGuess[] } | null>(null)
  const [useHand, setUseHand] = useState(mode !== 'medallions')
  const [medals, setMedals] = useState<Scan['medallions']>(null)
  const [useMedals, setUseMedals] = useState(mode !== 'cards')
  const [killed, setKilled] = useState(false)
  const [newCycle, setNewCycle] = useState(true)
  const fileRef = useRef<HTMLInputElement>(null)
  // A temple is already entered: the screenshot updates it (e.g. after a run) and keeps progress and settings.
  const updating = useMemo(() => temple.grid.some((c) => c.kind !== 'empty'), [temple])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    const onPaste = (e: ClipboardEvent) => {
      const f = imageFromTransfer(e.clipboardData)
      if (f) {
        e.preventDefault()
        setBlob(f)
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('paste', onPaste)
    }
  }, [onClose])

  useEffect(() => {
    if (!blob) return
    let alive = true
    setBusy(true)
    setError(null)
    screenshotFromBlob(blob)
      .then((s) => {
        if (!alive) return URL.revokeObjectURL(s.url)
        setShot((prev) => {
          if (prev) URL.revokeObjectURL(prev.url)
          return s
        })
        setAdjust(NO_ADJUST)
      })
      .catch(() => alive && (setError('This file could not be read as an image.'), setBusy(false)))
    return () => {
      alive = false
    }
  }, [blob])

  useEffect(
    () => () => {
      if (shot) URL.revokeObjectURL(shot.url)
    },
    [shot],
  )

  // Recognition takes a few hundred ms: debounce slider moves and let "Reading…" paint first.
  // Board and Room Cards are located once per screenshot; sliders only re-read the grid.
  const scanRef = useRef<{ shot: Screenshot; scan: Scan } | null>(null)
  useEffect(() => {
    if (!shot) return
    let alive = true
    setBusy(true)
    const timer = window.setTimeout(() => {
      void loadTemplates().then((templates) => {
        if (!alive) return
        const t0 = performance.now()
        if (scanRef.current?.shot !== shot) scanRef.current = { shot, scan: scanScreenshot(shot.data, templates, mode) }
        const { fit, hand: read, medallions: readMedals, grid } = scanRef.current.scan
        const t1 = performance.now()
        const r = grid ? recognizeConsole(shot.data, templates, adjust, fit) : null
        setHand(read)
        setMedals(readMedals)
        if (import.meta.env.DEV) {
          const w = window as unknown as Record<string, unknown>
          w.__timing = { scan: Math.round(t1 - t0), grid: Math.round(performance.now() - t1) }
          w.__frame = (x: number, y: number, s: number, shape: Diamond = CARD_DIAMOND) => frameParts(shot.data, x, y, s, shape)
          w.__shot = shot.data
          w.__cards = read
          w.__medallions = readMedals
          w.__recognition = r
          w.__scoreCell = (x: number, y: number) => scoreCell(shot.data, templates, x, y, adjust, fit)
        }
        setResult(r)
        setBusy(false)
      })
    }, 150)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [shot, adjust])

  const handCodes = hand ? cardCodes(hand.cards) : []
  const takeCards = useHand && handCodes.length > 0
  const medalRecord = useMemo(() => (medals ? medallionRecord(medals.slots) : {}), [medals])
  const medalCount = medallionTotal(medalRecord)
  const medalUnknown = medals ? medals.slots.filter((m) => m.kind === 'unknown').length : 0
  const takeMedals = useMedals && medalCount > 0
  const draft = useMemo(
    () => (result ? draftTemple(result, temple, takeCards ? handCodes : null, takeMedals ? medalRecord : null) : null),
    [result, temple, takeCards, handCodes.join('|'), takeMedals, medalRecord],
  )
  const preview = draft?.result.ok ? draft.result.state : null
  const derived = useMemo(() => (preview ? deriveTemple(preview) : null), [preview])
  const changes = useMemo(() => (updating && preview ? templeChanges(temple, preview) : null), [updating, temple, preview])
  const changeKeys = useMemo(
    () => ({
      gone: new Set(changes?.gone.map((c) => key(c.x, c.y))),
      added: new Set(changes?.added.map((c) => key(c.x, c.y))),
      changed: new Set(changes?.changed.map((c) => key(c.x, c.y))),
    }),
    [changes],
  )
  // The Architect's Chamber moves after he is killed (GRID-7): ask instead of assuming.
  const moved = useMemo(() => (updating && preview && !temple.progression.royalAccessUnlocked ? architectMove(temple, preview) : null), [updating, temple, preview])
  // Once linked the Royal Access Chamber burns when you leave (PROG-4): gone means the next cycle.
  const spent = useMemo(() => updating && !!preview && racSpent(temple, preview), [updating, temple, preview])
  const checkKeys = useMemo(() => new Set(result ? result.cells.filter((c) => c.confidence < CHECK_BELOW).map((c) => key(c.x, c.y)) : []), [result])
  const counts = result
    ? { rooms: result.cells.filter((c) => c.kind === 'room').length, paths: result.cells.filter((c) => c.kind === 'path').length }
    : null
  const ratio = shot ? shot.data.width / shot.data.height : 16 / 9

  // The grid is read only when the board was found or the capture is full-screen 16:9 (default layout).
  const gridAvailable = !!result
  const applyGrid = useGrid && gridAvailable && !!draft?.result.ok
  const title =
    mode === 'cards' ? 'Read Room Cards from screenshot' : mode === 'medallions' ? 'Read Medallions from screenshot' : updating ? 'Update temple from screenshot' : 'Read temple from screenshot'
  const pieces = [takeCards ? 'cards' : '', takeMedals ? 'medallions' : ''].filter(Boolean)
  const applyLabel = applyGrid
    ? [updating ? 'Update temple' : 'Use temple', ...pieces].join(' + ').replace(/^Use temple$/, 'Use this temple')
    : pieces.length > 0
      ? `Use ${pieces.join(' + ')}`
      : 'Use'
  const changeCount = changes ? changes.gone.length + changes.added.length + changes.changed.length : 0
  const changeList = changes
    ? [
        ...changes.gone.map((c) => ({ c, cls: 'gone', text: `−${c.at} ${cellContentName(c.before)}`, title: 'Built before, empty now' })),
        ...changes.added.map((c) => ({ c, cls: 'added', text: `+${c.at} ${cellContentName(c.after)}`, title: 'New tile' })),
        ...changes.changed.map((c) => ({ c, cls: 'changed', text: `${c.at} ${cellContentName(c.before)} → ${cellContentName(c.after)}`, title: 'Another tile now' })),
      ]
    : []

  const apply = () => {
    if (applyGrid && draft?.result.ok && result) {
      rememberImport(result)
      const extra = [takeCards ? `${handCodes.length} cards` : '', takeMedals ? `${medalCount} medallions` : ''].filter(Boolean).map((p) => ` + ${p}`).join('')
      const cycle = spent && newCycle ? ' · next cycle: the Architect' : ''
      const what = updating && changes ? `Temple updated (${changes.gone.length} gone, ${changes.added.length} new)${extra}${cycle}` : `Read from screenshot${extra}`
      const note = draft.check.length ? `${what} · check ${draft.check.slice(0, 6).join(', ')}${draft.check.length > 6 ? '…' : ''}` : what
      let state = draft.result.state
      if (spent && newCycle) state = nextCycle(state)
      if (moved && killed) state = { ...state, progression: { ...state.progression, royalAccessUnlocked: true } }
      dispatch({ type: 'temple/load', temple: state, note })
    } else if (takeCards || takeMedals) {
      dispatch({ type: 'pieces/set', cards: takeCards ? handCodes : undefined, medallions: takeMedals ? medalRecord : undefined, note: 'From screenshot' })
    } else return
    onClose()
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal shot-import"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          const f = imageFromTransfer(e.dataTransfer)
          if (f) {
            e.preventDefault()
            setBlob(f)
          }
        }}
      >
        <header className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>

        {!shot ? (
          <button className="drop-zone" onClick={() => fileRef.current?.click()}>
            <strong>
              {mode === 'cards'
                ? 'Paste a screenshot with the Room Cards (Ctrl+V)'
                : mode === 'medallions'
                  ? 'Paste a screenshot with the Medallions (Ctrl+V)'
                  : 'Paste a Temple Console screenshot (Ctrl+V)'}
            </strong>
            <span className="muted small">or drop it here · or click to choose a file</span>
            <span className="muted small">
              {mode === 'cards'
                ? 'Full screen, or just the card column on the left of the console.'
                : mode === 'medallions'
                  ? 'Full screen, or just the Medallions panel on the right of the console.'
                  : 'Full screen (board, cards and medallions are read at once) or just the board; mouse away from the grid.'}
            </span>
          </button>
        ) : (
          <div className={`shot-body ${useGrid && gridAvailable ? '' : 'single'}`}>
            <div className="shot-frame" style={{ aspectRatio: String(ratio), width: `min(100%, calc(60vh * ${ratio.toFixed(4)}))` }}>
              <img src={shot.url} alt="Screenshot" />
              {!busy && (
                <svg viewBox={`0 0 ${shot.data.width} ${shot.data.height}`} preserveAspectRatio="none" aria-hidden>
                  {useGrid &&
                    result &&
                    result.cells.map((c) => {
                      const check = checkKeys.has(key(c.x, c.y))
                      if (c.kind === 'empty' && !check) return null
                      const pts = cellCorners(result.geometry, c.x, c.y)
                        .map(([x, y]) => `${x},${y}`)
                        .join(' ')
                      return <polygon key={key(c.x, c.y)} points={pts} className={`ov ${check ? 'check' : c.kind}`} />
                    })}
                  {hand?.cards.map((c, i) => {
                    if (c.kind === 'none') return null
                    const { x, y0, step, s } = hand.column
                    const cy = y0 + i * step
                    const pts = `${x + 58 * s},${cy} ${x},${cy + 51 * s} ${x - 58 * s},${cy} ${x},${cy - 51 * s}`
                    const low = c.kind === 'unknown' || c.confidence < CHECK_BELOW
                    return <polygon key={`card-${i}`} points={pts} className={`ov ${low ? 'check' : c.kind}`} />
                  })}
                  {medals?.slots.map((m, i) => {
                    if (m.kind === 'none') return null
                    const [x, y] = slotCentre(medals.grid, i)
                    const { halfW, halfH } = MEDALLION_DIAMOND
                    const s = medals.grid.s
                    const pts = `${x + halfW * s},${y} ${x},${y + halfH * s} ${x - halfW * s},${y} ${x},${y - halfH * s}`
                    const low = m.kind === 'unknown' || m.confidence < CHECK_BELOW
                    return <polygon key={`medallion-${i}`} points={pts} className={`ov ${low ? 'check' : 'room'}`} />
                  })}
                </svg>
              )}
            </div>
            <div className="shot-preview" hidden={!(useGrid && gridAvailable)}>
              {preview && derived ? (
                <TempleGrid
                  temple={preview}
                  derived={derived}
                  view={view}
                  selectedCell={null}
                  armed={false}
                  highlights={{ unverified: checkKeys, ...changeKeys }}
                  onCellClick={() => {}}
                />
              ) : (
                <p className="muted small">{busy ? 'Reading…' : (draft && !draft.result.ok && draft.result.errors[0]) || ''}</p>
              )}
            </div>
          </div>
        )}

        {shot && (
          <div className="shot-summary">
            {busy ? (
              <span className="muted">Reading…</span>
            ) : !counts ? (
              <span className="muted small">
                No temple board on this screenshot
                {hand || medals ? ` — only the ${[hand ? 'cards' : '', medals ? 'medallions' : ''].filter(Boolean).join(' and ')} are read.` : '.'}
              </span>
            ) : (
              <span>
                <label className="check small inline-check">
                  <input type="checkbox" checked={useGrid} onChange={(e) => setUseGrid(e.target.checked)} />
                  Temple grid:
                </label>{' '}
                <b>{counts.rooms}</b> rooms · <b>{counts.paths}</b> paths
                {useGrid && draft && draft.check.length > 0 && (
                  <>
                    {' · '}
                    <span className="warn-text" title={draft.check.join(', ')}>
                      check {draft.check.length} (orange): {draft.check.slice(0, 8).join(', ')}
                      {draft.check.length > 8 ? '…' : ''}
                    </span>
                  </>
                )}
              </span>
            )}
            {result && !result.fit && useGrid && !busy && <span className="warn-text small">Board not found automatically — align the grid below.</span>}
          </div>
        )}
        {shot && !busy && applyGrid && changes && (
          <div className="shot-changes" aria-label="Changes against your current temple">
            {changeCount === 0 ? (
              <span className="muted small">Same tiles as your current temple.</span>
            ) : (
              <>
                <span className="small strong">Since your last version:</span>
                {changeList.slice(0, CHANGES_SHOWN).map(({ c, cls, text, title: t }) => (
                  <span key={c.at} className={`change ${cls}`} title={t}>
                    {text}
                  </span>
                ))}
                {changeList.length > CHANGES_SHOWN && <span className="muted small">+{changeList.length - CHANGES_SHOWN} more</span>}
              </>
            )}
            <span className="muted small keep">Progress and settings stay.</span>
          </div>
        )}
        {shot && !busy && applyGrid && moved && (
          <label className="check architect-moved">
            <input type="checkbox" checked={killed} onChange={(e) => setKilled(e.target.checked)} />
            <span>
              <b>
                The Architect's Chamber moved: {moved.from} → {moved.to}.
              </b>{' '}
              It moves after he is killed (GRID-7). Killed him? Tick to mark it — the Royal Access Chamber comes next.
            </span>
          </label>
        )}
        {shot && !busy && applyGrid && spent && (
          <label className="check architect-moved">
            <input type="checkbox" checked={newCycle} onChange={(e) => setNewCycle(e.target.checked)} />
            <span>
              <b>The Royal Access Chamber is gone</b> — once linked it burns when you leave (PROG-4). Next cycle: kill the Architect again for a new
              one.
            </span>
          </label>
        )}
        {shot && !busy && (
          hand ? (
            <div className="shot-cards">
              <label className="check small">
                <input type="checkbox" checked={useHand} onChange={(e) => setUseHand(e.target.checked)} />
                Room Cards ({handCodes.length}):
              </label>
              <div className="shot-card-row">
                {hand.cards.map((c, i) => {
                  if (c.kind === 'none') return null
                  const low = c.kind === 'unknown' || c.confidence < CHECK_BELOW
                  const name = c.kind === 'room' ? (getRoom(c.roomId)?.cardName ?? c.roomId) : c.kind === 'path' ? `Path ${c.exits.join('')}` : 'Not read — add it by hand'
                  return (
                    <span key={i} className={`shot-card ${low ? 'check' : ''}`} title={name}>
                      {c.kind === 'room' ? <RoomIcon roomId={c.roomId} size={30} /> : c.kind === 'path' ? <PathIcon exits={c.exits} size={30} diamond={view === 'diamond'} /> : '?'}
                    </span>
                  )
                })}
              </div>
            </div>
          ) : (
            mode !== 'medallions' && (
              <p className={`small ${mode === 'cards' ? 'warn-text' : 'muted'}`}>
                {mode === 'cards' ? 'No Room Cards found — include the card column from the left of the console.' : 'Room Cards panel is not on the screenshot — your hand stays as it is.'}
              </p>
            )
          )
        )}
        {shot && !busy && (
          medals ? (
            <div className="shot-cards">
              <label className="check small">
                <input type="checkbox" checked={useMedals} disabled={medalCount === 0} onChange={(e) => setUseMedals(e.target.checked)} />
                Medallions ({medalCount}):
              </label>
              <div className="shot-card-row">
                {medals.slots.map((m, i) => {
                  if (m.kind === 'none') return null
                  const parsed = m.kind === 'medallion' ? parseMedallion(m.key) : null
                  const low = !parsed || (m.kind === 'medallion' && m.confidence < CHECK_BELOW)
                  const name = parsed ? `${medallionName(parsed)}${parsed.type === 'room' ? ` · ${medallionLabel(parsed)}` : ''}` : 'Not recognised — add it by hand (Medallions → + Add)'
                  return (
                    <span key={i} className={`shot-card ${low ? 'check' : ''}`} title={name}>
                      {parsed?.type === 'room' ? <RoomIcon roomId={parsed.roomId} size={30} /> : parsed ? <MedallionGlyph letter={medallionLabel(parsed).charAt(0)} size={30} /> : '?'}
                    </span>
                  )
                })}
              </div>
              {medalUnknown > 0 && <span className="muted small">{medalUnknown} not recognised — add by hand</span>}
            </div>
          ) : (
            mode === 'medallions' && <p className="small warn-text">No Medallions found — include the Medallions panel from the right of the console.</p>
          )
        )}
        {shot && useGrid && gridAvailable && (
          <p className="muted small">
            Wrong room? Fix it after import (Edit → brush) — the app learns how that room looks on your screen.
            {learned > 0 && (
              <>
                {' '}
                Learned: {learned}.{' '}
                <button
                  className="linklike"
                  onClick={() => {
                    forgetLearned()
                    setLearned(0)
                    setAdjust({ ...adjust })
                  }}
                >
                  Forget
                </button>
              </>
            )}
          </p>
        )}

        {shot && useGrid && gridAvailable && (
          <details className="more">
            <summary>Grid not on the tiles? Align it</summary>
            <div className="align-grid">
              {(
                [
                  ['dx', 'Left / right', -80, 80, 1],
                  ['dy', 'Up / down', -80, 80, 1],
                  ['scale', 'Size', 0.8, 1.2, 0.01],
                ] as const
              ).map(([k, label, min, max, step]) => (
                <label key={k} className="small">
                  {label}
                  <input type="range" min={min} max={max} step={step} value={adjust[k]} onChange={(e) => setAdjust({ ...adjust, [k]: Number(e.target.value) })} />
                </label>
              ))}
              <button className="btn small ghost" onClick={() => setAdjust(NO_ADJUST)}>
                Reset
              </button>
            </div>
          </details>
        )}

        {error && <p className="small bad-text">{error}</p>}

        <div className="transfer">
          <button className="btn" onClick={() => fileRef.current?.click()}>
            {shot ? 'Other screenshot' : 'Choose file'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) setBlob(f)
              e.target.value = ''
            }}
          />
          {shot && (
            <button className="btn primary new-temple" disabled={busy || !(applyGrid || takeCards || takeMedals)} onClick={apply} title="Apply what is ticked (Ctrl+Z undoes)">
              {applyLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
