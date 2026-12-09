import type { Book, HarmonyEvent } from '../types'
import { parseReferenceRanges } from './reference'

export interface VerificationIssue {
  eventId: string
  severity: 'error' | 'warning'
  message: string
}

export interface VerificationReport {
  events: number
  references: number
  issues: VerificationIssue[]
  ok: boolean
}

function checkReference(book: Book, reference: string): string | null {
  const ranges = parseReferenceRanges(reference)
  if (!ranges) return `cannot parse "${reference}"`

  for (const range of ranges) {
    const start = book.chapters.find((c) => c.chapter === range.startChapter)
    const end = book.chapters.find((c) => c.chapter === range.endChapter)
    if (!start) return `chapter ${range.startChapter} does not exist`
    if (!end) return `chapter ${range.endChapter} does not exist`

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

export function verifyHarmony(events: HarmonyEvent[], corpus: Book[]): VerificationReport {
  const issues: VerificationIssue[] = []
  const byName = new Map(corpus.map((b) => [b.name.toLowerCase(), b]))
  const ids = new Set<string>()
  let references = 0

  for (const event of events) {
    const id = event.id || '(no id)'

    if (!event.id) issues.push({ eventId: id, severity: 'error', message: 'Event has no id.' })
    else if (ids.has(event.id)) issues.push({ eventId: id, severity: 'error', message: 'Duplicate event id.' })
    else ids.add(event.id)

    if (!event.title?.trim()) issues.push({ eventId: id, severity: 'error', message: 'Event has no title.' })
    if (!event.period?.trim()) issues.push({ eventId: id, severity: 'warning', message: 'Event has no period.' })

    if (!event.accounts || event.accounts.length === 0) {
      issues.push({ eventId: id, severity: 'error', message: 'No Gospel accounts cited.' })
      continue
    }

    for (const account of event.accounts) {
      references += 1
      const book = byName.get((account.book ?? '').toLowerCase())
      if (!book) {
        issues.push({
          eventId: id,
          severity: 'error',
          message: `${account.book || 'Unknown book'} is not in the loaded corpus.`,
        })
        continue
      }
      const problem = checkReference(book, account.reference ?? '')
      if (problem) {
        issues.push({
          eventId: id,
          severity: 'error',
          message: `${account.book} ${account.reference}: ${problem}`,
        })
      }
    }
  }

  return {
    events: events.length,
    references,
    issues,
    ok: issues.every((issue) => issue.severity !== 'error'),
  }
}
