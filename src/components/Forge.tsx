import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { checkAnachronisms, type Anachronism } from '../lib/canonTimeline'
import { renderCorpus } from '../lib/corpusText'
import { verifyForgeDraft } from '../lib/forgeCheck'
import { chatComplete, type ProviderConfig } from '../lib/providers'
import type { Book, CanonTimeline, ForgeCheck, ForgeDraft, ForgePass, ForgeVerdict } from '../types'

const BASE = import.meta.env.BASE_URL
const VERDICTS: ForgeVerdict[] = ['aligned', 'allusion', 'invented', 'contradiction']

const FORGE_PROMPT = `You are Berean's Forge pass: you draft one beat of a Christian historical novel from a world bible, then annotate your own prose against the canon.

You will receive the world bible, the outline, and (when available) the whole canon of Scripture.

Write the drafted beat as 3-5 paragraphs of literary prose in third person. Then return checks for every sentence or phrase that makes a claim about God, quotes Scripture, alludes to it, invents setting or characters, or risks contradicting the canon.

Each check:
- text: an EXACT substring of your prose (copy it character for character)
- verdict: aligned | allusion | invented | contradiction
- note: one sentence
- references: chapter:verse citations, only from the canon; never invent one

Do not leave a contradiction uncorrected: fix the prose instead.
Return ONLY JSON: {"paragraphs":[string],"checks":[{"text","verdict","note","references":[{"book","reference"}]}]}`

const FORGE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    paragraphs: { type: 'array', items: { type: 'string' } },
    checks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          verdict: { type: 'string', enum: ['aligned', 'allusion', 'invented', 'contradiction'] },
          note: { type: 'string' },
          references: {
            type: 'array',
            items: {
              type: 'object',
              properties: { book: { type: 'string' }, reference: { type: 'string' } },
              required: ['book', 'reference'],
            },
          },
        },
        required: ['text', 'verdict'],
      },
    },
  },
  required: ['paragraphs', 'checks'],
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

