import type { Book } from '../types'

export interface ReferenceRange {
  startChapter: number
  startVerse: number
  endChapter: number
  endVerse: number
}

// Parses "5:1-3", "18:12-14, 19-24", "5:2-6:1" and similar citation forms.
export function parseReferenceRanges(reference: string): ReferenceRange[] | null {
  const ranges: ReferenceRange[] = []
  let chapter: number | null = null

  for (const piece of reference.split(',')) {
    const range = piece.trim()
    const m = range.match(/^(?:(\d+):)?(\d+)(?:-(?:(\d+):)?(\d+))?$/)
    if (!m) return null
    if (m[1]) chapter = Number(m[1])
    if (chapter === null) return null

    ranges.push({
      startChapter: chapter,
      startVerse: Number(m[2]),
      endChapter: m[3] ? Number(m[3]) : chapter,
      endVerse: m[4] ? Number(m[4]) : Number(m[2]),
    })
  }

  return ranges.length > 0 ? ranges : null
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
