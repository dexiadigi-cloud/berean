import type { Book, TranslationIndex } from '../types'
import { normalizeBookName } from './bookNames'

const BASE = `${import.meta.env.BASE_URL}data/bibles/`
const bookPromiseCache = new Map<string, Promise<Book>>()
const bookDataCache = new Map<string, Book>()

export async function listTranslations(): Promise<TranslationIndex[]> {
  const res = await fetch(`${BASE}index.json`)
  if (!res.ok) throw new Error(`Could not load the Bible index (${res.status})`)
  return res.json()
}

export async function loadBook(translationId: string, slug: string): Promise<Book> {
  const key = `${translationId}/${slug}`
  const cachedData = bookDataCache.get(key)
  if (cachedData) return cachedData

  const existing = bookPromiseCache.get(key)
  if (existing) return existing

  const promise = fetch(`${BASE}${translationId}/${slug}.json`)
    .then((res) => {
      if (!res.ok) throw new Error(`Could not load ${slug} (${res.status})`)
      return res.json() as Promise<Book>
    })
    .then((book) => {
      bookDataCache.set(key, book)
      return book
    })
    .catch((err) => {
      bookPromiseCache.delete(key)
      throw err
    })

  bookPromiseCache.set(key, promise)
  return promise
}

/**
 * Loads an array of book slugs in bounded batches to avoid opening 66
 * simultaneous connections at once.
 */
export async function loadBooks(
  translationId: string,
  slugs: string[],
  onProgress?: (loaded: number, total: number) => void,
): Promise<Book[]> {
  const results: Book[] = []
  const batchSize = 12
  let loaded = 0
  for (let i = 0; i < slugs.length; i += batchSize) {
    const batch = await Promise.all(
      slugs.slice(i, i + batchSize).map(async (slug) => {
        const book = await loadBook(translationId, slug)
        onProgress?.(++loaded, slugs.length)
        return book
      }),
    )
    results.push(...batch)
  }
  return results
}

function resolveBookRef(translation: TranslationIndex, rawBookName: string) {
  const normalized = normalizeBookName(rawBookName).toLowerCase()
  return translation.books.find(
    (b) => b.name.toLowerCase() === normalized || b.slug.toLowerCase() === normalized,
  )
}

/**
 * Synchronously returns an already-fetched book from the in-memory cache if available.
 */
export function getCachedBookByName(
  translation: TranslationIndex,
  rawBookName: string,
): Book | undefined {
  const ref = resolveBookRef(translation, rawBookName)
  if (!ref) return undefined
  return bookDataCache.get(`${translation.id}/${ref.slug}`)
}

/**
 * Resolves a biblical book name (including common aliases like "Psalm" or
 * "1 Corinthians") against a TranslationIndex and loads it on demand.
 */
export async function loadBookByName(
  translation: TranslationIndex,
  rawBookName: string,
): Promise<Book | null> {
  const ref = resolveBookRef(translation, rawBookName)
  if (!ref) return null
  return loadBook(translation.id, ref.slug)
}

export function corpusStats(books: Book[]) {
  let verses = 0
  let chars = 0
  for (const book of books) {
    for (const chapter of book.chapters) {
      for (const verse of chapter.verses) {
        verses += 1
        chars += verse.text.length
      }
    }
  }
  return { books: books.length, verses, chars, tokens: Math.round(chars / 4) }
}
