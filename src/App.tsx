import { useEffect, useMemo, useRef, useState } from 'react'
import About from './components/About'
import Chronicle from './components/Chronicle'
import ConnectDialog from './components/ConnectDialog'
import Forge from './components/Forge'
import { Mark } from './components/Logo'
import RunPanel from './components/RunPanel'
import { artUrl, loadArtIndex } from './lib/art'
import { auditHarmony, type AuditReport } from './lib/audit'
import { corpusStats, listTranslations, loadBooks } from './lib/bible'
import { renderCorpus } from './lib/corpusText'
import { chatComplete, loadProvider, saveProvider, type ProviderConfig } from './lib/providers'
import { extractPassage } from './lib/reference'
import { useDialogFocus } from './lib/useDialogFocus'
import { verifyHarmony, type VerificationReport } from './lib/verify'
import type { ArtCredit, ArtIndex, Book, HarmonyEvent, HarmonyPass, TranslationIndex } from './types'

type LensId = 'harmony' | 'chronicle' | 'forge'

const LENSES: { id: LensId; label: string; blurb: string }[] = [
  { id: 'harmony', label: 'Harmony', blurb: 'The four Gospels aligned event by event, every claim cited.' },
  { id: 'chronicle', label: 'Chronicle', blurb: 'Themes traced across years of journals, sermons and letters.' },
  { id: 'forge', label: 'Forge', blurb: 'Scenes written from a world bible, checked against the whole canon.' },
]

const GOSPELS = ['matthew', 'mark', 'luke', 'john']
const GOSPEL_NAMES = ['Matthew', 'Mark', 'Luke', 'John']

const HARMONY_PROMPT = `You are Berean, a whole-corpus Scripture workbench.
Build a harmony of the four Gospels: every event in the life of Jesus, in order, aligned across all four accounts.

Rules:
- Cite each Gospel that records an event with chapter:verse ranges (e.g. "21:1-11"). Never invent a reference.
- Group events into periods such as "Birth and infancy", "Baptism and temptation", "Galilean ministry", "Passion week", "Resurrection".
- Where the accounts appear to differ, set difficulty true and give a proposed harmonization using historical-grammatical interpretation. Be fair: say when a question is disputed.
- Order events chronologically.
- When the whole canon is provided, add crossRefs: Old Testament prophecy, exact Gospel quotations of the Old Testament, New Testament commentary, and clear echoes. Only cite passages you are confident exist; never invent one.

Return ONLY JSON of this shape:
{"events":[{"id":string,"order":number,"period":string,"title":string,"summary":string,"accounts":[{"book":string,"reference":string,"note"?:string}],"crossRefs"?:[{"book":string,"reference":string,"kind":"prophecy"|"quotation"|"commentary"|"echo","note"?:string}],"difficulty"?:boolean,"harmonization"?:string}]}`

const HARMONY_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    events: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          order: { type: 'integer' },
          period: { type: 'string' },
          title: { type: 'string' },
          summary: { type: 'string' },
          accounts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                book: { type: 'string' },
                reference: { type: 'string' },
                note: { type: 'string' },
              },
              required: ['book', 'reference'],
            },
          },
          crossRefs: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                book: { type: 'string' },
                reference: { type: 'string' },
                kind: { type: 'string', enum: ['prophecy', 'quotation', 'commentary', 'echo'] },
                note: { type: 'string' },
              },
              required: ['book', 'reference', 'kind'],
            },
          },
          difficulty: { type: 'boolean' },
          harmonization: { type: 'string' },
        },
        required: ['id', 'order', 'period', 'title', 'summary', 'accounts'],
      },
    },
  },
  required: ['events'],
}

