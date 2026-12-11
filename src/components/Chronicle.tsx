import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { normalizeQuote, verifyChronicle } from '../lib/chronicleCheck'
import { renderCorpus } from '../lib/corpusText'
import { chronicleMarkdown, download, exportJson } from '../lib/export'
import { extractJson } from '../lib/json'
import { parseJournal } from '../lib/journalParse'
import { chatComplete, type ProviderConfig } from '../lib/providers'
import { useDialogFocus } from '../lib/useDialogFocus'
import ExportBar from './ExportBar'
import type {
  Book,
  ChronicleCorpus,
  ChronicleEcho,
  ChronicleEntry,
  ChroniclePass,
  ChroniclePrayer,
  ChronicleTheme,
} from '../types'

const BASE = import.meta.env.BASE_URL
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function formatDate(iso: string): string {
  const parts = iso.split('-').map(Number)
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return iso
  const [year, month, day] = parts
  const label = MONTHS[month - 1]
  return label ? `${label} ${day}, ${year}` : iso
}

function dayValue(iso: string): number {
  const parts = iso.split('-').map(Number)
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 0
  return Date.UTC(parts[0], parts[1] - 1, parts[2])
}

const CHRONICLE_PROMPT = `You are Berean's Chronicle pass, reading a personal journal as one archive.

You will receive the diary entries with their dates and, when present, the whole canon of Scripture for grounding.

Produce:
1. Theme arcs - 4 to 6 themes that recur across the years. For each: a short title, a one-paragraph summary, the from/to dates, and 2-5 cited entries with EXACT verbatim quotes from the entry text.
2. A prayer ledger - 4 to 6 requests. For each: the request, a status (longing, pleading, partly-answered, resolved, unresolved), a one-sentence summary, and the entries where it appears with EXACT verbatim quotes.

Rules:
- Never invent a date or a quote; every quote must be copied verbatim from the entries.
- Keep the diary's own voice; do not modernize it.
- Dates use YYYY-MM-DD.
- For each theme add 2-4 Scripture echoes: passages the diary's language echoes, with exact chapter:verse references from the canon and a one-line note.
- Return ONLY JSON: {"themes":[{"id","title","summary","from","to","points":[{"date","quote"}],"echoes":[{"book","reference","note"}]}],"prayers":[{"id","request","status","summary","entries":[{"date","quote"}]}]}`

const CHRONICLE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    themes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          summary: { type: 'string' },
          from: { type: 'string' },
          to: { type: 'string' },
          points: {
            type: 'array',
            items: {
              type: 'object',
              properties: { date: { type: 'string' }, quote: { type: 'string' } },
              required: ['date', 'quote'],
            },
          },
          echoes: {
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
        },
        required: ['id', 'title', 'summary', 'from', 'to', 'points'],
      },
    },
    prayers: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          request: { type: 'string' },
          status: { type: 'string' },
          summary: { type: 'string' },
          entries: {
            type: 'array',
            items: {
              type: 'object',
              properties: { date: { type: 'string' }, quote: { type: 'string' } },
              required: ['date', 'quote'],
            },
          },
        },
        required: ['id', 'request', 'status', 'summary', 'entries'],
      },
    },
  },
  required: ['themes', 'prayers'],
}

interface Props {
  provider: ProviderConfig | null
  books: Book[]
  selectedEntryDate?: string
  selectedEchoKey?: string
  externalReaderIndex?: number | null
  onCloseExternalReader?: () => void
  onConnect: () => void
  onInspectEntry?: (
    entry: ChronicleEntry,
    index: number,
    entries: ChronicleEntry[],
    source: string,
    highlightQuote?: string,
  ) => void
  onInspectEcho?: (echo: ChronicleEcho, themeTitle: string) => void
}

