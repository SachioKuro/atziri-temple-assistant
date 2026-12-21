import { useEffect, useRef, useState, type Dispatch } from 'react'
import type { TempleState } from '../domain/types'
import type { Action } from '../state/store'
import { builtCells, defaultSaveName, deleteSave, listSaves, saveTemple } from '../persistence/saves'
import { parseTempleState, serializeTempleState } from '../persistence/io'
import { shareUrl } from '../persistence/share'

interface Props {
  temple: TempleState
  onClose: () => void
  dispatch: Dispatch<Action>
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function download(text: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Revoking synchronously can cancel the download in some browsers.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

const fileSafe = (name: string) => name.replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'temple'

export function TemplesDialog({ temple, onClose, dispatch }: Props) {
  const [saves, setSaves] = useState(() => listSaves())
  const [name, setName] = useState(() => defaultSaveName())
  const [link, setLink] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const toast = (text: string, kind: 'info' | 'warn' | 'error' = 'info') => dispatch({ type: 'ui/message', message: { kind, text } })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const save = () => {
    const clean = name.trim() || defaultSaveName()
    const result = saveTemple(clean, temple)
    setSaves(result.saves)
    if (result.ok) {
      setError(null)
      toast(`Saved “${clean}”`)
    } else {
      setError('The browser refused to save (storage full or private mode). Use Export .json instead.')
    }
  }

  const importJson = async (file: File) => {
    setError(null)
    let raw: unknown
    try {
      raw = JSON.parse(await file.text())
    } catch {
      setError('This file is not valid JSON.')
      return
    }
    const result = parseTempleState(raw)
    if (!result.ok) {
      setError(result.errors.slice(0, 3).join(' '))
      return
    }
    const fixes = result.warnings.length
    dispatch({ type: 'temple/load', temple: result.state, note: `Imported ${file.name}${fixes ? ` (${fixes} fix${fixes === 1 ? '' : 'es'})` : ''}` })
    onClose()
  }

  const copyLink = async () => {
    const url = shareUrl(temple, window.location)
    setLink(url)
    try {
      await navigator.clipboard.writeText(url)
      toast('Share link copied')
    } catch {
      toast('Copy the link from the field below', 'warn')
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal temples" role="dialog" aria-modal="true" aria-label="Temples" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>Temples</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>

        <div className="save-row">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} aria-label="Save name" />
          <button className="btn primary" onClick={save}>
            Save
          </button>
        </div>

        {saves.length === 0 ? (
          <p className="muted small">No saved temples yet.</p>
        ) : (
          <ul className="save-list">
            {saves.map((s) => (
              <li key={s.id}>
                {s.temple ? (
                  <button
                    className="save-item"
                    onClick={() => {
                      dispatch({ type: 'temple/load', temple: s.temple!, note: `Loaded “${s.name}”` })
                      onClose()
                    }}
                    title="Load this temple"
                  >
                    <span className="save-name">{s.name}</span>
                    <span className="muted small">
                      {formatDate(s.savedAt)} · {builtCells(s.temple)} built · {s.temple.cards.length} cards
                    </span>
                  </button>
                ) : (
                  <div className="save-item broken" title={s.problem}>
                    <span className="save-name">{s.name}</span>
                    <span className="small bad-text">Can't load: {s.problem}</span>
                  </div>
                )}
                {!s.temple && (
                  <button className="icon-btn" title="Download as .json" aria-label={`Download ${s.name}`} onClick={() => download(JSON.stringify(s.raw, null, 2), `${fileSafe(s.name)}.json`)}>
                    ⤓
                  </button>
                )}
                <button
                  className="icon-btn"
                  aria-label={`Delete ${s.name}`}
                  title="Delete"
                  onClick={() => {
                    if (window.confirm(`Delete “${s.name}”?`)) setSaves(deleteSave(s.id))
                  }}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="transfer">
          <button className="btn" onClick={copyLink} title="Copy a link that opens this temple on any device">
            Share link
          </button>
          <button className="btn" onClick={() => download(serializeTempleState(temple), `atziri-temple-${new Date().toISOString().slice(0, 10)}.json`)} title="Download this temple as a .json file">
            Export
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()} title="Open a temple from a .json file">
            Import
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void importJson(f)
              e.target.value = ''
            }}
          />
          <button
            className="btn ghost new-temple"
            onClick={() => {
              dispatch({ type: 'temple/reset' })
              onClose()
            }}
          >
            New temple
          </button>
        </div>
        <p className="muted small">After a run there is no need for a new temple: press Ctrl+V with the new console screenshot — the board updates, progress (Architect, Royal Access) stays.</p>
        {link && <input className="input share-link" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Share link" />}
        {error && <p className="small bad-text">{error}</p>}
      </div>
    </div>
  )
}
