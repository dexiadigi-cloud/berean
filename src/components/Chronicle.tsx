import { useEffect, useMemo, useRef, useState } from 'react'
import { useDialogFocus } from '../lib/useDialogFocus'
import type { ChronicleCorpus, ChroniclePass, ChroniclePrayer, ChronicleTheme } from '../types'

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

export default function Chronicle() {
  const [corpus, setCorpus] = useState<ChronicleCorpus | null>(null)
  const [pass, setPass] = useState<ChroniclePass | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [readerIndex, setReaderIndex] = useState<number | null>(null)
  const readerRef = useRef<HTMLDivElement>(null)
  useDialogFocus(readerIndex !== null, readerRef)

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
