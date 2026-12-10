import { describe, expect, it } from 'vitest'
import type { Book, ForgeCheck } from '../types'
import { verifyForgeDraft } from './forgeCheck'

const corpus: Book[] = [
  {
    name: 'Ephesians',
    chapters: [
      { chapter: 2, verses: [{ verse: 8, text: 'a' }, { verse: 9, text: 'b' }] },
      { chapter: 3, verses: [{ verse: 21, text: 'a' }] },
    ],
  },
]

function check(text: string, references: ForgeCheck['references'] = []): ForgeCheck {
  return { id: `c-${text}`, text, verdict: 'aligned', references }
}

describe('verifyForgeDraft', () => {
  it('accepts annotations that exist in the prose and valid references', () => {
    const report = verifyForgeDraft(
      {
        paragraphs: ['By grace you have been saved.', 'To him be glory.'],
        checks: [check('By grace you have been saved.', [{ book: 'Ephesians', reference: '2:8-9' }]), check('To him be glory.', [{ book: 'Ephesians', reference: '3:21' }])],
      },
      corpus,
    )
    expect(report.ok).toBe(true)
    expect(report.checkedRefs).toBe(2)
    expect(report.summary.aligned).toBe(2)
  })

  it('rejects an annotation that is not in the prose', () => {
    const report = verifyForgeDraft({ paragraphs: ['Something else.'], checks: [check('By grace you have been saved.')] }, corpus)
    expect(report.ok).toBe(false)
    expect(report.issues[0]).toMatch(/annotation not found/)
  })

  it('rejects a reference to a book outside the loaded canon', () => {
    const report = verifyForgeDraft(
      { paragraphs: ['By grace.'], checks: [check('By grace.', [{ book: 'Hezekiah', reference: '1:1' }])] },
      corpus,
    )
    expect(report.ok).toBe(false)
    expect(report.issues[0]).toMatch(/not in the canon/)
  })

  it('rejects an out-of-range verse', () => {
    const report = verifyForgeDraft(
      { paragraphs: ['By grace.'], checks: [check('By grace.', [{ book: 'Ephesians', reference: '2:8-12' }])] },
      corpus,
    )
    expect(report.ok).toBe(false)
    expect(report.issues[0]).toMatch(/out of range/)
  })

  it('skips reference checks when no canon is loaded', () => {
    const report = verifyForgeDraft({ paragraphs: ['By grace.'], checks: [check('By grace.', [{ book: 'Anything', reference: '1:1' }])] }, [])
    expect(report.ok).toBe(true)
  })

  it('resolves book name aliases such as Psalm -> Psalms', () => {
    const psalmsCorpus: Book[] = [
      { name: 'Psalms', chapters: [{ chapter: 130, verses: [{ verse: 6, text: 'watchmen' }] }] },
    ]
    const report = verifyForgeDraft(
      { paragraphs: ['Watchmen wait.'], checks: [check('Watchmen wait.', [{ book: 'Psalm', reference: '130:6' }])] },
      psalmsCorpus,
    )
    expect(report.ok).toBe(true)
  })
})
