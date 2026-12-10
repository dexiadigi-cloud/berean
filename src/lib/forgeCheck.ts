import type { Book, ForgeCheck, ForgeVerdict } from '../types'
import { parseReferenceRanges } from './reference'

export interface ForgeCheckReport {
  checkedChecks: number
  checkedRefs: number
  issues: string[]
  summary: Record<ForgeVerdict, number>
  ok: boolean
}

// Deterministic checks for a generated draft: every annotation must be an
// exact substring of the prose, and every referenced passage must exist in the
// canon that is loaded.
export function verifyForgeDraft(
  draft: { paragraphs: string[]; checks: ForgeCheck[] },
  corpus: Book[],
): ForgeCheckReport {
  const scene = draft.paragraphs.join('\n')
  const byName = new Map(corpus.map((book) => [book.name.toLowerCase(), book]))
  const issues: string[] = []
  const summary: Record<ForgeVerdict, number> = {
    aligned: 0,
    allusion: 0,
    invented: 0,
    contradiction: 0,
  }
  let checkedRefs = 0

  for (const check of draft.checks) {
    summary[check.verdict] += 1

    if (!scene.includes(check.text)) {
      issues.push(`annotation not found in the scene: "${check.text.slice(0, 60)}"`)
    }

    for (const reference of check.references) {
      checkedRefs += 1
      const book = byName.get(reference.book.toLowerCase())
      if (!book) {
        if (corpus.length > 0) issues.push(`${reference.book} is not in the canon`)
        continue
      }
      const ranges = parseReferenceRanges(reference.reference)
      if (!ranges) {
        issues.push(`cannot parse ${reference.book} ${reference.reference}`)
        continue
      }
      for (const range of ranges) {
        const start = book.chapters.find((c) => c.chapter === range.startChapter)
        const end = book.chapters.find((c) => c.chapter === range.endChapter)
        if (!start || !end) {
          issues.push(`${reference.book} ${reference.reference}: chapter does not exist`)
          continue
        }
        const startMax = start.verses[start.verses.length - 1].verse
        const endMax = end.verses[end.verses.length - 1].verse
        if (range.startVerse > startMax || range.endVerse > endMax) {
          issues.push(`${reference.book} ${reference.reference}: verse out of range`)
        }
      }
    }
  }

  return { checkedChecks: draft.checks.length, checkedRefs, issues, summary, ok: issues.length === 0 }
}
