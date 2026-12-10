import type { Book, ChronicleEntry, ChroniclePrayer, ChronicleTheme } from '../types'
import { parseReferenceRanges } from './reference'

export interface ChronicleIssue {
  where: string
  message: string
}

export interface ChronicleCheck {
  checked: number
  issues: ChronicleIssue[]
  ok: boolean
}

// Case, whitespace, and typographic quote/dash differences are tolerated;
// everything else must match the diary text.
export function normalizeQuote(text: string): string {
  return text
    .toLowerCase()
    .replace(/[“”„]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
}

function checkCanonReference(corpus: Book[], bookName: string, reference: string): string | null {
  const book = corpus.find((b) => b.name.toLowerCase() === bookName.toLowerCase())
  if (!book) return `book not in canon: ${bookName}`
  const ranges = parseReferenceRanges(reference)
  if (!ranges) return `cannot parse "${reference}"`

  for (const range of ranges) {
    const start = book.chapters.find((c) => c.chapter === range.startChapter)
    const end = book.chapters.find((c) => c.chapter === range.endChapter)
    if (!start || !end) return `chapter does not exist in ${bookName} ${reference}`
    const startMax = start.verses[start.verses.length - 1].verse
    const endMax = end.verses[end.verses.length - 1].verse
    if (range.startVerse > startMax || range.endVerse > endMax) {
      return `verse out of range in ${bookName} ${reference}`
    }
  }
  return null
}

export function verifyChronicle(
  candidate: { themes: ChronicleTheme[]; prayers: ChroniclePrayer[] },
  entries: ChronicleEntry[],
  corpus: Book[] = [],
): ChronicleCheck {
  const byDate = new Map<string, string>()
  for (const entry of entries) {
    byDate.set(entry.date, `${byDate.get(entry.date) ?? ''} ${normalizeQuote(entry.text)}`)
  }

  const issues: ChronicleIssue[] = []
  let checked = 0

  const checkQuote = (where: string, citation: { date: string; quote: string }) => {
    checked += 1
    const text = byDate.get(citation.date)
    if (!text) {
      issues.push({ where, message: `no entry dated ${citation.date}` })
      return
    }
    if (!text.includes(normalizeQuote(citation.quote).replace(/^["']+|["']+$/g, ''))) {
      issues.push({
        where,
        message: `quote not found in ${citation.date}: "${citation.quote.slice(0, 60)}"`,
      })
    }
  }

  for (const theme of candidate.themes) {
    if (!theme.id || !theme.title) issues.push({ where: 'theme', message: 'theme is missing an id or title' })
    for (const point of theme.points ?? []) checkQuote(`theme ${theme.id}`, point)

    if (corpus.length > 0) {
      for (const echo of theme.echoes ?? []) {
        checked += 1
        const problem = checkCanonReference(corpus, echo.book, echo.reference)
        if (problem) issues.push({ where: `theme ${theme.id} echo`, message: problem })
      }
    }
  }

  for (const prayer of candidate.prayers) {
    if (!prayer.id || !prayer.request) {
      issues.push({ where: 'prayer', message: 'prayer is missing an id or request' })
    }
    for (const citation of prayer.entries ?? []) checkQuote(`prayer ${prayer.id}`, citation)
  }

  return { checked, issues, ok: issues.length === 0 }
}
