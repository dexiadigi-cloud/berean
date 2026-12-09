import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ForgeCheck, ForgePass, ForgeVerdict } from '../types'

const BASE = import.meta.env.BASE_URL
const VERDICTS: ForgeVerdict[] = ['aligned', 'allusion', 'invented', 'contradiction']

export default function Forge() {
  const [pass, setPass] = useState<ForgePass | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [draftId, setDraftId] = useState('draft-1')
  const [selectedCheck, setSelectedCheck] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch(`${BASE}data/demo/forge.json`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ForgePass | null) => {
        if (!cancelled) setPass(data)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const draft = useMemo(
    () => pass?.drafts.find((d) => d.id === draftId) ?? pass?.drafts[0] ?? null,
    [pass, draftId],
  )

  if (error) return <p className="error">{error}</p>
  if (!pass || !draft) return <p className="muted-note">Loading the forge pass…</p>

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

      <section>
        <h3 className="chronicle-heading">Outline</h3>
        <ol className="outline">
          {pass.outline.map((beat, i) => (
            <li key={beat.id} className={beat.status}>
              <span className="beat-number">{i + 1}</span>
              <div className="beat-body">
                <h4>{beat.title}</h4>
                <p>{beat.summary}</p>
              </div>
              <span className="beat-status">{beat.status}</span>
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h3 className="chronicle-heading">Draft</h3>
        <div className="draft-bar">
          <div className="draft-toggle" role="group" aria-label="Draft">
            {pass.drafts.map((d) => (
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
          <h3>{pass.title}</h3>
          {draft.paragraphs.map((paragraph, i) => (
            <p key={i}>{annotate(paragraph, draft.checks, selectedCheck, setSelectedCheck)}</p>
          ))}
        </div>
      </section>

      <section>
        <h3 className="chronicle-heading">Canon check</h3>
        <ol className="forge-checks">
          {draft.checks.map((check) => (
            <li
              key={check.id}
              className={`forge-check ${check.verdict}${selectedCheck === check.id ? ' selected' : ''}`}
            >
              <span className={`forge-verdict ${check.verdict}`}>{check.verdict}</span>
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
