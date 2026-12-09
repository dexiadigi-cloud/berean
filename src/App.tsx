import { useEffect, useMemo, useState } from 'react'
import { corpusStats, listTranslations, loadBooks } from './lib/bible'
import type { Book, HarmonyEvent, HarmonyPass, TranslationIndex } from './types'

type LensId = 'harmony' | 'chronicle' | 'forge'

const LENSES: { id: LensId; label: string; blurb: string }[] = [
  { id: 'harmony', label: 'Harmony', blurb: 'The four Gospels aligned event by event, every claim cited.' },
  { id: 'chronicle', label: 'Chronicle', blurb: 'Themes traced across years of journals, sermons and letters.' },
  { id: 'forge', label: 'Forge', blurb: 'Scenes written from a world bible, checked against the whole canon.' },
]

const GOSPELS = ['matthew', 'mark', 'luke', 'john']

function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(n)
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export default function App() {
  const [translations, setTranslations] = useState<TranslationIndex[]>([])
  const [translationId, setTranslationId] = useState('bsb')
  const [books, setBooks] = useState<Book[]>([])
  const [lens, setLens] = useState<LensId>('harmony')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [harmony, setHarmony] = useState<HarmonyPass | null>(null)
  const [selectedEvent, setSelectedEvent] = useState<HarmonyEvent | null>(null)

  useEffect(() => {
    let cancelled = false
    listTranslations()
      .then((list) => {
        if (cancelled) return
        setTranslations(list)
        if (list.length > 0 && !list.some((t) => t.id === 'bsb')) setTranslationId(list[0].id)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorMessage(err))
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    fetch(`${import.meta.env.BASE_URL}data/demo/harmony.json`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: HarmonyPass | null) => {
        if (!cancelled) setHarmony(data)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const translation = translations.find((t) => t.id === translationId)
  const stats = useMemo(() => corpusStats(books), [books])
  const loaded = useMemo(() => new Set(books.map((b) => b.name.toLowerCase())), [books])
  const gospelCount = GOSPELS.filter((g) => loaded.has(g)).length
  const active = LENSES.find((l) => l.id === lens) ?? LENSES[0]

  async function load(slugs: string[]) {
    if (!translation) return
    setBusy(true)
    setError(null)
    try {
      setBooks(await loadBooks(translation.id, slugs))
      setSelectedEvent(null)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const periods = useMemo(() => {
    if (!harmony) return []
    const groups = new Map<string, HarmonyEvent[]>()
    for (const event of harmony.events) {
      const list = groups.get(event.period) ?? []
      list.push(event)
      groups.set(event.period, list)
    }
    return [...groups.entries()]
  }, [harmony])

  return (
    <div className="app">
      <header className="masthead">
        <div className="brand">
          <span className="brand-mark">B</span>
          <div className="brand-text">
            <h1>Berean</h1>
            <p>Whole-corpus Scripture workbench</p>
          </div>
        </div>
        <div className="masthead-meta">
          <span className="pill">SubQ Savant · subq-savant-1.4</span>
          <span className="masthead-note">one request · whole corpus · no chunking, no RAG</span>
        </div>
      </header>

      <main className="workspace">
        <aside className="panel library">
          <h2>Library</h2>

          <label className="field">
            <span>Translation</span>
            <select
              value={translationId}
              onChange={(e) => {
                setTranslationId(e.target.value)
                setBooks([])
                setSelectedEvent(null)
              }}
            >
              {translations.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>

          <div className="load-actions">
            <button onClick={() => load(GOSPELS)} disabled={!translation || busy}>
              {busy ? 'Loading…' : 'Load the Gospels'}
            </button>
            <button
              className="ghost"
              onClick={() => translation && load(translation.books.map((b) => b.slug))}
              disabled={!translation || busy}
            >
              Load the whole canon
            </button>
          </div>

          {error && <p className="error">{error}</p>}

          {books.length > 0 && (
            <>
              <div className="stat-grid">
                <div>
                  <strong>{stats.books}</strong>
                  <span>books</span>
                </div>
                <div>
                  <strong>{compact(stats.verses)}</strong>
                  <span>verses</span>
                </div>
                <div>
                  <strong>{compact(stats.tokens)}</strong>
                  <span>tokens</span>
                </div>
              </div>
              <ul className="book-list">
                {books.map((book) => (
                  <li key={book.name}>
                    <span>{book.name}</span>
                    <em>{book.chapters.length} ch</em>
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>

        <section className="panel stage">
          <nav className="lenses">
            {LENSES.map((l) => (
              <button key={l.id} className={l.id === lens ? 'active' : ''} onClick={() => setLens(l.id)}>
                {l.label}
              </button>
            ))}
          </nav>

          <div className="stage-head">
            <h2>{active.label}</h2>
            <p>{active.blurb}</p>
          </div>

          {lens === 'harmony' && (
            <div className="harmony">
              <div className="readiness">
                <span className={gospelCount === 4 ? 'dot ready' : 'dot'} />
                {gospelCount === 4 ? 'All four Gospels in context' : `${gospelCount} of 4 Gospels loaded`}
                {books.length > 0 && <span className="readiness-tokens">· ~{compact(stats.tokens)} tokens</span>}
              </div>

              {gospelCount < 4 && (
                <div className="empty-state">
                  <h3>Load the four Gospels</h3>
                  <p>
                    Pick a translation in the library and load the Gospels. The harmony pass reads all four
                    accounts together - never a chunk at a time.
                  </p>
                  <button className="ghost" onClick={() => load(GOSPELS)} disabled={!translation || busy}>
                    Load the Gospels
                  </button>
                </div>
              )}

              {harmony ? (
                <div className="harmony-table">
                  <p className="pass-meta">
                    {harmony.scope} · {harmony.translation} · precomputed in one long-context pass
                  </p>
                  {periods.map(([period, events]) => (
                    <section key={period}>
                      <h3 className="period">{period}</h3>
                      {events.map((event) => (
                        <button
                          key={event.id}
                          className={`event${selectedEvent?.id === event.id ? ' selected' : ''}`}
                          onClick={() => setSelectedEvent(event)}
                        >
                          <span className="event-order">{event.order}</span>
                          <span className="event-body">
                            <span className="event-title">
                              {event.title}
                              {event.difficulty && <span className="flag">harmonization</span>}
                            </span>
                            <span className="event-summary">{event.summary}</span>
                            <span className="refs">
                              {event.accounts.map((a) => (
                                <span key={`${a.book}-${a.reference}`} className="ref">
                                  {a.book} {a.reference}
                                </span>
                              ))}
                            </span>
                          </span>
                        </button>
                      ))}
                    </section>
                  ))}
                </div>
              ) : (
                <p className="muted-note">The precomputed harmony pass will appear here.</p>
              )}
            </div>
          )}

          {lens === 'chronicle' && (
            <div className="empty-state">
              <h3>Chronicle</h3>
              <p>
                Load journals, sermons or letters and ask questions that span years: themes, answered prayer,
                where a conviction shifted. Every answer cites the entry it came from.
              </p>
              <span className="soon">In the build queue</span>
            </div>
          )}

          {lens === 'forge' && (
            <div className="empty-state">
              <h3>Forge</h3>
              <p>
                Hand it a world bible and it writes scenes that stay inside the canon - checking every
                sentence against the whole corpus and flagging contradictions.
              </p>
              <span className="soon">In the build queue</span>
            </div>
          )}
        </section>

        <aside className="panel citations">
          <h2>Sources &amp; citations</h2>
          {selectedEvent ? (
            <div className="citation-detail">
              <h3>{selectedEvent.title}</h3>
              <ul className="account-list">
                {selectedEvent.accounts.map((a) => (
                  <li key={`${a.book}-${a.reference}`}>
                    <strong>
                      {a.book} {a.reference}
                    </strong>
                    {a.note && <span>{a.note}</span>}
                  </li>
                ))}
              </ul>
              {selectedEvent.harmonization && (
                <div className="harmonization">
                  <h4>Harmonization</h4>
                  <p>{selectedEvent.harmonization}</p>
                </div>
              )}
            </div>
          ) : (
            <p className="empty-note">
              Select an event to see its Gospel accounts, and where the accounts differ, the proposed
              harmonization.
            </p>
          )}
        </aside>
      </main>

      <footer className="colophon">
        <span>Berean · built for the Subquadratic Contextmaxxing Competition</span>
        <span>Scripture: public-domain translations (BSB, KJV)</span>
      </footer>
    </div>
  )
}
