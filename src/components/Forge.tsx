import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { checkAnachronisms, type Anachronism } from '../lib/canonTimeline'
import { renderCorpus } from '../lib/corpusText'
import { download, exportJson, forgeMarkdown } from '../lib/export'
import { verifyForgeDraft } from '../lib/forgeCheck'
import { extractJson } from '../lib/json'
import { chatComplete, type ProviderConfig } from '../lib/providers'
import ExportBar from './ExportBar'
import type { Book, CanonTimeline, ForgeCheck, ForgeDraft, ForgePass, ForgeVerdict } from '../types'

const BASE = import.meta.env.BASE_URL
const VERDICTS: ForgeVerdict[] = ['aligned', 'allusion', 'invented', 'contradiction']

const FORGE_PROMPT = `You are Berean's Forge pass: you draft one beat of a Christian historical novel from a world bible, then annotate your own prose against the canon.

You will receive the world bible, the outline, and (when available) the whole canon of Scripture.

Write the drafted beat as 3-5 paragraphs of literary prose in third person. Then return checks for every sentence or phrase that makes a claim about God, quotes Scripture, alludes to it, invents setting or characters, or risks contradicting the canon.

Each check:
- text: an EXACT substring of your prose (copy it character for character)
- verdict: aligned | allusion | invented | contradiction
- voice: narrator | character
- note: one sentence
- references: chapter:verse citations, only from the canon; never invent one

Do not leave a contradiction uncorrected: fix the prose instead.
Return ONLY JSON: {"paragraphs":[string],"checks":[{"text","verdict","voice","note","references":[{"book","reference"}]}]}`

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
          voice: { type: 'string', enum: ['narrator', 'character'] },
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

interface Props {
  provider: ProviderConfig | null
  books: Book[]
  selectedCheck: string | null
  onConnect: () => void
  onSelectCheck: (
    check: ForgeCheck | null,
    meta: { year: number; anachronisms: Anachronism[] },
  ) => void
}

