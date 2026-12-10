import { useEffect, useMemo, useRef, useState } from 'react'
import { verifyChronicle } from '../lib/chronicleCheck'
import { renderCorpus } from '../lib/corpusText'
import { chatComplete, type ProviderConfig } from '../lib/providers'
import { useDialogFocus } from '../lib/useDialogFocus'
import type { Book, ChronicleCorpus, ChroniclePass, ChroniclePrayer, ChronicleTheme } from '../types'

const BASE = import.meta.env.BASE_URL
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function formatDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  return `${MONTHS[month - 1]} ${day}, ${year}`
}

function dayValue(iso: string): number {
  const [year, month, day] = iso.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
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

function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (fenced) return fenced[1].trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  return start >= 0 && end > start ? text.slice(start, end + 1) : text
}

interface Props {
  provider: ProviderConfig | null
  books: Book[]
  onConnect: () => void
}

export default function Chronicle({ provider, books, onConnect }: Props) {
  const [corpus, setCorpus] = useState<ChronicleCorpus | null>(null)
  const [pass, setPass] = useState<ChroniclePass | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [readerIndex, setReaderIndex] = useState<number | null>(null)
  const readerRef = useRef<HTMLDivElement>(null)
  useDialogFocus(readerIndex !== null, readerRef)
  const [running, setRunning] = useState(false)
  const [liveError, setLiveError] = useState<string | null>(null)
  const [liveCheck, setLiveCheck] = useState<{ checked: number; ok: boolean } | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      fetch(`${BASE}data/chronicle/entries.json`).then((r) => (r.ok ? r.json() : null)),
      fetch(`${BASE}data/demo/chronicle.json`).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([c, p]: [ChronicleCorpus | null, ChroniclePass | null]) => {
        if (cancelled) return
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

  useEffect(() => {
    if (readerIndex === null || !corpus) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setReaderIndex(null)
      else if (event.key === 'ArrowRight')
        setReaderIndex((i) => (i === null ? null : Math.min(corpus!.entries.length - 1, i + 1)))
      else if (event.key === 'ArrowLeft') setReaderIndex((i) => (i === null ? null : Math.max(0, i - 1)))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [readerIndex, corpus])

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

  function openReader(date: string) {
    if (!corpus) return
    const index = corpus.entries.findIndex((entry) => entry.date === date)
    if (index >= 0) setReaderIndex(index)
  }

  async function runLive() {
    if (!provider || !corpus) return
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
      setLiveError(err instanceof Error ? err.message : String(err))
    } finally {
      setRunning(false)
    }
  }

  if (error) return <p className="error">{error}</p>
  if (!corpus) return <p className="muted-note">Loading the journal corpus…</p>

  return (
    <div className="chronicle">
      <header className="chronicle-source">
        <div>
          <h3>{corpus.source}</h3>
          <p>
            {corpus.author} · edited by {corpus.editor} · {corpus.license.toLowerCase()}
          </p>
        </div>
        <div className="chronicle-stats">
          <span>
            <strong>{corpus.entries.length}</strong> entries
          </span>
          <span>
            <strong>
              {corpus.entries[0].date.slice(0, 4)}–{corpus.entries.at(-1)!.date.slice(0, 4)}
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
        {provider ? (
          <button className="ghost small" onClick={runLive} disabled={running}>
            {running ? 'Reading the archive…' : 'Run chronicle pass'}
          </button>
        ) : (
          <button className="ghost small" onClick={onConnect}>
            Connect model
          </button>
        )}
      </div>

      {liveCheck && (
        <p className={`live-check ${liveCheck.ok ? 'ok' : 'bad'}`}>
          {liveCheck.ok
            ? `Verified: every quoted line was found in the diary (${liveCheck.checked} checked).`
            : `Verification failed (${liveCheck.checked} checked) - the previous pass was kept.`}
        </p>
      )}
      {liveError && <p className="error">{liveError}</p>}

      <div className="year-strip" aria-label="Entries per year">
        {years.map(([year, count]) => (
          <div key={year} className="year-bar">
            <span className="year-count">{count}</span>
            <span className="year-track">
              <span className="year-fill" style={{ height: `${(count / maxYear) * 100}%` }} />
            </span>
            <span className="year-label">{year}</span>
          </div>
        ))}
      </div>

      {pass ? (
        <>
          <p className="pass-meta">
            {pass.generatedBy} · one long-context pass ·{' '}
            {pass.corpusTokens ? `~${Math.round(pass.corpusTokens / 1000)}k tokens in context` : ''}
          </p>

          <section>
            <h3 className="chronicle-heading">Theme threads</h3>
            <ThemeThreads themes={pass.themes} from={pass.range.from} to={pass.range.to} />
          </section>

          <section>
            <h3 className="chronicle-heading">Theme arcs</h3>
            <div className="theme-list">
              {pass.themes.map((theme) => (
                <ThemeCard key={theme.id} theme={theme} onOpen={openReader} />
              ))}
            </div>
          </section>

          <section>
            <h3 className="chronicle-heading">Answered-prayer ledger</h3>
            <div className="prayer-list">
              {pass.prayers.map((prayer) => (
                <PrayerRow key={prayer.id} prayer={prayer} onOpen={openReader} />
              ))}
            </div>
          </section>

          <section>
            <h3 className="chronicle-heading">Year by year</h3>
            <div className="year-cards">
              {yearCards.map((card) => (
                <article key={card.year} className="year-card">
                  <header>
                    <strong>{card.year}</strong>
                    <span>{card.count} entries</span>
                  </header>
                  {card.themes.length > 0 && <p>{card.themes.join(' · ')}</p>}
                </article>
              ))}
            </div>
          </section>
        </>
      ) : (
        <p className="muted-note">The precomputed chronicle pass will appear here.</p>
      )}

      {readerEntry && corpus && (
        <div className="reader-backdrop" onClick={() => setReaderIndex(null)}>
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
              <button className="ghost small" onClick={() => setReaderIndex(null)}>
                Close
              </button>
            </header>
            <div className="reader-text">{readerEntry.text}</div>
            <footer className="reader-nav">
              <button
                className="ghost small"
                onClick={() => setReaderIndex((i) => Math.max(0, (i ?? 0) - 1))}
                disabled={readerIndex === 0}
              >
                ← Previous
              </button>
              <span>
                {(readerIndex ?? 0) + 1} / {corpus.entries.length}
              </span>
              <button
                className="ghost small"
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

function ThemeCard({ theme, onOpen }: { theme: ChronicleTheme; onOpen: (date: string) => void }) {
  return (
    <article className="theme-card">
      <header>
        <h4>{theme.title}</h4>
        <span className="theme-span">
          {formatDate(theme.from)} – {formatDate(theme.to)}
        </span>
      </header>
      <p className="theme-summary">{theme.summary}</p>
      <ol className="theme-points">
        {theme.points.map((point) => (
          <li key={`${point.date}-${point.quote}`}>
            <span className="point-date">{formatDate(point.date)}</span>
            <button className="point-quote" onClick={() => onOpen(point.date)}>
              <q>{point.quote}</q>
            </button>
          </li>
        ))}
      </ol>
      {theme.echoes && theme.echoes.length > 0 && (
        <div className="theme-echoes">
          <span className="echo-label">Scripture echoes</span>
          <div className="echo-list">
            {theme.echoes.map((echo) => (
              <span key={`${echo.book}-${echo.reference}`} className="echo" title={echo.note ?? ''}>
                {echo.book} {echo.reference}
              </span>
            ))}
          </div>
        </div>
      )}
    </article>
  )
}

function PrayerRow({ prayer, onOpen }: { prayer: ChroniclePrayer; onOpen: (date: string) => void }) {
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
            className="prayer-entry"
            title={entry.quote}
            onClick={() => onOpen(entry.date)}
          >
            {formatDate(entry.date)}
          </button>
        ))}
      </div>
    </article>
  )
}

function ThemeThreads({ themes, from, to }: { themes: ChronicleTheme[]; from: string; to: string }) {
  const min = dayValue(from)
  const max = dayValue(to)
  const span = max - min || 1
  const left = 168
  const right = 624
  const x = (iso: string) => left + ((dayValue(iso) - min) / span) * (right - left)
  const height = 18 + themes.length * 32
  const years: string[] = []
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year++) years.push(String(year))

  return (
    <svg
      className="threads"
      viewBox={`0 0 640 ${height + 22}`}
      role="img"
      aria-label="Theme threads across the diary's years"
    >
      {years.map((year) => {
        const tick = Math.min(right, Math.max(left, x(`${year}-01-01`)))
        return (
          <g key={year}>
            <line x1={tick} x2={tick} y1={10} y2={height} stroke="#2c2519" strokeWidth="1" />
            <text x={tick} y={height + 16} fontSize="9" fill="#8f8471" textAnchor="middle">
              {year}
            </text>
          </g>
        )
      })}
      {themes.map((theme, i) => {
        const y = 20 + i * 32
        return (
          <g key={theme.id}>
            <text x="0" y={y + 4} fontSize="10" fill="#a2947c">
              {theme.title}
            </text>
            <line
              x1={x(theme.from)}
              x2={x(theme.to)}
              y1={y}
              y2={y}
              stroke="#c9a15c"
              strokeOpacity="0.32"
              strokeWidth="1.5"
            />
            {theme.points.map((point) => (
              <circle key={`${point.date}-${point.quote}`} cx={x(point.date)} cy={y} r="3" fill="#c9a15c" />
            ))}
          </g>
        )
      })}
    </svg>
  )
}
