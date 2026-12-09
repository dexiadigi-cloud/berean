import type { Book, TranslationIndex } from '../types'

const BASE = `${import.meta.env.BASE_URL}data/bibles/`

export async function listTranslations(): Promise<TranslationIndex[]> {
  const res = await fetch(`${BASE}index.json`)
  if (!res.ok) throw new Error(`Could not load the Bible index (${res.status})`)
  return res.json()
}

export async function loadBook(translationId: string, slug: string): Promise<Book> {
  const res = await fetch(`${BASE}${translationId}/${slug}.json`)
  if (!res.ok) throw new Error(`Could not load ${slug} (${res.status})`)
  return res.json()
}

export async function loadBooks(translationId: string, slugs: string[]): Promise<Book[]> {
  return Promise.all(slugs.map((slug) => loadBook(translationId, slug)))
}

export function countVerses(books: Book[]): number {
  let verses = 0
  for (const book of books) for (const chapter of book.chapters) verses += chapter.verses.length
  return verses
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
