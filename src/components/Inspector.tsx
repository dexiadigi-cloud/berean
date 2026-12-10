import type { ReactNode } from 'react'
import { artUrl } from '../lib/art'
import type { AuditFinding } from '../lib/audit'
import type { Anachronism } from '../lib/canonTimeline'
import { normalizeQuote } from '../lib/chronicleCheck'
import type {
  ArtCredit,
  ArtIndex,
  Book,
  ChronicleEcho,
  ChronicleEntry,
  ForgeCheck,
  HarmonyEvent,
  TranslationIndex,
} from '../types'
import { Mark } from './Logo'
import ScripturePassage from './ScripturePassage'

export type InspectorTarget =
  | { kind: 'harmony'; event: HarmonyEvent }
  | { kind: 'chronicle-entry'; entry: ChronicleEntry; index: number; total: number; source: string; highlightQuote?: string }
  | { kind: 'chronicle-echo'; echo: ChronicleEcho; themeTitle: string }
  | { kind: 'forge-check'; check: ForgeCheck; year: number; anachronisms: Anachronism[] }
  | null

interface Props {
  lens: 'harmony' | 'chronicle' | 'forge'
  target: InspectorTarget
  books: Book[]
  translation?: TranslationIndex
  art: ArtIndex
  auditFinding?: AuditFinding
  eventPosition?: { index: number; total: number } | null
  onStepEvent?: (delta: -1 | 1) => void
  onStepChronicle?: (delta: -1 | 1) => void
  onOpenFullReader?: (index: number) => void
  onOpenLightbox: (credit: ArtCredit) => void
  onCloseMobile?: () => void
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function formatDate(iso: string): string {
  const parts = iso.split('-').map(Number)
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return iso
  const [year, month, day] = parts
  const monthLabel = MONTHS[month - 1]
  return monthLabel ? `${monthLabel} ${day}, ${year}` : iso
}

function renderHighlightedDiary(text: string, quote?: string): ReactNode {
  if (!quote) return text
  const cleanedQuote = quote.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim()
  if (!cleanedQuote) return text

  const exactIdx = text.toLowerCase().indexOf(cleanedQuote.toLowerCase())
  if (exactIdx >= 0) {
    return (
      <>
        {text.slice(0, exactIdx)}
        <mark className="quote-highlight">{text.slice(exactIdx, exactIdx + cleanedQuote.length)}</mark>
        {text.slice(exactIdx + cleanedQuote.length)}
      </>
    )
  }

  // Fallback for normalized whitespace / typographic quote differences
  const normText = normalizeQuote(text)
  const normQuote = normalizeQuote(cleanedQuote)
  const normIdx = normText.indexOf(normQuote)
  if (normIdx < 0) return text

  // Approximate character map using first/last few words
  const words = cleanedQuote.split(/\s+/).filter(Boolean)
  if (words.length >= 2) {
    const first = words[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const last = words[words.length - 1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`${first}[\\s\\S]{0,${cleanedQuote.length + 40}}${last}`, 'i')
    const m = text.match(re)
    if (m && m.index !== undefined) {
      return (
        <>
          {text.slice(0, m.index)}
          <mark className="quote-highlight">{m[0]}</mark>
          {text.slice(m.index + m[0].length)}
        </>
      )
    }
  }
  return text
}

const EMPTY_BY_LENS: Record<'harmony' | 'chronicle' | 'forge', { body: string; quote: string; cite: string }> = {
  harmony: {
    body: 'Select an event in the harmony to inspect its Gospel accounts, wider canon cross-references, and harmonization notes.',
    quote: '“Your word is a lamp to my feet and a light to my path.”',
    cite: 'Psalm 119:105 · BSB',
  },
  chronicle: {
    body: 'Click any quotation, timeline node, prayer date, or Scripture echo to read the underlying 18th-century diary entry or biblical passage.',
    quote: '“Oh that my soul were wrapt up in divine love, and my longing desires after God increased!”',
    cite: 'David Brainerd · Apr 2, 1742',
  },
  forge: {
    body: 'Select any highlighted phrase in the manuscript or any card in the canon check to read the cited Scripture passages side by side.',
    quote: '“…examined the Scriptures every day to see if these teachings were true.”',
    cite: 'Acts 17:11 · BSB',
  },
}

export default function Inspector({
  lens,
  target,
  books,
  translation,
  art,
  auditFinding,
  eventPosition,
  onStepEvent,
  onStepChronicle,
  onOpenFullReader,
  onOpenLightbox,
  onCloseMobile,
}: Props) {
  const empty = EMPTY_BY_LENS[lens]

  return (
    <div className="inspector-inner">
      <div className="inspector-header">
        <h2>Sources &amp; citations</h2>
        {onCloseMobile && (
          <button type="button" className="btn btn-ghost btn-sm mobile-close" onClick={onCloseMobile}>
            Close
          </button>
        )}
      </div>

      {!target && (
        <div className="citation-empty">
          <div className="empty-emblem" aria-hidden="true">
            <Mark size={28} />
          </div>
          <span className="ornament" aria-hidden="true">
            ✦ ❖ ✦
          </span>
          <p className="empty-note">{empty.body}</p>
          <p className="epigraph">
            {empty.quote}
            <cite>{empty.cite}</cite>
          </p>
        </div>
      )}

      {target?.kind === 'harmony' && (
        <div className="citation-detail">
          {eventPosition && onStepEvent && (
            <div className="inspector-pager">
              <span className="pager-label">
                Event {eventPosition.index + 1} of {eventPosition.total}
              </span>
              <div className="pager-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onStepEvent(-1)}
                  disabled={eventPosition.index <= 0}
                  aria-label="Previous event"
                >
                  ← Prev
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onStepEvent(1)}
                  disabled={eventPosition.index >= eventPosition.total - 1}
                  aria-label="Next event"
                >
                  Next →
                </button>
              </div>
            </div>
          )}

          <span className="inspector-eyebrow">{target.event.period}</span>
          <h3>{target.event.title}</h3>
          <p className="inspector-summary">{target.event.summary}</p>

          {art[target.event.id] && (
            <figure className="art-figure museum-frame">
              <button
                type="button"
                className="art-open"
                onClick={() => onOpenLightbox(art[target.event.id])}
                aria-label={`Enlarge ${art[target.event.id].title}`}
              >
                <img src={artUrl(art[target.event.id])} alt={art[target.event.id].title} />
                <span className="art-zoom-hint">Enlarge plate</span>
              </button>
              <figcaption>
                <strong>{art[target.event.id].title}</strong>
                {art[target.event.id].artist} · {art[target.event.id].year} · Public domain
              </figcaption>
            </figure>
          )}

          <div className="inspector-section-label">Gospel accounts</div>
          <ul className="account-list">
            {target.event.accounts.map((account) => (
              <li key={`${account.book}-${account.reference}`}>
                <ScripturePassage
                  bookName={account.book}
                  reference={account.reference}
                  books={books}
                  translation={translation}
                  defaultExpanded
                  note={account.note}
                />
              </li>
            ))}
          </ul>

          {target.event.crossRefs && target.event.crossRefs.length > 0 && (
            <div className="cross-refs">
              <h4>The wider canon</h4>
              {(['quotation', 'prophecy', 'commentary', 'echo'] as const).map((kind) => {
                const refs = target.event.crossRefs!.filter((ref) => ref.kind === kind)
                if (refs.length === 0) return null
                return (
                  <div key={kind} className="cross-ref-group">
                    <span className={`cross-ref-kind ${kind}`}>{kind}</span>
                    <ul>
                      {refs.map((ref) => (
                        <li key={`${ref.book}-${ref.reference}`}>
                          <ScripturePassage
                            bookName={ref.book}
                            reference={ref.reference}
                            books={books}
                            translation={translation}
                            compact
                            note={ref.note}
                          />
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })}
            </div>
          )}

          {target.event.harmonization && (
            <div className="harmonization">
              <h4>Harmonization</h4>
              <p>{target.event.harmonization}</p>
            </div>
          )}

          {auditFinding && (
            <div className={`audit-note ${auditFinding.verdict}`}>
              <h4>Second-pass audit · {auditFinding.verdict}</h4>
              {auditFinding.note && <p>{auditFinding.note}</p>}
              {auditFinding.correction && <p>Suggested reference: {auditFinding.correction}</p>}
            </div>
          )}
        </div>
      )}

      {target?.kind === 'chronicle-entry' && (
        <div className="citation-detail">
          <div className="inspector-pager">
            <span className="pager-label">
              Entry {target.index + 1} of {target.total}
            </span>
            {onStepChronicle && (
              <div className="pager-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onStepChronicle(-1)}
                  disabled={target.index <= 0}
                >
                  ← Prev
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onStepChronicle(1)}
                  disabled={target.index >= target.total - 1}
                >
                  Next →
                </button>
              </div>
            )}
          </div>

          <span className="inspector-eyebrow">Diary entry</span>
          <h3>{formatDate(target.entry.date)}</h3>
          <p className="inspector-submeta">{target.source}</p>

          <div className="diary-excerpt">{renderHighlightedDiary(target.entry.text, target.highlightQuote)}</div>

          {onOpenFullReader && (
            <div className="inspector-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onOpenFullReader(target.index)}
              >
                Open full reader modal
              </button>
            </div>
          )}
        </div>
      )}

      {target?.kind === 'chronicle-echo' && (
        <div className="citation-detail">
          <span className="inspector-eyebrow">Scripture echo · {target.themeTitle}</span>
          <h3>
            {target.echo.book} {target.echo.reference}
          </h3>
          {target.echo.note && <p className="inspector-summary">{target.echo.note}</p>}
          <ScripturePassage
            bookName={target.echo.book}
            reference={target.echo.reference}
            books={books}
            translation={translation}
            defaultExpanded
          />
        </div>
      )}

      {target?.kind === 'forge-check' && (
        <div className="citation-detail">
          <span className="inspector-eyebrow">Canon check · AD {target.year}</span>
          <div className="inspector-badges">
            <span className={`forge-verdict ${target.check.verdict}`}>{target.check.verdict}</span>
            <span className="voice-badge">
              {(target.check.voice ?? 'narrator') === 'character' ? 'Character speech' : 'Narrator'}
            </span>
            {target.anachronisms
              .filter((a) => a.checkId === target.check.id && a.status === 'not-yet')
              .map((item) => (
                <span key={`${item.book}-${item.reference}`} className="anachronism-badge">
                  not yet written · {item.book} (~AD {item.from})
                </span>
              ))}
          </div>

          <blockquote className="inspector-quote">“{target.check.text}”</blockquote>
          {target.check.note && <p className="inspector-summary">{target.check.note}</p>}

          {target.check.references.length > 0 ? (
            <>
              <div className="inspector-section-label">Cited Scripture</div>
              <ul className="account-list">
                {target.check.references.map((ref) => (
                  <li key={`${ref.book}-${ref.reference}`}>
                    <ScripturePassage
                      bookName={ref.book}
                      reference={ref.reference}
                      books={books}
                      translation={translation}
                      defaultExpanded
                    />
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="passage-missing">No Scripture citations — narrative or historical setting detail.</p>
          )}
        </div>
      )}
    </div>
  )
}
