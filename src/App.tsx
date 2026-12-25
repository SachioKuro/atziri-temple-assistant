import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { createInitialState, reducer } from './state/store'
import { loadCurrentTemple, saveCurrentTemple } from './persistence/storage'
import { CHECKED_VERSIONS, DATA_PATCH, GAME_VERSION, versionChecked } from './domain/catalog'
import { parseCard } from './domain/cards'
import { GRID_SIZE } from './domain/coords'
import { deriveTemple } from './engine/derive'
import { legalCells, placementContext } from './placement/legality'
import { medallionFinishes, recommendCard, recommendHand, recommendMedallions } from './optimizer/recommend'
import { medallionCard } from './domain/medallions'
import { MedallionsPanel } from './components/MedallionsPanel'
import { MedallionPicker } from './components/MedallionPicker'
import { bossContext, routePreview } from './optimizer/bossRush'
import { WarningsPanel } from './components/WarningsPanel'
import { Header } from './components/Header'
import { TempleGrid } from './components/TempleGrid'
import { Legend } from './components/Legend'
import { RoomCards } from './components/RoomCards'
import { CardPicker } from './components/CardPicker'
import { CellEditor } from './components/CellEditor'
import { BrushPalette, brushHint } from './components/BrushPalette'
import { ScreenshotImport } from './components/ScreenshotImport'
import { HandPlanPanel } from './components/HandPlanPanel'
import { SmithyProgress } from './components/SmithyProgress'
import { BossProgress } from './components/BossProgress'
import { ArchitectCall } from './components/ArchitectCall'
import { type HandPlan, planHand, planRoles } from './optimizer/handPlan'
import { bossProgress } from './optimizer/progress'
import type { Point, TempleState } from './domain/types'
import { imageFromTransfer } from './recognition/browser'
import { learnFromTemple } from './recognition/learned'
import { getCell } from './domain/state'
import { RecommendationPanel } from './components/RecommendationPanel'
import { TemplePanel } from './components/TemplePanel'
import { TemplesDialog } from './components/TemplesDialog'
import { decodeShare, shareCodeFromHash } from './persistence/share'

const REPO_URL = 'https://github.com/SachioKuro/atziri-temple-assistant'

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
}

