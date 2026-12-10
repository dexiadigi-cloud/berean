import { useEffect, useState, type ReactNode } from 'react'
import { getCachedBookByName, listTranslations, loadBookByName } from '../lib/bible'
import { findBookInCorpus, normalizeBookName } from '../lib/bookNames'
import { extractPassage } from '../lib/reference'
import type { Book, TranslationIndex } from '../types'

let translationsPromise: Promise<TranslationIndex[]> | null = null

function getTranslations(): Promise<TranslationIndex[]> {
  translationsPromise ??= listTranslations()
  return translationsPromise
}

interface Props {
  bookName: string
  reference: string
  books: Book[]
  translation?: TranslationIndex
  defaultExpanded?: boolean
  compact?: boolean
  note?: string
  badge?: ReactNode
}

export default function ScripturePassage({
  bookName,
  reference,
  books,
  translation,
  defaultExpanded = false,
  compact = false,
  note,
  badge,
}: Props) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const [fetchedBook, setFetchedBook] = useState<{ translationId: string; book: Book } | null>(null)
  const [loading, setLoading] = useState(false)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [compare, setCompare] = useState(false)
  const [secondary, setSecondary] = useState<{ id: string; book: Book } | null>(null)
  const [secondaryLoading, setSecondaryLoading] = useState(false)
  const [secondaryError, setSecondaryError] = useState<string | null>(null)

  const loadedBook = findBookInCorpus(books, bookName)
  const cachedBook = translation ? getCachedBookByName(translation, bookName) : undefined
  const localFetched =
    fetchedBook &&
    translation &&
    fetchedBook.translationId === translation.id &&
    fetchedBook.book.name.toLowerCase() === normalizeBookName(bookName).toLowerCase()
      ? fetchedBook.book
      : undefined

  const activeBook = loadedBook ?? cachedBook ?? localFetched
  const translationId = translation?.id

  useEffect(() => {
    setExpanded(defaultExpanded)
  }, [bookName, reference, defaultExpanded])

  useEffect(() => {
    if (!expanded || activeBook || !translation) {
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)
    setFetchError(null)

    loadBookByName(translation, bookName)
      .then((book) => {
        if (cancelled) return
        if (!book) {
          setFetchError(`${bookName} is not in ${translation.id.toUpperCase()}.`)
        } else {
          setFetchedBook({ translationId: translation.id, book })
        }
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setFetchError(err instanceof Error ? err.message : String(err))
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [expanded, activeBook, translation, translationId, bookName])

  const verses = activeBook ? extractPassage(activeBook, reference) : []

  async function copyPassage() {
    if (verses.length === 0) return
    const tag = translation ? ` (${translation.id.toUpperCase()})` : ''
    const header = `${bookName} ${reference}${tag}`
    const body = verses.map((v) => `${v.chapter}:${v.verse} ${v.text}`).join(' ')
    try {
      await navigator.clipboard.writeText(`${header}\n${body}`)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  }

  async function toggleCompare() {
    if (compare) {
      setCompare(false)
      return
    }
    setCompare(true)
    if (secondary?.book.name.toLowerCase() === normalizeBookName(bookName).toLowerCase()) return

    setSecondaryLoading(true)
    setSecondaryError(null)
    try {
      const list = await getTranslations()
      const kjv = list.find((t) => t.id === 'kjv')
      if (!kjv) throw new Error('KJV is not available in this build.')
      const book = await loadBookByName(kjv, bookName)
      if (!book) throw new Error(`${bookName} is not in KJV.`)
      setSecondary({ id: kjv.id, book })
    } catch (err) {
      setSecondaryError(err instanceof Error ? err.message : String(err))
    } finally {
      setSecondaryLoading(false)
    }
  }

  return (
    <div className={`passage-card${compact ? ' compact' : ''}`}>
      <div className="passage-card-head">
        <div className="passage-card-title">
          <strong>
            {bookName} {reference}
          </strong>
          {badge}
        </div>
        <div className="passage-card-actions">
          {expanded && verses.length > 0 && (
            <button
              type="button"
              className="btn-inline"
              onClick={copyPassage}
              aria-label={`Copy ${bookName} ${reference}`}
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          )}
          {expanded && verses.length > 0 && translation?.id !== 'kjv' && (
            <button type="button" className="btn-inline" onClick={toggleCompare} aria-pressed={compare}>
              {compare ? 'Hide KJV' : 'Compare KJV'}
            </button>
          )}
          {!defaultExpanded && (
            <button
              type="button"
              className="btn-inline"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
            >
              {expanded ? 'Hide text' : 'Read passage'}
            </button>
          )}
        </div>
      </div>

      {note && <p className="account-note">{note}</p>}

      {expanded && (
        <>
          {loading && !activeBook && <p className="passage-missing">Loading {bookName}…</p>}
          {fetchError && <p className="passage-missing">{fetchError}</p>}
          {activeBook && verses.length > 0 && !compare && (
            <p className="passage">
              {verses.map((verse) => (
                <span key={`${verse.chapter}:${verse.verse}`}>
                  <sup className="verse-num">
                    {verse.chapter}:{verse.verse}
                  </sup>{' '}
                  {verse.text}{' '}
                </span>
              ))}
            </p>
          )}
          {compare && (
            <>
              {secondaryLoading && <p className="passage-missing">Loading KJV…</p>}
              {secondaryError && <p className="passage-missing">{secondaryError}</p>}
              {secondary && (
                <ParallelPassage
                  primaryLabel={translation?.id.toUpperCase() ?? 'TEXT'}
                  primary={verses}
                  secondaryLabel="KJV"
                  secondary={extractPassage(secondary.book, reference)}
                />
              )}
            </>
          )}
          {!loading && !fetchError && activeBook && verses.length === 0 && (
            <p className="passage-missing">Passage verses could not be resolved in {activeBook.name}.</p>
          )}
          {!loading && !fetchError && !activeBook && !translation && (
            <p className="passage-missing">Select a translation to read this passage.</p>
          )}
        </>
      )}
    </div>
  )
}

function ParallelPassage({
  primaryLabel,
  primary,
  secondaryLabel,
  secondary,
}: {
  primaryLabel: string
  primary: { chapter: number; verse: number; text: string }[]
  secondaryLabel: string
  secondary: { chapter: number; verse: number; text: string }[]
}) {
  const rows = new Map<string, { primary?: string; secondary?: string }>()
  for (const verse of primary) {
    rows.set(`${verse.chapter}:${verse.verse}`, { primary: verse.text })
  }
  for (const verse of secondary) {
    const key = `${verse.chapter}:${verse.verse}`
    rows.set(key, { ...(rows.get(key) ?? {}), secondary: verse.text })
  }

  return (
    <div className="parallel">
      <div className="parallel-head">
        <span />
        <span>{primaryLabel}</span>
        <span>{secondaryLabel}</span>
      </div>
      {[...rows.entries()].map(([reference, row]) => (
        <div key={reference} className="parallel-row">
          <span className="parallel-ref">{reference}</span>
          <span className="parallel-cell">{row.primary ?? '—'}</span>
          <span className="parallel-cell">{row.secondary ?? '—'}</span>
        </div>
      ))}
    </div>
  )
}