export default function Forge({ provider, books, selectedCheck, onConnect, onSelectCheck }: Props) {
  const [pass, setPass] = useState<ForgePass | null>(null)
  const [timeline, setTimeline] = useState<CanonTimeline | null>(null)
  const [year, setYear] = useState(62)
  const [editText, setEditText] = useState('')
  const [editError, setEditError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [draftId, setDraftId] = useState('draft-1')
  const [beatId, setBeatId] = useState('')
  const [verdictFilter, setVerdictFilter] = useState<ForgeVerdict | 'all'>('all')
  const [running, setRunning] = useState(false)
  const [liveError, setLiveError] = useState<string | null>(null)
  const [liveCheck, setLiveCheck] = useState<{ checks: number; refs: number; ok: boolean } | null>(null)
  const sceneRef = useRef<HTMLDivElement>(null)
  const checksRef = useRef<HTMLOListElement>(null)
  const abortRef = useRef<AbortController | null>(null)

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

  useEffect(() => () => abortRef.current?.abort(), [])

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

  const consultedBooks = useMemo(() => {
    const names = new Set<string>()
    for (const check of draft?.checks ?? []) {
      for (const reference of check.references) names.add(reference.book)
    }
    return [...names].sort()
  }, [draft])

  const filteredChecks = useMemo(() => {
    if (!draft) return []
    return verdictFilter === 'all'
      ? draft.checks
      : draft.checks.filter((check) => check.verdict === verdictFilter)
  }, [draft, verdictFilter])

  const prevTimelineSyncRef = useRef<{ year: number; draftId?: string } | null>(null)

  // Keep inspector year & anachronism alerts synced only when the timeline year or draft changes
  useEffect(() => {
    const prev = prevTimelineSyncRef.current
    prevTimelineSyncRef.current = { year, draftId: draft?.id }
    if (!prev || (prev.year === year && prev.draftId === draft?.id)) return
    if (!selectedCheck || !draft) return
    const current = draft.checks.find((c) => c.id === selectedCheck)
    if (current) onSelectCheck(current, { year, anachronisms })
  }, [year, anachronisms, selectedCheck, draft, onSelectCheck])

  function chooseCheck(check: ForgeCheck, scrollTarget: 'scene' | 'list') {
    onSelectCheck(check, { year, anachronisms })
    const container = scrollTarget === 'scene' ? sceneRef.current : checksRef.current
    const el = container?.querySelector<HTMLElement>(`[data-check-id="${CSS.escape(check.id)}"]`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  if (error) return <p className="error">{error}</p>
  if (!pass) return <p className="muted-note">Loading the forge pass…</p>

  function applyWorldBible() {
    const lines = editText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
    const facts = lines.filter((line) => line.startsWith('-')).map((line) => line.slice(1).trim())
    const summary = lines.filter((line) => !line.startsWith('-')).join(' ')

    if (!summary) {
      setEditError('Add a summary line first.')
      return
    }

    setPass((current) =>
      current ? { ...current, worldBible: { ...current.worldBible, summary, facts } } : current,
    )
    setEditError(null)
  }

  async function runLive() {
    if (!provider || !pass) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setRunning(true)
    setLiveError(null)
    setLiveCheck(null)
    try {
      const canon = books.length > 0 ? renderCorpus(books) : ''
      const beat = pass.outline.find((b) => b.id === beatId)
      const worldBible = [pass.worldBible.summary, ...pass.worldBible.facts.map((fact) => `- ${fact}`)].join('\n')
      const outline = pass.outline
        .map((b, i) => `${i + 1}. ${b.title} - ${b.summary} (${b.status})`)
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
        signal: controller.signal,
      })

      const parsed = JSON.parse(extractJson(content)) as { paragraphs?: unknown; checks?: unknown }
      if (!Array.isArray(parsed.paragraphs) || parsed.paragraphs.length === 0 || !Array.isArray(parsed.checks)) {
        throw new Error('The model returned no paragraphs or checks.')
      }

      const paragraphs = parsed.paragraphs.filter(
        (paragraph): paragraph is string => typeof paragraph === 'string' && paragraph.trim().length > 0,
      )
      const stamp = Date.now()
      const checks: ForgeCheck[] = (parsed.checks as Partial<ForgeCheck>[])
        .filter(
          (check): check is Partial<ForgeCheck> & { text: string; verdict: ForgeVerdict } =>
            Boolean(check) &&
            typeof check.text === 'string' &&
            ['aligned', 'allusion', 'invented', 'contradiction'].includes(check.verdict ?? ''),
        )
        .map((check, i) => ({
          id: check.id && check.id.trim() ? check.id : `live-check-${stamp}-${i}`,
          text: check.text,
          verdict: check.verdict,
          voice: check.voice === 'character' || check.voice === 'narrator' ? check.voice : undefined,
          note: check.note,
          references: Array.isArray(check.references) ? check.references : [],
        }))

      const report = verifyForgeDraft({ paragraphs, checks }, books)
      setLiveCheck({ checks: report.checkedChecks, refs: report.checkedRefs, ok: report.ok })
      if (!report.ok) {
        setLiveError(
          `${report.issues.length} issue${report.issues.length === 1 ? '' : 's'} in the model output, so the previous draft was kept. ${report.issues[0]}`,
        )
        return
      }

      const candidate: ForgeDraft = {
        id: `draft-live-${stamp}`,
        beatId,
        label: 'Live draft',
        note: `Live · ${provider.model || provider.label}`,
        paragraphs,
        checks,
        summary: report.summary,
      }
      setPass((current) => (current ? { ...current, drafts: [...current.drafts, candidate] } : current))
      setDraftId(candidate.id)
      onSelectCheck(null, { year, anachronisms })
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setLiveError(err instanceof Error ? err.message : String(err))
    } finally {
      setRunning(false)
    }
  }

  const prevDraft = beatDrafts.length >= 2 ? beatDrafts[0] : null
  const resolvedContradictions =
    prevDraft &&
    draft &&
    draft.id !== prevDraft.id &&
    (prevDraft.summary.contradiction ?? 0) > (draft.summary.contradiction ?? 0)

  return (
    <div className="forge">
      <header className="forge-world">
        <span className="forge-eyebrow">World bible</span>
        <h3>{pass.worldBible.title}</h3>
        <p>{pass.worldBible.summary}</p>
        <p className="forge-sweep">
          Whole canon in context · 66 books
          {pass.corpusTokens ? ` · ~${Math.round(pass.corpusTokens / 1000)}k tokens` : ''}
          {consultedBooks.length > 0 ? ` · ${consultedBooks.length} books consulted in this draft` : ''}
        </p>
        <ul className="world-facts">
          {pass.worldBible.facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
        <details
          className="forge-edit"
          onToggle={(event) => {
            if ((event.target as HTMLDetailsElement).open) {
              setEditText(
                `${pass.worldBible.summary}\n\n${pass.worldBible.facts.map((fact) => `- ${fact}`).join('\n')}`,
              )
              setEditError(null)
            }
          }}
        >
          <summary>Edit world bible</summary>
          <textarea
            rows={6}
            value={editText}
            onChange={(event) => setEditText(event.target.value)}
            aria-label="World bible summary and facts"
          />
          <div className="import-actions">
            <button type="button" className="btn btn-subtle btn-sm" onClick={applyWorldBible}>
              Apply
            </button>
            <span>Summary first, then one fact per line starting with "-".</span>
          </div>
          {editError && <p className="error">{editError}</p>}
        </details>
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
              {running ? 'Writing…' : 'Run forge pass'}
            </button>
          ) : (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onConnect}>
              Connect model
            </button>
          )}
        </div>
      </div>

      {liveCheck && (
        <p className={`live-check ${liveCheck.ok ? 'ok' : 'bad'}`}>
          {liveCheck.ok
            ? `Verified: ${liveCheck.checks} annotations anchored in the prose, ${liveCheck.refs} references checked.`
            : 'Verification failed — the previous draft was kept.'}
        </p>
      )}
      {liveError && <p className="error">{liveError}</p>}

      {timeline && (
        <TimelinePanel
          timeline={timeline}
          year={year}
          sceneYear={pass.worldBible.timeline?.year ?? 62}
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
                  type="button"
                  className="beat-title"
                  onClick={() => {
                    setBeatId(beat.id)
                    setDraftId('')
                    setVerdictFilter('all')
                    onSelectCheck(null, { year, anachronisms })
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
                    type="button"
                    className={d.id === draft.id ? 'active' : ''}
                    onClick={() => {
                      setDraftId(d.id)
                      setVerdictFilter('all')
                      onSelectCheck(null, { year, anachronisms })
                    }}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
              <span className="draft-note">{draft.note}</span>
              {resolvedContradictions && (
                <span className="resolved-badge">
                  Contradiction resolved ({prevDraft.summary.contradiction} → {draft.summary.contradiction})
                </span>
              )}
            </div>

            <div className="forge-summary" role="group" aria-label="Filter canon checks by verdict">
              <button
                type="button"
                className={`forge-count all${verdictFilter === 'all' ? ' active' : ''}`}
                onClick={() => setVerdictFilter('all')}
              >
                <strong>{draft.checks.length}</strong>
                all
              </button>
              {VERDICTS.map((verdict) => (
                <button
                  key={verdict}
                  type="button"
                  className={`forge-count ${verdict}${verdictFilter === verdict ? ' active' : ''}`}
                  onClick={() => setVerdictFilter((cur) => (cur === verdict ? 'all' : verdict))}
                >
                  <strong>{draft.summary[verdict] ?? 0}</strong>
                  {verdict}
                </button>
              ))}
            </div>

            <div className="forge-scene" ref={sceneRef}>
              <h3>{activeBeat?.title ?? pass.title}</h3>
              {draft.paragraphs.map((paragraph, i) => (
                <p key={i}>
                  {annotate(paragraph, draft.checks, selectedCheck, (check) => chooseCheck(check, 'list'))}
                </p>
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
              <button type="button" className="btn btn-primary" onClick={runLive} disabled={running}>
                {running ? 'Writing…' : `Draft "${activeBeat?.title ?? 'this beat'}"`}
              </button>
            ) : (
              <button type="button" className="btn btn-ghost" onClick={onConnect}>
                Connect model
              </button>
            )}
          </div>
        )}
      </section>

      {draft && (
        <section>
          <h3 className="chronicle-heading">
            Canon check {verdictFilter !== 'all' ? `· ${verdictFilter}` : ''}
          </h3>
          {consultedBooks.length > 0 && (
            <div className="consulted-books">
              <span className="consulted-label">Canon consulted</span>
              {consultedBooks.map((name) => (
                <span key={name} className="ref">
                  {name}
                </span>
              ))}
            </div>
          )}
          <ol className="forge-checks" ref={checksRef}>
            {filteredChecks.map((check) => (
              <li key={check.id} data-check-id={check.id}>
                <button
                  type="button"
                  className={`forge-check ${check.verdict}${selectedCheck === check.id ? ' selected' : ''}`}
                  onClick={() => chooseCheck(check, 'scene')}
                >
                  <div className="forge-check-head">
                    <span className={`forge-verdict ${check.verdict}`}>{check.verdict}</span>
                    {anachronisms
                      .filter((item) => item.checkId === check.id && item.status === 'not-yet')
                      .map((item) => (
                        <span key={`${item.book}-${item.reference}`} className="anachronism-badge">
                          not yet written · {item.book}
                        </span>
                      ))}
                  </div>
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
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}

      {draft && (
        <ExportBar
          onMarkdown={() => download('berean-forge.md', forgeMarkdown(pass, draft))}
          onJson={() =>
            exportJson(
              'berean-forge.json',
              {
                kind: 'forge',
                source: pass.worldBible.title,
                model: pass.generatedBy,
                generatedAt: pass.generatedAt,
                extra: { draft: draft.label },
              },
              { worldBible: pass.worldBible, outline: pass.outline, draft },
            )
          }
        />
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
  onSelect: (check: ForgeCheck) => void,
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
        data-check-id={check.id}
        role="button"
        tabIndex={0}
        aria-pressed={selectedId === check.id}
        className={`${check.verdict}${selectedId === check.id ? ' selected' : ''}`}
        title={check.note}
        onClick={() => onSelect(check)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onSelect(check)
          }
        }}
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
        <div>
          <h3>Canon timeline</h3>
        </div>
        <div className="timeline-head-right">
          {year !== sceneYear && (
            <button type="button" className="btn-inline" onClick={() => onYear(sceneYear)}>
              Reset to {formatYear(sceneYear)}
            </button>
          )}
          <span className="timeline-year">{yearLabel}</span>
        </div>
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
        {future > 0 ? ` — ${future} not yet written` : ''}. Characters may quote the Hebrew Scriptures;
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
          <button
            key={event.id}
            type="button"
            className={`timeline-event${year >= event.from ? ' past' : ''}`}
            onClick={() => onYear(Math.max(minYear, Math.min(maxYear, event.from)))}
            title={`Jump to ${formatYear(event.from)}`}
          >
            {event.label} · {event.from}
          </button>
        ))}
      </div>
      <div className="timeline-books">
        {books.map(([name, window]) => {
          const exists = window.from <= year
          return (
            <span
              key={name}
              className={`timeline-book${exists ? ' available' : ' future'}`}
              title={`${name} · AD ${window.from}–${window.to}${exists ? '' : ' (not yet written)'}`}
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
