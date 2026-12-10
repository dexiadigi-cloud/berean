import type { Book } from '../types'

export interface ReferenceRange {
  startChapter: number
  startVerse: number
  endChapter: number
  endVerse: number
}

/**
 * Parses citation strings like "5:1-3", "18:12-14, 19-24", "5:2-6:1, 4-5",
 * accepting ASCII hyphens as well as en/em dashes.
 */
export function parseReferenceRanges(reference: string): ReferenceRange[] | null {
  const ranges: ReferenceRange[] = []
  let chapter: number | null = null
  const normalized = reference
    .replace(/[–—]/g, '-')
    // tolerate a book name inside the reference, e.g. "John 12:1-8"
    .replace(/^.*?(?=\d+\s*:\s*\d)/, '')
    .trim()

  for (const piece of normalized.split(',')) {
    const range = piece.trim()
    if (!range) return null
    const m = range.match(/^(?:(\d+):)?(\d+)(?:-(?:(\d+):)?(\d+))?$/)
    if (!m) return null
    if (m[1]) chapter = Number(m[1])
    if (chapter === null) return null

    const startChapter: number = chapter
    const startVerse = Number(m[2])
    const endChapter: number = m[3] ? Number(m[3]) : startChapter
    const endVerse = m[4] ? Number(m[4]) : startVerse

    // Advance active chapter context across cross-chapter ranges (e.g. "5:2-6:1, 4-5")
    chapter = endChapter

    ranges.push({
      startChapter,
      startVerse,
      endChapter,
      endVerse,
    })
  }

  return ranges.length > 0 ? ranges : null
}

/**
 * Validates that every range in a citation string is well-formed, ordered,
 * and exists within the given Book's chapters and verse bounds.
 */
export function validateReference(book: Book, reference: string): string | null {
  const ranges = parseReferenceRanges(reference)
  if (!ranges) return `cannot parse "${reference}"`

  for (const range of ranges) {
    if (range.startChapter > range.endChapter) {
      return `chapter range ${range.startChapter}-${range.endChapter} is reversed`
    }

    const start = book.chapters.find((c) => c.chapter === range.startChapter)
    const end = book.chapters.find((c) => c.chapter === range.endChapter)
    if (!start) return `chapter ${range.startChapter} does not exist`
    if (!end) return `chapter ${range.endChapter} does not exist`
    if (start.verses.length === 0 || end.verses.length === 0) {
      return `chapter has no verses`
    }

    const startMax = start.verses[start.verses.length - 1].verse
    const endMax = end.verses[end.verses.length - 1].verse
    const sameChapter = range.startChapter === range.endChapter

    if (
      range.startVerse < 1 ||
      range.startVerse > startMax ||
      range.endVerse < 1 ||
      range.endVerse > endMax ||
      (sameChapter && range.startVerse > range.endVerse)
    ) {
      return `verses ${range.startVerse}-${range.endVerse} out of range`
    }
  }

  return null
}

export function extractPassage(
  book: Book,
  reference: string,
): { chapter: number; verse: number; text: string }[] {
  const ranges = parseReferenceRanges(reference)
  if (!ranges) return []

  const verses: { chapter: number; verse: number; text: string }[] = []
  for (const chapter of book.chapters) {
    for (const verse of chapter.verses) {
      const inRange = ranges.some((range) => {
        const afterStart =
          chapter.chapter > range.startChapter ||
          (chapter.chapter === range.startChapter && verse.verse >= range.startVerse)
        const beforeEnd =
          chapter.chapter < range.endChapter ||
          (chapter.chapter === range.endChapter && verse.verse <= range.endVerse)
        return afterStart && beforeEnd
      })
      if (inRange) verses.push({ chapter: chapter.chapter, verse: verse.verse, text: verse.text })
    }
  }
  return verses
}
