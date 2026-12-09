import { useEffect, useState } from 'react'
import type { ForgePass, ForgeVerdict } from '../types'

const BASE = import.meta.env.BASE_URL
const VERDICTS: ForgeVerdict[] = ['aligned', 'allusion', 'invented', 'contradiction']

export default function Forge() {
  const [pass, setPass] = useState<ForgePass | null>(null)
  const [error, setError] = useState<string | null>(null)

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

  if (error) return <p className="error">{error}</p>
  if (!pass) return <p className="muted-note">Loading the forge pass…</p>

  return (
    <div className="forge">
      <header className="forge-world">
        <span className="forge-eyebrow">World bible</span>
        <h3>{pass.worldBible.title}</h3>
        <p>{pass.worldBible.summary}</p>
        <ul className="world-facts">
          {pass.worldBible.facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      </header>

      <div className="forge-summary">
        {VERDICTS.map((verdict) => (
          <span key={verdict} className={`forge-count ${verdict}`}>
            <strong>{pass.summary[verdict] ?? 0}</strong>
            {verdict}
          </span>
        ))}
      </div>

      <section className="forge-scene">
        <h3>{pass.scene.title}</h3>
        {pass.scene.paragraphs.map((paragraph, i) => (
          <p key={i}>{paragraph}</p>
        ))}
      </section>

      {pass.revision && (
        <section className="forge-revision">
          <h4>Accepted revision</h4>
          <p className="revision-original">
            <s>{pass.revision.original}</s>
          </p>
          <p className="revision-corrected">{pass.revision.corrected}</p>
          <p className="revision-reason">{pass.revision.reason}</p>
        </section>
      )}

      <section>
        <h3 className="chronicle-heading">Canon check</h3>
        <ol className="forge-checks">
          {pass.checks.map((check) => (
            <li key={check.id} className={`forge-check ${check.verdict}`}>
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
