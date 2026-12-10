import type { Book, CanonTimeline } from '../types'

const ROMAN_NUMERALS: Record<string, string> = {
  '1': 'I',
  '1st': 'I',
  first: 'I',
  i: 'I',
  '2': 'II',
  '2nd': 'II',
  second: 'II',
  ii: 'II',
  '3': 'III',
  '3rd': 'III',
  third: 'III',
  iii: 'III',
}

const NUMBERED_BOOKS = new Set([
  'samuel',
  'kings',
  'chronicles',
  'corinthians',
  'thessalonians',
  'timothy',
  'peter',
  'john',
])

const ALIASES: Record<string, string> = {
  psalm: 'Psalms',
  psalms: 'Psalms',
  ps: 'Psalms',
  revelation: 'Revelation of John',
  rev: 'Revelation of John',
  apocalypse: 'Revelation of John',
  'revelation of john': 'Revelation of John',
  'song of songs': 'Song of Solomon',
  canticles: 'Song of Solomon',
  'song of solomon': 'Song of Solomon',
}

/**
 * Normalizes common biblical book name aliases (e.g. "Psalm", "1 Corinthians",
 * "Revelation", "Song of Songs") into the canonical names used in the corpus.
 */
export function normalizeBookName(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ')
  if (!cleaned) return ''

  const lower = cleaned.toLowerCase()
  if (ALIASES[lower]) return ALIASES[lower]

  const match = lower.match(/^(1st|2nd|3rd|1|2|3|first|second|third|i{1,3})\s+(.+)$/)
  if (match) {
    const numeral = ROMAN_NUMERALS[match[1]]
    const rest = match[2].trim()
    if (numeral && NUMBERED_BOOKS.has(rest)) {
      return `${numeral} ${rest.charAt(0).toUpperCase()}${rest.slice(1)}`
    }
  }

  return cleaned
}

/**
 * Finds a book in a loaded corpus array using normalized case-insensitive matching.
 */
export function findBookInCorpus(corpus: Book[], rawName: string): Book | undefined {
  const normalized = normalizeBookName(rawName).toLowerCase()
  if (!normalized) return undefined
  return corpus.find((book) => book.name.toLowerCase() === normalized)
}

/**
 * Resolves a book's composition window in CanonTimeline using normalized book aliases.
 */
export function resolveTimelineBook(
  timeline: CanonTimeline,
  rawName: string,
): { canonical: string; from: number; to: number } | undefined {
  const canonical = normalizeBookName(rawName)
  if (!canonical) return undefined

  if (timeline.books[canonical]) {
    return { canonical, ...timeline.books[canonical] }
  }

  const lower = canonical.toLowerCase()
  for (const [name, window] of Object.entries(timeline.books)) {
    if (name.toLowerCase() === lower) {
      return { canonical: name, ...window }
    }
  }
  return undefined
}
