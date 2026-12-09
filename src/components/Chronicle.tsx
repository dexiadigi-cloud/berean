import { useEffect, useMemo, useState } from 'react'
import type { ChronicleCorpus, ChroniclePass, ChroniclePrayer, ChronicleTheme } from '../types'

const BASE = import.meta.env.BASE_URL
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function formatDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  return `${MONTHS[month - 1]} ${day}, ${year}`
}

export default function Chronicle() {
  const [corpus, setCorpus] = useState<ChronicleCorpus | null>(null)
  const [pass, setPass] = useState<ChroniclePass | null>(null)
  const [error, setError] = useState<string | null>(null)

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

  const years = useMemo(() => {
    if (!corpus) return []
    const counts = new Map<string, number>()
    for (const entry of corpus.entries) {
      const year = entry.date.slice(0, 4)
      counts.set(year, (counts.get(year) ?? 0) + 1)
    }
    return [...counts.entries()]
  }, [corpus])

  const maxYear = Math.max(1, ...years.map(([, count]) => count))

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
            <h3 className="chronicle-heading">Theme arcs</h3>
            <div className="theme-list">
              {pass.themes.map((theme) => (
                <ThemeCard key={theme.id} theme={theme} />
              ))}
            </div>
          </section>

          <section>
            <h3 className="chronicle-heading">Answered-prayer ledger</h3>
            <div className="prayer-list">
              {pass.prayers.map((prayer) => (
                <PrayerRow key={prayer.id} prayer={prayer} />
              ))}
            </div>
          </section>
        </>
      ) : (
        <p className="muted-note">The precomputed chronicle pass will appear here.</p>
      )}
    </div>
  )
}

function ThemeCard({ theme }: { theme: ChronicleTheme }) {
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
            <q>{point.quote}</q>
          </li>
        ))}
      </ol>
    </article>
  )
}

function PrayerRow({ prayer }: { prayer: ChroniclePrayer }) {
  return (
    <article className="prayer-row">
      <div className="prayer-head">
        <h4>{prayer.request}</h4>
        <span className={`prayer-status ${prayer.status}`}>{prayer.status.replace('-', ' ')}</span>
      </div>
      <p>{prayer.summary}</p>
      <div className="prayer-entries">
        {prayer.entries.map((entry) => (
          <span key={`${entry.date}-${entry.quote}`} className="prayer-entry" title={entry.quote}>
            {formatDate(entry.date)}
          </span>
        ))}
      </div>
    </article>
  )
}
