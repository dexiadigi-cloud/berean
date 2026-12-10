import type { CanonTimeline, ForgeCheck } from '../types'
import { resolveTimelineBook } from './bookNames'

export interface Anachronism {
  checkId: string
  book: string
  reference: string
  status: 'available' | 'not-yet'
  from: number
}

// Only character-voice citations are bound by the timeline: the narrator may
// always echo a book that has not been written yet in the scene's world.
export function checkAnachronisms(
  checks: ForgeCheck[],
  timeline: CanonTimeline,
  year: number,
): Anachronism[] {
  const results: Anachronism[] = []

  for (const check of checks) {
    if ((check.voice ?? 'narrator') !== 'character') continue
    for (const reference of check.references) {
      const book = resolveTimelineBook(timeline, reference.book)
      if (!book) continue // the Hebrew Scriptures (and anything unlisted) exist in-world
      results.push({
        checkId: check.id,
        book: book.canonical,
        reference: reference.reference,
        status: book.from <= year ? 'available' : 'not-yet',
        from: book.from,
      })
    }
  }

  return results
}