function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (fenced) return fenced[1].trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  return start >= 0 && end > start ? text.slice(start, end + 1) : text
}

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
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [harmony, setHarmony] = useState<HarmonyPass | null>(null)
  const [selectedEvent, setSelectedEvent] = useState<HarmonyEvent | null>(null)
  const [periodFilter, setPeriodFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [harmonyView, setHarmonyView] = useState<'list' | 'synopsis' | 'gallery'>('list')
  const [onlyDifficult, setOnlyDifficult] = useState(false)
  const [lightbox, setLightbox] = useState<ArtCredit | null>(null)
  const lightboxRef = useRef<HTMLDivElement>(null)
  useDialogFocus(lightbox !== null, lightboxRef)
  const [art, setArt] = useState<ArtIndex>({})
  const [verification, setVerification] = useState<VerificationReport | null>(null)
  const [phase, setPhase] = useState<'idle' | 'reading' | 'auditing'>('idle')
  const [auditEnabled, setAuditEnabled] = useState(true)
  const [audit, setAudit] = useState<AuditReport | null>(null)
  const [auditError, setAuditError] = useState<string | null>(null)
  const [provider, setProvider] = useState<ProviderConfig | null>(() => loadProvider())
  const [connectOpen, setConnectOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)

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

  useEffect(() => {
    let cancelled = false
    loadArtIndex()
      .then((index) => {
        if (!cancelled) setArt(index)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  // Every pass on screen - shipped or live - is re-checked against the
  // loaded corpus: ids, required fields and every chapter:verse citation.
  useEffect(() => {
    if (!harmony || books.length === 0) {
      setVerification(null)
      return
    }
    setVerification(verifyHarmony(harmony.events, books))
  }, [harmony, books])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setConnectOpen(false)
      setAboutOpen(false)
      setLightbox(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const translation = translations.find((t) => t.id === translationId)
  const stats = useMemo(() => corpusStats(books), [books])
  const loaded = useMemo(() => new Set(books.map((b) => b.name.toLowerCase())), [books])
  const gospelCount = GOSPELS.filter((g) => loaded.has(g)).length
  const active = LENSES.find((l) => l.id === lens) ?? LENSES[0]
  const selectedArt = selectedEvent ? art[selectedEvent.id] : undefined
  const selectedCrossRefs = selectedEvent?.crossRefs ?? []
  const selectedFinding =
    selectedEvent && audit ? audit.findings.find((f) => f.eventId === selectedEvent.id) : undefined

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

  async function runHarmony() {
    if (!provider || gospelCount < 4) return
    setRunning(true)
    setError(null)
    setVerification(null)
    setAudit(null)
    setAuditError(null)
    setPhase('reading')
    try {
      const gospelBooks = books.filter((b) => GOSPELS.includes(b.name.toLowerCase()))
      const otherBooks = books.filter((b) => !GOSPELS.includes(b.name.toLowerCase()))
      const corpus = [renderCorpus(gospelBooks), renderCorpus(otherBooks)].filter(Boolean).join('\n\n')

      const content = await chatComplete({
        config: provider,
        messages: [
          { role: 'system', content: HARMONY_PROMPT },
          {
            role: 'user',
            content: `Here is the complete text in context. The four Gospels are the primary text for the harmony; the rest of the canon is included for cross-reference and for checking quotations.\n\n${corpus}`,
          },
        ],
        jsonSchema: HARMONY_SCHEMA,
      })

      const parsed = JSON.parse(extractJson(content)) as { events?: HarmonyEvent[] }
      if (!Array.isArray(parsed.events) || parsed.events.length === 0) {
        throw new Error('The model returned no harmony events.')
      }

      const events = [...parsed.events]
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map((event, i) => ({ ...event, order: i + 1 }))

      const report = verifyHarmony(events, books)
      setVerification(report)
      if (!report.ok) {
        setError(
          `The live pass failed verification (${report.issues.length} issue${report.issues.length === 1 ? '' : 's'}), so the previous pass was kept. See the report under New run.`,
        )
        return
      }

      if (auditEnabled) {
        setPhase('auditing')
        try {
          const auditReport = await auditHarmony({ provider, events, corpus })
          setAudit(auditReport)
          if (auditReport.mismatch > 0) {
            setError(
              `The second-pass audit flagged ${auditReport.mismatch} event${auditReport.mismatch === 1 ? '' : 's'} as not matching their citations, so the previous pass was kept. See the audit under New run.`,
            )
            return
          }
        } catch (err) {
          // An audit failure is not evidence against the pass: report it and
          // keep the structurally verified result.
          setAuditError(errorMessage(err))
        }
      }

      setHarmony({
        translation: translation?.name ?? '',
        generatedBy: `live pass · ${provider.label} · ${provider.model}`,
        generatedAt: new Date().toISOString().slice(0, 10),
        scope: 'Full harmony pass',
        corpusTokens: corpusStats(books).tokens,
        events,
      })
      setSelectedEvent(null)
      setPeriodFilter('all')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setRunning(false)
      setPhase('idle')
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

  const visiblePeriods = useMemo(() => {
    const q = query.trim().toLowerCase()
    return periods
      .filter(([period]) => periodFilter === 'all' || period === periodFilter)
      .map(([period, events]) => {
        const base = onlyDifficult ? events.filter((event) => event.difficulty) : events
        const visible = q
          ? base.filter(
              (event) =>
                event.title.toLowerCase().includes(q) ||
                event.summary.toLowerCase().includes(q) ||
                event.accounts.some((a) => `${a.book} ${a.reference}`.toLowerCase().includes(q)),
            )
          : base
        return [period, visible] as const
      })
      .filter(([, events]) => events.length > 0)
  }, [periods, periodFilter, query, onlyDifficult])

  return (
    <div className="app">
      <header className="masthead">
        <div className="brand">
          <span className="brand-mark">
            <Mark />
          </span>
          <div className="brand-text">
            <h1>Berean</h1>
            <p>Whole-corpus Scripture workbench</p>
          </div>
        </div>
        <div className="masthead-meta">
          <button className="linkish" onClick={() => setAboutOpen(true)}>
            About
          </button>
          <button className="ghost connect" onClick={() => setConnectOpen(true)}>
            {provider ? `Live · ${provider.label}` : 'Connect model'}
          </button>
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

              <div className="context-meter">
                <div className="context-meter-head">
                  <span>Context in use</span>
                  <span>{compact(stats.tokens)} / 4M</span>
                </div>
                <div className="context-meter-track">
                  <div
                    className="context-meter-fill"
                    style={{ width: `${Math.max(1, Math.min(100, (stats.tokens / 4_000_000) * 100))}%` }}
                  />
                </div>
                <p>SubQ Savant sees the whole corpus in one request.</p>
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
              {harmony && (
                <p className="harmony-meta">
                  {harmony.events.length} events · {periods.length} periods ·{' '}
                  {harmony.events.filter((event) => art[event.id]).length} engravings
                </p>
              )}
              <div className="readiness">
                <span className={gospelCount === 4 ? 'dot ready' : 'dot'} />
                {gospelCount === 4 ? 'All four Gospels in context' : `${gospelCount} of 4 Gospels loaded`}
                {books.length > 0 && <span className="readiness-tokens">· ~{compact(stats.tokens)} tokens</span>}
              </div>

              <RunPanel
                gospelCount={gospelCount}
                providerLabel={provider ? provider.model || provider.label : null}
                running={running}
                phase={phase}
                verification={verification}
                auditEnabled={auditEnabled}
                audit={audit}
                auditError={auditError}
                onLoadCorpus={() => load(GOSPELS)}
                onConnect={() => setConnectOpen(true)}
                onRun={runHarmony}
                onToggleAudit={setAuditEnabled}
              />

              {gospelCount < 4 && !harmony && (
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
                    {harmony.scope} · {harmony.translation} · {harmony.generatedBy}
                    {harmony.corpusTokens ? ` · ~${compact(harmony.corpusTokens)} tokens in context` : ''}
                  </p>
                  <div className="harmony-tools">
                    <input
                      className="harmony-search"
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search events, summaries, references…"
                      aria-label="Search harmony events"
                    />
                    <div className="view-toggle" role="group" aria-label="Harmony view">
                      <button
                        className={harmonyView === 'list' ? 'active' : ''}
                        onClick={() => setHarmonyView('list')}
                      >
                        List
                      </button>
                      <button
                        className={harmonyView === 'synopsis' ? 'active' : ''}
                        onClick={() => setHarmonyView('synopsis')}
                      >
                        Synopsis
                      </button>
                      <button
                        className={harmonyView === 'gallery' ? 'active' : ''}
                        onClick={() => setHarmonyView('gallery')}
                      >
                        Gallery
                      </button>
                    </div>
                  </div>

                  {periods.length > 1 && (
                    <div className="period-chips">
                      <button
                        className={periodFilter === 'all' ? 'chip active' : 'chip'}
                        onClick={() => setPeriodFilter('all')}
                      >
                        All <em>{harmony.events.length}</em>
                      </button>
                      <button
                        className={onlyDifficult ? 'chip active' : 'chip'}
                        onClick={() => setOnlyDifficult((value) => !value)}
                      >
                        Harmonization notes <em>{harmony.events.filter((event) => event.difficulty).length}</em>
                      </button>
                      {periods.map(([period, events]) => (
                        <button
                          key={period}
                          className={periodFilter === period ? 'chip active' : 'chip'}
                          onClick={() => setPeriodFilter(period)}
                        >
                          {period} <em>{events.length}</em>
                        </button>
                      ))}
                    </div>
                  )}

                  {visiblePeriods.length === 0 && (
                    <p className="muted-note">No events match that filter.</p>
                  )}

                  {harmonyView === 'synopsis' && (
                    <div className="synopsis">
                      <div className="synopsis-head" aria-hidden="true">
                        <span />
                        {GOSPEL_NAMES.map((name) => (
                          <span key={name}>{name}</span>
                        ))}
                      </div>
                      {visiblePeriods.map(([period, events]) => (
                        <section key={period}>
                          <h3 className="period">{period}</h3>
                          {events.map((event) => (
                            <button
                              key={event.id}
                              className={`synopsis-row${selectedEvent?.id === event.id ? ' selected' : ''}`}
                              onClick={() => setSelectedEvent(event)}
                            >
                              <span className="synopsis-title">{event.title}</span>
                              {GOSPEL_NAMES.map((name) => {
                                const refs = event.accounts.filter((a) => a.book === name)
                                return (
                                  <span
                                    key={name}
                                    className={refs.length > 0 ? 'synopsis-cell filled' : 'synopsis-cell'}
                                  >
                                    {refs.length > 0 ? refs.map((r) => r.reference).join(', ') : '·'}
                                  </span>
                                )
                              })}
                            </button>
                          ))}
                        </section>
                      ))}
                    </div>
                  )}

                  {harmonyView === 'gallery' && (
                    <div className="gallery">
                      {visiblePeriods
                        .flatMap(([, events]) => events)
                        .map((event) => {
                          const credit = art[event.id]
                          if (!credit) return null
                          return (
                            <button
                              key={event.id}
                              className={`gallery-card${selectedEvent?.id === event.id ? ' selected' : ''}`}
                              onClick={() => setSelectedEvent(event)}
                            >
                              <img src={artUrl(credit)} alt={credit.title} loading="lazy" />
                              <span className="gallery-title">{event.title}</span>
                              <span className="gallery-meta">{event.period}</span>
                            </button>
                          )
                        })}
                    </div>
                  )}

                  {harmonyView === 'list' && visiblePeriods.map(([period, events]) => (
                    <section key={period}>
                      <h3 className="period">{period}</h3>
                      {events.map((event) => {
                        const credit = art[event.id]
                        return (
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
                                <span className="agreement" aria-hidden="true">
                                  {GOSPEL_NAMES.map((name) => (
                                    <span
                                      key={name}
                                      className={event.accounts.some((a) => a.book === name) ? 'agree on' : 'agree'}
                                      title={name}
                                    />
                                  ))}
                                </span>
                              </span>
                            </span>
                            {credit ? (
                              <img className="event-thumb" src={artUrl(credit)} alt="" loading="lazy" />
                            ) : (
                              <span />
                            )}
                          </button>
                        )
                      })}
                    </section>
                  ))}
                </div>
              ) : (
                <p className="muted-note">The precomputed harmony pass will appear here.</p>
              )}
            </div>
          )}

          {lens === 'chronicle' && (
            <Chronicle provider={provider} books={books} onConnect={() => setConnectOpen(true)} />
          )}

          {lens === 'forge' && (
            <Forge provider={provider} books={books} onConnect={() => setConnectOpen(true)} />
          )}
        </section>

        <aside className="panel citations">
          <h2>Sources &amp; citations</h2>
          {selectedEvent ? (
            <div className="citation-detail">
              <h3>{selectedEvent.title}</h3>
              {selectedArt && (
                <figure className="art-figure">
                  <button
                    className="art-open"
                    onClick={() => setLightbox(selectedArt)}
                    aria-label={`Enlarge ${selectedArt.title}`}
                  >
                    <img src={artUrl(selectedArt)} alt={selectedArt.title} />
                  </button>
                  <figcaption>
                    <strong>{selectedArt.title}</strong>
                    {selectedArt.artist} · {selectedArt.year} · Public domain
                  </figcaption>
                </figure>
              )}
              <ul className="account-list">
                {selectedEvent.accounts.map((account) => {
                  const book = books.find((b) => b.name.toLowerCase() === account.book.toLowerCase())
                  const passage = book ? extractPassage(book, account.reference) : []
                  return (
                    <li key={`${account.book}-${account.reference}`}>
                      <strong>
                        {account.book} {account.reference}
                      </strong>
                      {account.note && <span className="account-note">{account.note}</span>}
                      {passage.length > 0 ? (
                        <p className="passage">
                          {passage.map((verse) => (
                            <span key={`${verse.chapter}:${verse.verse}`}>
                              <sup>
                                {verse.chapter}:{verse.verse}
                              </sup>{' '}
                              {verse.text}{' '}
                            </span>
                          ))}
                        </p>
                      ) : (
                        <span className="passage-missing">Load the Gospels to read this passage.</span>
                      )}
                    </li>
                  )
                })}
              </ul>
              {selectedCrossRefs.length > 0 && (
                <div className="cross-refs">
                  <h4>The wider canon</h4>
                  {(['quotation', 'prophecy', 'commentary', 'echo'] as const).map((kind) => {
                    const refs = selectedCrossRefs.filter((ref) => ref.kind === kind)
                    if (refs.length === 0) return null
                    return (
                      <div key={kind} className="cross-ref-group">
                        <span className={`cross-ref-kind ${kind}`}>{kind}</span>
                        <ul>
                          {refs.map((ref) => (
                            <li key={`${ref.book}-${ref.reference}`}>
                              <strong>
                                {ref.book} {ref.reference}
                              </strong>
                              {ref.note && <span>{ref.note}</span>}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )
                  })}
                </div>
              )}
              {selectedEvent.harmonization && (
                <div className="harmonization">
                  <h4>Harmonization</h4>
                  <p>{selectedEvent.harmonization}</p>
                </div>
              )}
              {selectedFinding && (
                <div className={`audit-note ${selectedFinding.verdict}`}>
                  <h4>Second-pass audit · {selectedFinding.verdict}</h4>
                  {selectedFinding.note && <p>{selectedFinding.note}</p>}
                  {selectedFinding.correction && <p>Suggested reference: {selectedFinding.correction}</p>}
                </div>
              )}
            </div>
          ) : (
            <div className="citation-empty">
              <span className="ornament">✦</span>
              <p className="empty-note">
                Select an event to see its Gospel accounts, and where the accounts differ, the proposed
                harmonization.
              </p>
              <p className="epigraph">
                “Your word is a lamp to my feet and a light to my path.”
                <cite>Psalm 119:105 · BSB</cite>
              </p>
            </div>
          )}
        </aside>
      </main>

      <footer className="colophon">
        <span>
          Berean · Jeremiah Lee (Dexia Digi) · built for the Subquadratic Contextmaxxing Competition
        </span>
        <span>Scripture: public-domain translations (BSB, KJV)</span>
      </footer>

      {aboutOpen && <About onClose={() => setAboutOpen(false)} />}

      {lightbox && (
        <div className="lightbox-backdrop" onClick={() => setLightbox(null)}>
          <div
            className="lightbox"
            role="dialog"
            aria-modal="true"
            aria-label={lightbox.title}
            ref={lightboxRef}
            onClick={(event) => event.stopPropagation()}
          >
            <img src={artUrl(lightbox)} alt={lightbox.title} />
            <div className="lightbox-caption">
              <strong>{lightbox.title}</strong>
              <span>
                {lightbox.artist} · {lightbox.year} · Public domain
              </span>
              <button className="ghost small" onClick={() => setLightbox(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <ConnectDialog
        open={connectOpen}
        initial={provider}
        onClose={() => setConnectOpen(false)}
        onSave={(config) => {
          saveProvider(config)
          setProvider(config)
          setConnectOpen(false)
        }}
      />
    </div>
  )
}