export default function App() {
  const [state, dispatch] = useReducer(reducer, undefined, () => {
    const restored = loadCurrentTemple()
    return createInitialState(restored.temple, restored.problem ? { kind: 'warn', text: restored.problem } : null)
  })
  const [showLegend, setShowLegend] = useState(false)
  const [templesOpen, setTemplesOpen] = useState(false)
  /** Screenshot import dialog: null = closed; blob = image pasted before opening. */
  const [shotImport, setShotImport] = useState<{ blob: Blob | null; mode: 'temple' | 'cards' | 'medallions' } | null>(null)
  const { temple, ui, history } = state
  // Whole-hand plan; only valid for the exact temple it was computed on.
  const [handPlan, setHandPlan] = useState<{ temple: TempleState; plan: HandPlan } | null>(null)
  const [planBusy, setPlanBusy] = useState(false)
  const activePlan = handPlan && handPlan.temple === temple && ui.mode === 'plan' &&
    ui.selectedMedallion === null && ui.selectedCard === null ? handPlan.plan : null
  const [planHover, setPlanHover] = useState<Point | null>(null)
  const roles = useMemo(() => (activePlan ? planRoles(temple.cards, activePlan.steps) : undefined), [activePlan, temple.cards])
  const openShot = useCallback(() => setShotImport({ blob: null, mode: 'temple' }), [])
  const planAll = useCallback(() => {
    setPlanBusy(true)
    dispatch({ type: 'ui/selectCard', index: null })
    // Let "Planning…" paint: the search simulates every card order (about a second for six cards).
    window.setTimeout(() => {
      const plan = planHand(temple, ui.selectedMedallion)
      setPlanBusy(false)
      if (plan) setHandPlan({ temple, plan })
      else dispatch({ type: 'ui/message', message: { kind: 'warn', text: 'No cards in hand to plan.' } })
    }, 30)
  }, [temple, ui.selectedMedallion])
  const readCardsFromScreenshot = useCallback(() => setShotImport({ blob: null, mode: 'cards' }), [])
  const readMedallionsFromScreenshot = useCallback(() => setShotImport({ blob: null, mode: 'medallions' }), [])
  const placePlan = useCallback(() => {
    if (!activePlan) return
    if (activePlan.steps.length > 0) dispatch({ type: 'card/placeMany', steps: activePlan.steps })
    setHandPlan(null)
    setPlanHover(null)
  }, [activePlan])
  const cancelPlan = useCallback(() => {
    setHandPlan(null)
    setPlanHover(null)
  }, [])
  useEffect(() => {
    if (handPlan && !activePlan) cancelPlan()
  }, [handPlan, activePlan, cancelPlan])

  // Pasting an image anywhere opens the screenshot import with it (the dialog handles pastes itself once open).
  useEffect(() => {
    if (shotImport) return
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target)) return
      const file = imageFromTransfer(e.clipboardData)
      if (file) {
        e.preventDefault()
        setShotImport({ blob: file, mode: 'temple' })
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [shotImport])

  // Share links (#t=…) open the shared temple; the previous one stays one Ctrl+Z away.
  useEffect(() => {
    const code = shareCodeFromHash(window.location.hash)
    if (!code) return
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    const result = decodeShare(code)
    if (result.ok) dispatch({ type: 'temple/load', temple: result.state, note: 'Shared temple loaded' })
    else dispatch({ type: 'ui/message', message: { kind: 'error', text: `Share link: ${result.errors[0]}` } })
  }, [])
  const diamond = ui.view === 'diamond'
  const planning = ui.mode === 'plan'

  useEffect(() => {
    const t = window.setTimeout(() => saveCurrentTemple(temple), 250)
    return () => window.clearTimeout(t)
  }, [temple])

  // Corrections of a screenshot import teach the recognizer how those rooms look on this screen.
  useEffect(() => {
    if (learnFromTemple(temple) > 0) dispatch({ type: 'ui/message', message: { kind: 'info', text: 'Got it — screenshot reading will recognise this room next time' } })
  }, [temple])

  useEffect(() => {
    if (!ui.message) return
    const t = window.setTimeout(() => dispatch({ type: 'ui/message', message: null }), ui.message.kind === 'info' ? 3000 : 6000)
    return () => window.clearTimeout(t)
  }, [ui.message])

  const derived = useMemo(() => deriveTemple(temple), [temple])
  // What is being placed: a card from the hand, or the room of an Uromoti's Medallion (MED-1).
  const selectedCode = ui.selectedCard !== null ? temple.cards[ui.selectedCard] : ui.selectedMedallion ? (medallionCard(ui.selectedMedallion) ?? undefined) : undefined
  const placeSelected = useCallback(
    (x: number, y: number, confirm: boolean) => {
      if (ui.selectedCard !== null) dispatch({ type: 'card/place', index: ui.selectedCard, x, y, confirm })
      else if (ui.selectedMedallion) dispatch({ type: 'medallion/place', key: ui.selectedMedallion, x, y })
    },
    [ui.selectedCard, ui.selectedMedallion],
  )
  const legal = useMemo(() => {
    const card = selectedCode ? parseCard(selectedCode) : null
    if (!card || !planning) return null
    const cells = legalCells(placementContext(temple), card)
    const key = (p: { x: number; y: number }) => `${p.x},${p.y}`
    return { ...cells, strictKeys: new Set(cells.strict.map(key)), lenientKeys: new Set(cells.lenientOnly.map(key)) }
  }, [temple, selectedCode, planning])

  const boss = useMemo(() => (temple.objective === 'boss_rush' ? bossContext(temple, derived) : null), [temple, derived])
  const route = boss ? routePreview(boss) : undefined
  const progress = useMemo(() => (boss && planning ? bossProgress(temple, boss, derived) : null), [boss, planning, temple, derived])
  const routeKeys = useMemo(() => new Set((route?.emptyCells ?? []).map((i) => `${i % GRID_SIZE},${Math.floor(i / GRID_SIZE)}`)), [route])
  const fromMedallion = ui.selectedCard === null && ui.selectedMedallion !== null
  const rec = useMemo(
    () => (planning && selectedCode ? recommendCard(temple, selectedCode, fromMedallion ? 'medallion' : 'hand') : null),
    [planning, temple, selectedCode, fromMedallion],
  )
  const hand = useMemo(() => (planning ? recommendHand(temple) : []), [planning, temple])
  const medallionHints = useMemo(() => (planning ? recommendMedallions(temple) : undefined), [planning, temple])
  const finishes = medallionFinishes(medallionHints, hand)
  const planWithMedallion = finishes.length > 0 || (!!boss && temple.cards.length === 1 && !!medallionHints?.size && !hand[0]?.finishesRoute)
  const medallionPlan = activePlan?.steps.some(s => s.medallionKey)

  const candidates = rec ? [rec.best, ...rec.alternatives, ...rec.unverified].filter((c) => c !== null) : []
  const previewed = ui.preview ? (candidates.find((c) => c.x === ui.preview!.x && c.y === ui.preview!.y) ?? null) : null
  const shown = previewed ?? rec?.best ?? null
  const isPreview = !!previewed && previewed !== rec?.best

  // Step-by-step flow: after a confirmed placement, select the card worth placing next.
  useEffect(() => {
    if (!ui.autoAdvance) return
    dispatch({ type: 'ui/autoAdvanceDone' })
    if (temple.cards.length === 0) return
    dispatch({ type: 'ui/selectCard', index: hand.find((h) => h.star)?.index ?? 0 })
  }, [ui.autoAdvance, hand, temple.cards.length])

  // Keyboard: Ctrl+Z / Ctrl+Y = undo / redo, Enter = place shown cell, Delete = take the selected tile off,
  // Esc = drop brush / preview / card, 1–6 = pick a card.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (ui.picker || templesOpen || shotImport || isTyping(e.target) || e.altKey) return
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase()
        if (k === 'z' && !e.shiftKey) {
          e.preventDefault()
          dispatch({ type: 'history/undo' })
        } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
          e.preventDefault()
          dispatch({ type: 'history/redo' })
        }
        return
      }
      const sel = ui.selectedCell
      if (activePlan && (e.key === 'Enter' || e.key === 'Escape')) {
        e.preventDefault()
        if (e.key === 'Enter') placePlan()
        else cancelPlan()
        return
      }
      if (e.key === 'Enter' && shown && selectedCode !== undefined && planning) {
        e.preventDefault()
        placeSelected(shown.x, shown.y, true)
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel && selectedCode === undefined && getCell(temple, sel.x, sel.y).kind !== 'empty') {
        e.preventDefault()
        dispatch(planning ? { type: 'cell/remove', x: sel.x, y: sel.y, toHand: true } : { type: 'cell/clear', x: sel.x, y: sel.y })
      } else if (e.key === 'Escape') {
        if (!planning && ui.brush) dispatch({ type: 'ui/brush', brush: null })
        else dispatch(ui.preview ? { type: 'ui/preview', cell: null } : { type: 'ui/selectCard', index: null })
      } else if (/^[1-6]$/.test(e.key) && Number(e.key) <= temple.cards.length) {
        dispatch({ type: 'ui/selectCard', index: Number(e.key) - 1 })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [shown, selectedCode, placeSelected, ui.selectedCell, ui.preview, ui.picker, ui.brush, templesOpen, shotImport, planning, temple, activePlan, placePlan, cancelPlan])

  const armed = planning && selectedCode !== undefined
  const painting = !planning && ui.brush !== null
  const onCellClick = useCallback(
    (x: number, y: number) => {
      if (!planning) {
        dispatch(ui.brush ? { type: 'cell/paint', x, y, brush: ui.brush } : { type: 'ui/selectCell', cell: { x, y } })
        return
      }
      // A card goes onto empty cells only (PLACE-1); clicking a built tile shows it, with the option to take it off.
      if (armed && getCell(temple, x, y).kind === 'empty') {
        placeSelected(x, y, false)
        return
      }
      if (armed) dispatch({ type: 'ui/selectCard', index: null })
      dispatch({ type: 'ui/selectCell', cell: { x, y } })
    },
    [planning, armed, placeSelected, ui.brush, temple],
  )
  const onCellContextMenu = useCallback((x: number, y: number) => dispatch({ type: 'cell/paint', x, y, brush: { kind: 'erase' } }), [])
  const built = useMemo(() => temple.grid.some((c) => c.kind !== 'empty'), [temple])

  const mismatch = !versionChecked(temple.gameVersion)
  const planPanel = activePlan && (
    <HandPlanPanel plan={activePlan} diamond={diamond} onPlace={placePlan} onCancel={cancelPlan} onHover={setPlanHover} />
  )

  return (
    <div className="app">
      <Header
        temple={temple}
        mode={ui.mode}
        view={ui.view}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        onTemples={() => setTemplesOpen(true)}
        onScreenshot={openShot}
        dispatch={dispatch}
      />

      {mismatch && (
        <div className="banner warn" role="alert">
          Rules are checked for PoE2 {CHECKED_VERSIONS.join(' and ')}; you set {temple.gameVersion || 'an unknown version'} — treat recommendations with care.
        </div>
      )}

      <main className="layout">
        <section className="board" aria-label="Temple grid">
          <div className="board-head">
            <span className="hint">
              {!planning
                ? brushHint(ui.brush)
                : armed
                  ? 'Gold = best · green = legal · click to place'
                  : built
                    ? 'Pick a Room Card · click a tile to take it off'
                    : 'Pick a Room Card'}
            </span>
            {route && planning && (
              <span className="chip" title={boss?.advice.join('\n')}>
                {route.toAtziri !== undefined && route.placements > route.toAtziri ? (
                  <>
                    Road <b>{route.toAtziri}</b> · Architect <b>+{route.placements - route.toAtziri}</b>
                  </>
                ) : (
                  <>
                    Road <b>{route.placements}</b> left
                  </>
                )}
              </span>
            )}
            <span className={`chip ${derived.atziri.strict ? 'ok' : ''}`} title="Atziri's Chamber linked to the Foyer">
              Atziri {derived.atziri.strict ? '✓' : '✗'}
            </span>
            <button className={`chip button ${showLegend ? 'on' : ''}`} onClick={() => setShowLegend((v) => !v)} aria-expanded={showLegend}>
              Legend
            </button>
          </div>
          {planning && !built && (
            <div className="start-callout">
              <div>
                <strong>Temple already started in game?</strong>
                <span className="muted small">Bring it in first — the advice depends on what is already built.</span>
              </div>
              <div className="callout-actions">
                <button className="btn primary" onClick={openShot} title="Or just press Ctrl+V with a screenshot in the clipboard">
                  From screenshot
                </button>
                <button className="btn" onClick={() => dispatch({ type: 'ui/mode', mode: 'edit' })}>
                  Copy by hand
                </button>
              </div>
            </div>
          )}
          <TempleGrid
            temple={temple}
            derived={derived}
            view={ui.view}
            selectedCell={ui.selectedCell}
            armed={armed}
            painting={painting}
            planned={activePlan?.steps}
            onCellContextMenu={planning ? undefined : onCellContextMenu}
            highlights={{
              candidates: legal?.strictKeys,
              unverified: legal?.lenientKeys,
              recommended: rec?.best ? { x: rec.best.x, y: rec.best.y } : null,
              preview: activePlan ? planHover : isPreview && previewed ? { x: previewed.x, y: previewed.y } : null,
              route: planning ? routeKeys : undefined,
            }}
            onCellClick={onCellClick}
          />
          {showLegend && <Legend diamond={diamond} />}
        </section>

        <aside className="side">
          {!planning ? (
            <>
              <BrushPalette brush={ui.brush} diamond={diamond} dispatch={dispatch} />
              <CellEditor temple={temple} derived={derived} cellPos={ui.selectedCell} dispatch={dispatch} />
              <RoomCards cards={temple.cards} selected={ui.selectedCard} diamond={diamond} onFromScreenshot={readCardsFromScreenshot} dispatch={dispatch} />
              <MedallionsPanel medallions={temple.medallions} selected={ui.selectedMedallion} onFromScreenshot={readMedallionsFromScreenshot} dispatch={dispatch} />
            </>
          ) : (
            <>
              <ArchitectCall temple={temple} boss={boss} preview={activePlan?.architect} />
              {temple.objective === 'farming' && temple.farmingTarget === 'smithy' && (
                <SmithyProgress temple={temple} derived={derived} dispatch={dispatch} />
              )}
              {progress && (
                <BossProgress
                  progress={progress}
                  cards={temple.cards}
                  dispatch={dispatch}
                  finishes={activePlan ? [] : finishes}
                  selectedMedallion={ui.selectedMedallion}
                />
              )}
              {medallionPlan && planPanel}
              <RoomCards
                cards={temple.cards}
                selected={ui.selectedCard}
                diamond={diamond}
                hints={hand}
                roles={roles}
                onPlanAll={planAll}
                planWithMedallion={planWithMedallion}
                planBusy={planBusy}
                onFromScreenshot={readCardsFromScreenshot}
                onNextRun={built && !finishes.length ? openShot : undefined}
                dispatch={dispatch}
              />
              {!medallionPlan && planPanel}
              <MedallionsPanel
                medallions={temple.medallions}
                selected={ui.selectedMedallion}
                hints={medallionHints}
                onFromScreenshot={readMedallionsFromScreenshot}
                dispatch={dispatch}
              />
              <RecommendationPanel
                temple={temple}
                medallionFinish={finishes.length > 0 || medallionPlan}
                derived={derived}
                recommendation={rec}
                shown={shown}
                isPreview={isPreview}
                code={selectedCode}
                medallion={fromMedallion}
                onPlace={(x, y) => placeSelected(x, y, true)}
                selectedCell={ui.selectedCell}
                dispatch={dispatch}
              />
            </>
          )}
          <WarningsPanel warnings={derived.warnings} dispatch={dispatch} />
          <TemplePanel temple={temple} dispatch={dispatch} />
        </aside>
      </main>

      <footer className="app-footer muted small">
        Fan-made · rules from PoE2 {DATA_PATCH} game data, checked against {GAME_VERSION} · not affiliated with Grinding Gear Games ·{' '}
        <a href={REPO_URL} target="_blank" rel="noreferrer">
          GitHub
        </a>
      </footer>

      {ui.picker &&
        (ui.picker.purpose === 'medallion' ? <MedallionPicker dispatch={dispatch} /> : <CardPicker picker={ui.picker} diamond={diamond} dispatch={dispatch} />)}
      {templesOpen && <TemplesDialog temple={temple} onClose={() => setTemplesOpen(false)} dispatch={dispatch} />}
      {shotImport && <ScreenshotImport blob={shotImport.blob} mode={shotImport.mode} temple={temple} view={ui.view} onClose={() => setShotImport(null)} dispatch={dispatch} />}
      {ui.message && (
        <div className={`toast ${ui.message.kind}`} role="status">
          {ui.message.text}
        </div>
      )}
    </div>
  )
}
