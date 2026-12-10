import { useEffect, useState, type ReactNode } from 'react'
import { getCachedBookByName, loadBookByName } from '../lib/bible'
import { findBookInCorpus, normalizeBookName } from '../lib/bookNames'
import { extractPassage } from '../lib/reference'
import type { Book, TranslationIndex } from '../types'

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
          {activeBook && verses.length > 0 && (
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
