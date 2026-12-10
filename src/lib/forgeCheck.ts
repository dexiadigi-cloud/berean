import type { Book, ForgeCheck, ForgeVerdict } from '../types'
import { findBookInCorpus } from './bookNames'
import { validateReference } from './reference'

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

    if (!check.text || !check.text.trim()) {
      issues.push('annotation has empty text')
    } else if (!scene.includes(check.text)) {
      issues.push(`annotation not found in the scene: "${check.text.slice(0, 60)}"`)
    }

    for (const reference of check.references) {
      checkedRefs += 1
      const book = findBookInCorpus(corpus, reference.book)
      if (!book) {
        if (corpus.length > 0) issues.push(`${reference.book} is not in the canon`)
        continue
      }
      const problem = validateReference(book, reference.reference)
      if (problem) {
        issues.push(`${reference.book} ${reference.reference}: ${problem}`)
      }
    }
  }

  return { checkedChecks: draft.checks.length, checkedRefs, issues, summary, ok: issues.length === 0 }
}