export default function Forge({ provider, books, onConnect }: Props) {
  const [pass, setPass] = useState<ForgePass | null>(null)
  const [timeline, setTimeline] = useState<CanonTimeline | null>(null)
  const [year, setYear] = useState(62)
  const [error, setError] = useState<string | null>(null)
  const [draftId, setDraftId] = useState('draft-1')
  const [beatId, setBeatId] = useState('')
  const [selectedCheck, setSelectedCheck] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [liveError, setLiveError] = useState<string | null>(null)
  const [liveCheck, setLiveCheck] = useState<{ checks: number; refs: number; ok: boolean } | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      fetch(`${BASE}data/demo/forge.json`).then((res) => (res.ok ? res.json() : null)),
      fetch(`${BASE}data/canon-timeline.json`).then((res) => (res.ok ? res.json() : null)),
    ])
      .then(([data, timelineData]: [ForgePass | null, CanonTimeline | null]) => {
        if (cancelled) return
        setPass(data)
        setTimeline(timelineData)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const sceneYear = pass?.worldBible.timeline?.year
    if (sceneYear) setYear(sceneYear)
  }, [pass])

  useEffect(() => {
    if (!pass) return
    setBeatId(
      (current) => current || pass.outline.find((beat) => beat.status === 'drafted')?.id || pass.outline[0]?.id || '',
    )
  }, [pass])

  const beatDrafts = useMemo(
    () => pass?.drafts.filter((d) => d.beatId === beatId) ?? [],
    [pass, beatId],
  )

  const draft = useMemo(
    () => beatDrafts.find((d) => d.id === draftId) ?? beatDrafts[0] ?? null,
    [beatDrafts, draftId],
  )

  const activeBeat = pass?.outline.find((beat) => beat.id === beatId)

  const anachronisms = useMemo(
    () => (timeline && draft ? checkAnachronisms(draft.checks, timeline, year) : []),
    [timeline, draft, year],
  )

  if (error) return <p className="error">{error}</p>
  if (!pass) return <p className="muted-note">Loading the forge pass…</p>

  async function runLive() {
    if (!provider || !pass) return
    setRunning(true)
    setLiveError(null)
    setLiveCheck(null)
    try {
      const canon = books.length > 0 ? renderCorpus(books) : ''
      const beat = pass.outline.find((b) => b.id === beatId)
      const worldBible = [pass.worldBible.summary, ...pass.worldBible.facts.map((fact) => `- ${fact}`)].join('\n')
      const outline = pass.outline
        .map((beat, i) => `${i + 1}. ${beat.title} - ${beat.summary} (${beat.status})`)
        .join('\n')

      const content = await chatComplete({
        config: provider,
        messages: [
          { role: 'system', content: FORGE_PROMPT },
          {
            role: 'user',
            content: `${canon ? `# The canon\n\n${canon}\n\n` : ''}# World bible\n\n${worldBible}\n\n# Outline\n\n${outline}\n\nDraft this beat: ${beat?.title ?? 'the selected beat'}.`,
          },
        ],
        jsonSchema: FORGE_SCHEMA,
      })

      const parsed = JSON.parse(extractJson(content)) as { paragraphs?: unknown; checks?: unknown }
      if (!Array.isArray(parsed.paragraphs) || parsed.paragraphs.length === 0 || !Array.isArray(parsed.checks)) {
        throw new Error('The model returned no paragraphs or checks.')
      }

      const paragraphs = parsed.paragraphs.filter(
        (paragraph): paragraph is string => typeof paragraph === 'string' && paragraph.trim().length > 0,
      )
      const checks = (parsed.checks as ForgeCheck[])
        .filter(
          (check) =>
            check &&
            typeof check.text === 'string' &&
            ['aligned', 'allusion', 'invented', 'contradiction'].includes(check.verdict),
        )
        .map((check) => ({ ...check, references: Array.isArray(check.references) ? check.references : [] }))

      const report = verifyForgeDraft({ paragraphs, checks }, books)
      setLiveCheck({ checks: report.checkedChecks, refs: report.checkedRefs, ok: report.ok })
      if (!report.ok) {
        setLiveError(
          `${report.issues.length} issue${report.issues.length === 1 ? '' : 's'} in the model output, so the previous draft was kept. ${report.issues[0]}`,
        )
        return
      }

      const candidate: ForgeDraft = {
        id: `draft-live-${Date.now()}`,
        beatId,
        label: 'Live draft',
        note: `Live · ${provider.model || provider.label}`,
        paragraphs,
        checks,
        summary: report.summary,
      }
      setPass((current) => (current ? { ...current, drafts: [...current.drafts, candidate] } : current))
      setDraftId(candidate.id)
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : String(err))
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="forge">
      <header className="forge-world">
        <span className="forge-eyebrow">World bible</span>
        <h3>{pass.worldBible.title}</h3>
        <p>{pass.worldBible.summary}</p>
        <p className="forge-sweep">
          Whole canon in context · 66 books
          {pass.corpusTokens ? ` · ~${Math.round(pass.corpusTokens / 1000)}k tokens` : ''}
        </p>
        <ul className="world-facts">
          {pass.worldBible.facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      </header>

      <div className="live-run">
        <span className="live-run-info">
          <span className={provider ? 'dot ready' : 'dot'} />
          {provider ? `Live · ${provider.model || provider.label}` : 'Demo pass · precomputed'}
          {books.length > 0 && <span className="live-run-canon">· {books.length} books in context</span>}
        </span>
        {provider ? (
          <button className="ghost small" onClick={runLive} disabled={running}>
            {running ? 'Writing…' : 'Run forge pass'}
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
            ? `Verified: ${liveCheck.checks} annotations anchored in the prose, ${liveCheck.refs} references checked.`
            : 'Verification failed - the previous draft was kept.'}
        </p>
      )}
      {liveError && <p className="error">{liveError}</p>}

      {timeline && (
        <TimelinePanel
          timeline={timeline}
          year={year}
          sceneYear={pass.worldBible.timeline?.year ?? 30}
          onYear={setYear}
          anachronisms={anachronisms}
        />
      )}

      <section>
        <h3 className="chronicle-heading">Outline</h3>
        <ol className="outline">
          {pass.outline.map((beat, i) => (
            <li key={beat.id} className={`${beat.status}${beat.id === beatId ? ' selected' : ''}`}>
              <span className="beat-number">{i + 1}</span>
              <div className="beat-body">
                <button
                  className="beat-title"
                  onClick={() => {
                    setBeatId(beat.id)
                    setDraftId('')
                    setSelectedCheck(null)
                  }}
                >
                  {beat.title}
                </button>
                <p>{beat.summary}</p>
              </div>
              <span className="beat-status">{beat.status}</span>
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h3 className="chronicle-heading">Draft</h3>
        {draft ? (
          <>
        <div className="draft-bar">
          <div className="draft-toggle" role="group" aria-label="Draft">
            {beatDrafts.map((d) => (
              <button
                key={d.id}
                className={d.id === draft.id ? 'active' : ''}
                onClick={() => {
                  setDraftId(d.id)
                  setSelectedCheck(null)
                }}
              >
                {d.label}
              </button>
            ))}
          </div>
          <span className="draft-note">{draft.note}</span>
        </div>

        <div className="forge-summary">
          {VERDICTS.map((verdict) => (
            <span key={verdict} className={`forge-count ${verdict}`}>
              <strong>{draft.summary[verdict] ?? 0}</strong>
              {verdict}
            </span>
          ))}
        </div>

        <div className="forge-scene">
          <h3>{activeBeat?.title ?? pass.title}</h3>
          {draft.paragraphs.map((paragraph, i) => (
            <p key={i}>{annotate(paragraph, draft.checks, selectedCheck, setSelectedCheck)}</p>
          ))}
        </div>
          </>
        ) : (
          <div className="empty-state">
            <h3>No draft for this beat yet</h3>
            <p>
              This beat is planned. Draft it from the world bible and the whole canon, then check it before
              it is accepted.
            </p>
            {provider ? (
              <button onClick={runLive} disabled={running}>
                {running ? 'Writing…' : `Draft "${activeBeat?.title ?? 'this beat'}"`}
              </button>
            ) : (
              <button className="ghost" onClick={onConnect}>
                Connect model
              </button>
            )}
          </div>
        )}
      </section>

      {draft && (
      <section>
        <h3 className="chronicle-heading">Canon check</h3>
        <ol className="forge-checks">
          {draft.checks.map((check) => (
            <li
              key={check.id}
              className={`forge-check ${check.verdict}${selectedCheck === check.id ? ' selected' : ''}`}
            >
              <span className={`forge-verdict ${check.verdict}`}>{check.verdict}</span>
              {anachronisms
                .filter((item) => item.checkId === check.id && item.status === 'not-yet')
                .map((item) => (
                  <span key={`${item.book}-${item.reference}`} className="anachronism-badge">
                    not yet written · {item.book}
                  </span>
                ))}
              <blockquote>{check.text}</blockquote>
              {check.note && <p>{check.note}</p>}
              {check.references.length > 0 && (
                <div className="refs">
                  {check.references.map((reference) => (
                    <span key={`${reference.book}-${reference.reference}`} className="ref">
                      {reference.book} {reference.reference}
                    </span>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ol>
      </section>
      )}

      <p className="pass-meta">
        {pass.generatedBy} · world bible and whole canon in one context
        {pass.corpusTokens ? ` · ~${Math.round(pass.corpusTokens / 1000)}k tokens` : ''}
      </p>
    </div>
  )
}

function annotate(
  paragraph: string,
  checks: ForgeCheck[],
  selectedId: string | null,
  onSelect: (id: string) => void,
): ReactNode[] {
  const matches = checks
    .map((check) => ({ check, index: paragraph.indexOf(check.text) }))
    .filter((match) => match.index >= 0)
    .sort((a, b) => a.index - b.index)

  const nodes: ReactNode[] = []
  let cursor = 0
  for (const { check, index } of matches) {
    if (index < cursor) continue
    if (index > cursor) nodes.push(paragraph.slice(cursor, index))
    nodes.push(
      <mark
        key={check.id}
        className={`${check.verdict}${selectedId === check.id ? ' selected' : ''}`}
        title={check.note}
        onClick={() => onSelect(check.id)}
      >
        {check.text}
      </mark>,
    )
    cursor = index + check.text.length
  }
  if (cursor < paragraph.length) nodes.push(paragraph.slice(cursor))
  return nodes
}

function TimelinePanel({
  timeline,
  year,
  sceneYear,
  onYear,
  anachronisms,
}: {
  timeline: CanonTimeline
  year: number
  sceneYear: number
  onYear: (year: number) => void
  anachronisms: Anachronism[]
}) {
  const books = Object.entries(timeline.books).sort(
    (a, b) => a[1].from - b[1].from || a[0].localeCompare(b[0]),
  )
  const available = books.filter(([, window]) => window.from <= year).length
  const future = books.length - available
  const formatYear = (value: number) => (value <= 0 ? `${1 - value} BC` : `AD ${value}`)
  const yearLabel = formatYear(year)
  const minYear = Math.min(30, sceneYear)
  const maxYear = Math.max(100, sceneYear)
  const notYet = anachronisms.filter((item) => item.status === 'not-yet')
  const notYetBooks = notYet.map((item) => item.book).filter((book, i, all) => all.indexOf(book) === i)

  return (
    <section className="timeline-panel">
      <div className="timeline-head">
        <h3>Timeline</h3>
        <span className="timeline-year">{yearLabel}</span>
      </div>
      <input
        className="timeline-slider"
        type="range"
        min={minYear}
        max={maxYear}
        value={year}
        onChange={(e) => onYear(Number(e.target.value))}
        aria-label="Scene year"
      />
      <p className="timeline-summary">
        {available} of {books.length} New Testament books exist by {yearLabel}
        {future > 0 ? ` - ${future} not yet written` : ''}. Characters may quote the Hebrew Scriptures;
        the narrator may echo anything.
      </p>
      {anachronisms.length > 0 && (
        <p className={`timeline-conflicts${notYet.length > 0 ? ' bad' : ''}`}>
          Character citations: {anachronisms.length - notYet.length} available · {notYet.length} not yet
          written{notYetBooks.length > 0 ? ` (${notYetBooks.join(', ')})` : ''}
        </p>
      )}
      <div className="timeline-events">
        {timeline.events.map((event) => (
          <span key={event.id} className={`timeline-event${year >= event.from ? ' past' : ''}`}>
            {event.label} · {event.from}
          </span>
        ))}
      </div>
      <div className="timeline-books">
        {books.map(([name, window]) => {
          const exists = window.from <= year
          return (
            <span
              key={name}
              className={`timeline-book${exists ? ' available' : ' future'}`}
              title={`${name} · ${window.from}-${window.to}${exists ? '' : ' (not yet written)'}`}
            >
              {name}
            </span>
          )
        })}
      </div>
      <p className="timeline-note">{timeline.note}</p>
      {timeline.sources && timeline.sources.length > 0 && (
        <details className="timeline-basis">
          <summary>Dating basis</summary>
          <ul>
            {timeline.sources.map((source) => (
              <li key={source}>{source}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