export default function Chronicle({
  provider,
  books,
  selectedEntryDate,
  selectedEchoKey,
  externalReaderIndex,
  onCloseExternalReader,
  onConnect,
  onInspectEntry,
  onInspectEcho,
}: Props) {
  const [corpus, setCorpus] = useState<ChronicleCorpus | null>(null)
  const [pass, setPass] = useState<ChroniclePass | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [readerIndex, setReaderIndex] = useState<number | null>(null)
  const readerRef = useRef<HTMLDivElement>(null)
  useDialogFocus(readerIndex !== null, readerRef)
  const [selectedYear, setSelectedYear] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [liveError, setLiveError] = useState<string | null>(null)
  const [liveCheck, setLiveCheck] = useState<{ checked: number; ok: boolean } | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const demoCorpusRef = useRef<ChronicleCorpus | null>(null)
  const [isCustom, setIsCustom] = useState(false)
  const [importText, setImportText] = useState('')
  const [importError, setImportError] = useState<string | null>(null)

  useEffect(() => {
    if (externalReaderIndex !== undefined && externalReaderIndex !== null) {
      setReaderIndex(externalReaderIndex)
    }
  }, [externalReaderIndex])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      fetch(`${BASE}data/chronicle/entries.json`).then((r) => (r.ok ? r.json() : null)),
      fetch(`${BASE}data/demo/chronicle.json`).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([c, p]: [ChronicleCorpus | null, ChroniclePass | null]) => {
        if (cancelled) return
        demoCorpusRef.current = c
        setCorpus(c)
        setPass(p)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      cancelled = true
    }
  }, [])

  function applyImport(text: string) {
    const parsed = parseJournal(text)
    if (parsed.entries.length === 0) {
      setImportError('No dated entries found. Start each entry with a YYYY-MM-DD line.')
      return
    }
    setCorpus({
      source: 'Your journal',
      author: 'You',
      editor: '',
      license: '',
      sourceUrl: '',
      entries: parsed.entries,
    })
    setIsCustom(true)
    setImportError(null)
    setReaderIndex(null)
  }

  function restoreDemo() {
    if (demoCorpusRef.current) setCorpus(demoCorpusRef.current)
    setIsCustom(false)
    setImportError(null)
  }

  async function handleImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    const text = await file.text()
    setImportText(text)
    applyImport(text)
  }

  useEffect(() => {
    if (readerIndex === null || !corpus) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setReaderIndex(null)
        onCloseExternalReader?.()
      } else if (event.key === 'ArrowRight') {
        setReaderIndex((i) => (i === null ? null : Math.min(corpus!.entries.length - 1, i + 1)))
      } else if (event.key === 'ArrowLeft') {
        setReaderIndex((i) => (i === null ? null : Math.max(0, i - 1)))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [readerIndex, corpus, onCloseExternalReader])

  useEffect(() => () => abortRef.current?.abort(), [])

  const years = useMemo(() => {
    if (!corpus) return []
    const counts = new Map<string, number>()
    for (const entry of corpus.entries) {
      const year = entry.date.slice(0, 4)
      counts.set(year, (counts.get(year) ?? 0) + 1)
    }
    return [...counts.entries()]
  }, [corpus])

  const yearCards = useMemo(() => {
    if (!corpus || !pass) return []
    return years.map(([year, count]) => ({
      year,
      count,
      themes: pass.themes
        .filter((theme) => Number(theme.from.slice(0, 4)) <= Number(year) && Number(theme.to.slice(0, 4)) >= Number(year))
        .map((theme) => theme.title),
    }))
  }, [years, pass, corpus])

  const maxYear = Math.max(1, ...years.map(([, count]) => count))
  const readerEntry = readerIndex !== null && corpus ? corpus.entries[readerIndex] : null

  function findEntryIndex(date: string, quote?: string): number {
    if (!corpus) return -1
    if (quote) {
      const norm = normalizeQuote(quote).replace(/^["']+|["']+$/g, '')
      const exactMatch = corpus.entries.findIndex(
        (entry) => entry.date === date && normalizeQuote(entry.text).includes(norm),
      )
      if (exactMatch >= 0) return exactMatch
    }
    return corpus.entries.findIndex((entry) => entry.date === date)
  }

  function inspectOrOpen(date: string, quote?: string) {
    if (!corpus) return
    const index = findEntryIndex(date, quote)
    if (index < 0) return
    if (onInspectEntry) {
      onInspectEntry(corpus.entries[index], index, corpus.entries, corpus.source, quote)
    } else {
      setReaderIndex(index)
    }
  }

  function closeReader() {
    setReaderIndex(null)
    onCloseExternalReader?.()
  }

  async function runLive() {
    if (!provider || !corpus || corpus.entries.length === 0) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setRunning(true)
    setLiveError(null)
    setLiveCheck(null)
    try {
      const canon = books.length > 0 ? renderCorpus(books) : ''
      const entryText = corpus.entries.map((entry) => `## ${entry.date}\n${entry.text}`).join('\n\n')
      const content = await chatComplete({
        config: provider,
        messages: [
          { role: 'system', content: CHRONICLE_PROMPT },
          {
            role: 'user',
            content: `${canon ? `# The canon\n\n${canon}\n\n` : ''}# The diary\n\n${entryText}`,
          },
        ],
        jsonSchema: CHRONICLE_SCHEMA,
        signal: controller.signal,
      })

      const parsed = JSON.parse(extractJson(content)) as {
        themes?: ChronicleTheme[]
        prayers?: ChroniclePrayer[]
      }
      if (!Array.isArray(parsed.themes) || !Array.isArray(parsed.prayers)) {
        throw new Error('The model returned no themes or prayers.')
      }

      const candidate: ChroniclePass = {
        source: corpus.source,
        generatedBy: `live pass · ${provider.label} · ${provider.model}`,
        generatedAt: new Date().toISOString().slice(0, 10),
        entryCount: corpus.entries.length,
        range: {
          from: corpus.entries[0].date,
          to: corpus.entries[corpus.entries.length - 1].date,
        },
        corpusTokens: Math.round((canon.length + entryText.length) / 4),
        themes: parsed.themes,
        prayers: parsed.prayers,
      }

      const check = verifyChronicle(candidate, corpus.entries, books)
      setLiveCheck({ checked: check.checked, ok: check.ok })
      if (!check.ok) {
        setLiveError(
          `${check.issues.length} issue${check.issues.length === 1 ? '' : 's'} in the model output, so the previous pass was kept. ${check.issues[0].message}`,
        )
        return
      }
      setPass(candidate)
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setLiveError(err instanceof Error ? err.message : String(err))
    } finally {
      setRunning(false)
    }
  }

  if (error) return <p className="error">{error}</p>
  if (!corpus) return <p className="muted-note">Loading the journal corpus…</p>

  const firstYear = corpus.entries[0]?.date.slice(0, 4) ?? '—'
  const lastYear = corpus.entries.at(-1)?.date.slice(0, 4) ?? '—'

  // Breadth of the Scripture grounding, so the whole-canon pass is visible.
  const echoStats = pass
    ? pass.themes.reduce(
        (acc, theme) => {
          for (const echo of theme.echoes ?? []) {
            acc.count += 1
            acc.books.add(echo.book)
          }
          return acc
        },
        { count: 0, books: new Set<string>() },
      )
    : null

  return (
    <div className="chronicle">
      <header className="chronicle-source">
        <div>
          <h3>{corpus.source}</h3>
          <p>
            {corpus.author}
            {corpus.editor ? ` · edited by ${corpus.editor}` : ''}
            {corpus.license ? ` · ${corpus.license.toLowerCase()}` : ''}
          </p>
        </div>
        <div className="chronicle-stats">
          <span>
            <strong>{corpus.entries.length}</strong> entries
          </span>
          <span>
            <strong>
              {firstYear}–{lastYear}
            </strong>{' '}
            span
          </span>
        </div>
      </header>

      <div className="live-run">
        <span className="live-run-info">
          <span className={provider ? 'dot ready' : 'dot'} />
          {provider ? `Live · ${provider.model || provider.label}` : 'Demo pass · precomputed'}
          {books.length > 0 && <span className="live-run-canon">· {books.length} books in context</span>}
        </span>
        <div className="live-run-actions">
          {running && (
            <button
              type="button"
              className="btn btn-ghost btn-sm btn-danger"
              onClick={() => abortRef.current?.abort()}
            >
              Cancel
            </button>
          )}
          {provider ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={runLive} disabled={running}>
              {running ? 'Reading the archive…' : 'Run chronicle pass'}
            </button>
          ) : (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onConnect}>
              Connect model
            </button>
          )}
        </div>
      </div>

      <details className="chronicle-import">
        <summary>Use your own journal</summary>
        <p className="import-hint">
          Paste entries or choose a .txt / .md file. Start each entry with a date line like{' '}
          <code>1742-04-01</code>.
        </p>
        <textarea
          value={importText}
          onChange={(event) => setImportText(event.target.value)}
          rows={5}
          placeholder={'1742-04-01\nI seem to be declining...\n\n1742-04-02\n...'}
          aria-label="Journal entries"
        />
        <div className="import-actions">
          <input type="file" accept=".txt,.md,text/plain,text/markdown" onChange={handleImportFile} />
          <button
            type="button"
            className="btn btn-subtle btn-sm"
            onClick={() => applyImport(importText)}
            disabled={!importText.trim()}
          >
            Load entries
          </button>
          {isCustom && (
            <button type="button" className="btn-inline" onClick={restoreDemo}>
              Restore the Brainerd demo
            </button>
          )}
        </div>
        {importError && <p className="error">{importError}</p>}
      </details>

      {liveCheck && (
        <p className={`live-check ${liveCheck.ok ? 'ok' : 'bad'}`}>
          {liveCheck.ok
            ? `Verified: every quoted line was found in the diary (${liveCheck.checked} checked).`
            : `Verification failed (${liveCheck.checked} checked) — the previous pass was kept.`}
        </p>
      )}
      {liveError && <p className="error">{liveError}</p>}

      <div className="year-strip" role="group" aria-label="Filter by year">
        {years.map(([year, count]) => {
          const active = selectedYear === year
          return (
            <button
              key={year}
              type="button"
              className={`year-bar${active ? ' active' : ''}`}
              onClick={() => setSelectedYear((cur) => (cur === year ? null : year))}
              aria-pressed={active}
              title={`${year}: ${count} entries (click to highlight)`}
            >
              <span className="year-count">{count}</span>
              <span className="year-track">
                <span className="year-fill" style={{ height: `${(count / maxYear) * 100}%` }} />
              </span>
              <span className="year-label">{year}</span>
            </button>
          )
        })}
      </div>

      {isCustom && (
        <div className="custom-entries">
          <p className="muted-note">
            Your entries are loaded. Run a live chronicle pass to build themes and a prayer ledger from them -
            the shipped demo pass belongs to Brainerd's diary.
          </p>
          <ul className="custom-entry-list">
            {corpus.entries.map((entry, i) => (
              <li key={entry.id}>
                <button type="button" className="point-quote" onClick={() => setReaderIndex(i)}>
                  <span className="point-date">{formatDate(entry.date)}</span>
                  <span className="custom-entry-preview">{entry.text.slice(0, 96)}…</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {pass && !isCustom ? (
        <>
          <p className="pass-meta">
            {pass.generatedBy} · one long-context pass
            {pass.corpusTokens ? ` · ~${Math.round(pass.corpusTokens / 1000)}k tokens in context` : ''}
            {echoStats && echoStats.count > 0
              ? ` · ${echoStats.count} Scripture echoes across ${echoStats.books.size} canon books`
              : ''}
          </p>

          <section>
            <div className="chronicle-heading-row">
              <h3 className="chronicle-heading">Theme threads</h3>
              {selectedYear && (
                <button
                  type="button"
                  className="btn-inline"
                  onClick={() => setSelectedYear(null)}
                >
                  Showing {selectedYear} · Clear
                </button>
              )}
            </div>
            <ThemeThreads
              themes={pass.themes}
              from={pass.range.from}
              to={pass.range.to}
              selectedDate={selectedEntryDate}
              selectedYear={selectedYear}
              onSelectPoint={inspectOrOpen}
            />
          </section>

          <section>
            <h3 className="chronicle-heading">Theme arcs</h3>
            <div className="theme-list">
              {pass.themes.map((theme) => {
                const dimmed =
                  selectedYear !== null &&
                  (Number(theme.from.slice(0, 4)) > Number(selectedYear) ||
                    Number(theme.to.slice(0, 4)) < Number(selectedYear))
                return (
                  <ThemeCard
                    key={theme.id}
                    theme={theme}
                    dimmed={dimmed}
                    selectedEntryDate={selectedEntryDate}
                    selectedEchoKey={selectedEchoKey}
                    onOpen={inspectOrOpen}
                    onInspectEcho={onInspectEcho}
                  />
                )
              })}
            </div>
          </section>

          <section>
            <h3 className="chronicle-heading">Answered-prayer ledger</h3>
            <div className="prayer-list">
              {pass.prayers.map((prayer) => (
                <PrayerRow
                  key={prayer.id}
                  prayer={prayer}
                  selectedEntryDate={selectedEntryDate}
                  onOpen={inspectOrOpen}
                />
              ))}
            </div>
          </section>

          <section>
            <h3 className="chronicle-heading">Year by year</h3>
            <div className="year-cards">
              {yearCards.map((card) => (
                <button
                  key={card.year}
                  type="button"
                  className={`year-card${selectedYear === card.year ? ' selected' : ''}`}
                  onClick={() => setSelectedYear((cur) => (cur === card.year ? null : card.year))}
                >
                  <header>
                    <strong>{card.year}</strong>
                    <span>{card.count} entries</span>
                  </header>
                  {card.themes.length > 0 && <p>{card.themes.join(' · ')}</p>}
                </button>
              ))}
            </div>
          </section>
          <ExportBar
            onMarkdown={() => download('berean-chronicle.md', chronicleMarkdown(pass))}
            onJson={() =>
              exportJson(
                'berean-chronicle.json',
                {
                  kind: 'chronicle',
                  source: pass.source,
                  model: pass.generatedBy,
                  generatedAt: pass.generatedAt,
                },
                pass,
              )
            }
          />
        </>
      ) : (
        <p className="muted-note">The precomputed chronicle pass will appear here.</p>
      )}

      {readerEntry && corpus && (
        <div className="reader-backdrop" onClick={closeReader}>
          <div
            className="reader"
            role="dialog"
            aria-modal="true"
            aria-label={`Diary entry, ${formatDate(readerEntry.date)}`}
            ref={readerRef}
            onClick={(event) => event.stopPropagation()}
          >
            <header className="reader-head">
              <div>
                <span className="reader-date">{formatDate(readerEntry.date)}</span>
                <span className="reader-source">{corpus.source}</span>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={closeReader}>
                Close
              </button>
            </header>
            <div className="reader-text">{readerEntry.text}</div>
            <footer className="reader-nav">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setReaderIndex((i) => Math.max(0, (i ?? 0) - 1))}
                disabled={readerIndex === 0}
              >
                ← Previous
              </button>
              <span>
                {(readerIndex ?? 0) + 1} / {corpus.entries.length}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setReaderIndex((i) => Math.min(corpus.entries.length - 1, (i ?? 0) + 1))}
                disabled={readerIndex === corpus.entries.length - 1}
              >
                Next →
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  )
}

function ThemeCard({
  theme,
  dimmed,
  selectedEntryDate,
  selectedEchoKey,
  onOpen,
  onInspectEcho,
}: {
  theme: ChronicleTheme
  dimmed: boolean
  selectedEntryDate?: string
  selectedEchoKey?: string
  onOpen: (date: string, quote?: string) => void
  onInspectEcho?: (echo: ChronicleEcho, themeTitle: string) => void
}) {
  return (
    <article className={`theme-card${dimmed ? ' dimmed' : ''}`}>
      <header>
        <h4>{theme.title}</h4>
        <span className="theme-span">
          {formatDate(theme.from)} – {formatDate(theme.to)}
        </span>
      </header>
      <p className="theme-summary">{theme.summary}</p>
      <ol className="theme-points">
        {theme.points.map((point) => (
          <li
            key={`${point.date}-${point.quote}`}
            className={selectedEntryDate === point.date ? 'selected-point' : undefined}
          >
            <span className="point-date">{formatDate(point.date)}</span>
            <button type="button" className="point-quote" onClick={() => onOpen(point.date, point.quote)}>
              <q>{point.quote}</q>
            </button>
          </li>
        ))}
      </ol>
      {theme.echoes && theme.echoes.length > 0 && (
        <div className="theme-echoes">
          <span className="echo-label">Scripture echoes</span>
          <div className="echo-list">
            {theme.echoes.map((echo) => {
              const echoKey = `${echo.book} ${echo.reference}`
              const active = selectedEchoKey === echoKey
              return (
                <button
                  key={`${echo.book}-${echo.reference}`}
                  type="button"
                  className={`echo${active ? ' active' : ''}`}
                  title={echo.note ? `${echo.note} — click to read passage` : 'Click to read passage'}
                  onClick={() => onInspectEcho?.(echo, theme.title)}
                >
                  {echo.book} {echo.reference}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </article>
  )
}

function PrayerRow({
  prayer,
  selectedEntryDate,
  onOpen,
}: {
  prayer: ChroniclePrayer
  selectedEntryDate?: string
  onOpen: (date: string, quote?: string) => void
}) {
  return (
    <article className="prayer-row">
      <div className="prayer-head">
        <h4>{prayer.request}</h4>
        <span className={`prayer-status ${prayer.status}`}>{prayer.status.replace('-', ' ')}</span>
      </div>
      <p>{prayer.summary}</p>
      <div className="prayer-entries">
        {prayer.entries.map((entry) => (
          <button
            key={`${entry.date}-${entry.quote}`}
            type="button"
            className={`prayer-entry${selectedEntryDate === entry.date ? ' active' : ''}`}
            title={entry.quote}
            onClick={() => onOpen(entry.date, entry.quote)}
          >
            {formatDate(entry.date)}
          </button>
        ))}
      </div>
    </article>
  )
}

function ThemeThreads({
  themes,
  from,
  to,
  selectedDate,
  selectedYear,
  onSelectPoint,
}: {
  themes: ChronicleTheme[]
  from: string
  to: string
  selectedDate?: string
  selectedYear: string | null
  onSelectPoint: (date: string, quote?: string) => void
}) {
  const [hovered, setHovered] = useState<{ title: string; date: string; quote: string } | null>(null)
  const min = dayValue(from)
  const max = dayValue(to)
  const span = max - min || 1
  const pct = (iso: string) => Math.max(0, Math.min(100, ((dayValue(iso) - min) / span) * 100))

  // Nodes a day apart land on the same pixel; alternate them vertically so
  // none is hidden behind another.
  function placePoints(points: ChronicleTheme['points']) {
    let lastLeft = Number.NEGATIVE_INFINITY
    let level = 0
    return points.map((point) => {
      const left = pct(point.date)
      level = left - lastLeft < 2 ? (level + 1) % 2 : 0
      lastLeft = left
      return { point, left, offset: level * 6 }
    })
  }

  const years: string[] = []
  const startY = Number(from.slice(0, 4))
  const endY = Number(to.slice(0, 4))
  if (Number.isFinite(startY) && Number.isFinite(endY)) {
    for (let y = startY; y <= endY; y++) years.push(String(y))
  }

  return (
    <div className="threads-box">
      <div className="threads-rows">
        {themes.map((theme) => {
          const leftPct = pct(theme.from)
          const rightPct = pct(theme.to)
          const widthPct = Math.max(2, rightPct - leftPct)
          const dimmed =
            selectedYear !== null &&
            (Number(theme.from.slice(0, 4)) > Number(selectedYear) ||
              Number(theme.to.slice(0, 4)) < Number(selectedYear))

          return (
            <div key={theme.id} className={`thread-row${dimmed ? ' dimmed' : ''}`}>
              <span className="thread-label" title={theme.title}>
                {theme.title}
              </span>
              <div className="thread-track">
                {years.map((year) => (
                  <span
                    key={year}
                    className={`thread-gridline${selectedYear === year ? ' active' : ''}`}
                    style={{ left: `${pct(`${year}-01-01`)}%` }}
                  />
                ))}
                <span
                  className="thread-span"
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                />
                {placePoints(theme.points).map(({ point, left, offset }) => {
                  const isActive = selectedDate === point.date
                  return (
                    <button
                      key={`${point.date}-${point.quote}`}
                      type="button"
                      className={`thread-node${isActive ? ' active' : ''}`}
                      style={{ left: `${left}%`, marginTop: `${offset}px` }}
                      aria-label={`${theme.title} on ${formatDate(point.date)}: ${point.quote}`}
                      onMouseEnter={() =>
                        setHovered({ title: theme.title, date: point.date, quote: point.quote })
                      }
                      onMouseLeave={() => setHovered(null)}
                      onFocus={() =>
                        setHovered({ title: theme.title, date: point.date, quote: point.quote })
                      }
                      onBlur={() => setHovered(null)}
                      onClick={() => onSelectPoint(point.date, point.quote)}
                    />
                  )
                })}
              </div>
            </div>
          )
        })}
        <div className="thread-axis" aria-hidden="true">
          <span className="thread-label" />
          <div className="thread-track axis-labels">
            {years.map((year) => (
              <span
                key={year}
                className={`thread-year${selectedYear === year ? ' active' : ''}`}
                style={{ left: `${pct(`${year}-01-01`)}%` }}
              >
                {year}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="threads-caption" aria-live="polite">
        {hovered ? (
          <>
            <strong>{formatDate(hovered.date)}</strong> · {hovered.title} — “{hovered.quote}”
          </>
        ) : (
          <span>Hover or click any illuminated node to inspect the journal entry.</span>
        )}
      </div>
    </div>
  )
}
