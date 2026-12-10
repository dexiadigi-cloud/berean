import { describe, expect, it } from 'vitest'
import type { Book, HarmonyEvent } from '../types'
import { verifyHarmony } from './verify'

const matthew: Book = {
  name: 'Matthew',
  chapters: [
    { chapter: 5, verses: [{ verse: 1, text: 'a' }, { verse: 2, text: 'b' }, { verse: 3, text: 'c' }] },
    { chapter: 6, verses: [{ verse: 1, text: 'a' }, { verse: 2, text: 'b' }] },
  ],
}

const john: Book = {
  name: 'John',
  chapters: [
    {
      chapter: 18,
      verses: [{ verse: 1, text: 'a' }, { verse: 2, text: 'b' }, { verse: 3, text: 'c' }],
    },
  ],
}

const corpus = [matthew, john]

function event(accounts: HarmonyEvent['accounts'], id = 'e1'): HarmonyEvent {
  return { id, order: 1, period: 'Test', title: 'Test event', summary: 's', accounts }
}

describe('verifyHarmony', () => {
  it('accepts valid single-chapter and cross-chapter references', () => {
    const report = verifyHarmony(
      [event([{ book: 'Matthew', reference: '5:1-3' }]), event([{ book: 'Matthew', reference: '5:2-6:1' }], 'e2')],
      corpus,
    )
    expect(report.ok).toBe(true)
    expect(report.references).toBe(2)
    expect(report.issues).toHaveLength(0)
  })

  it('accepts comma continuations that reuse the chapter', () => {
    const report = verifyHarmony([event([{ book: 'John', reference: '18:1-2, 3' }])], corpus)
    expect(report.ok).toBe(true)
  })

  it('flags a book that is not in the loaded corpus', () => {
    const report = verifyHarmony([event([{ book: 'Luke', reference: '1:1' }])], corpus)
    expect(report.ok).toBe(false)
    expect(report.issues[0].message).toMatch(/not in the loaded corpus/)
  })

  it('flags a chapter that does not exist', () => {
    const report = verifyHarmony([event([{ book: 'Matthew', reference: '99:1' }])], corpus)
    expect(report.ok).toBe(false)
    expect(report.issues[0].message).toMatch(/chapter 99 does not exist/)
  })

  it('flags an out-of-range verse', () => {
    const report = verifyHarmony([event([{ book: 'Matthew', reference: '5:1-9' }])], corpus)
    expect(report.ok).toBe(false)
    expect(report.issues[0].message).toMatch(/out of range/)
  })

  it('flags a reversed range inside one chapter', () => {
    const report = verifyHarmony([event([{ book: 'Matthew', reference: '5:3-1' }])], corpus)
    expect(report.ok).toBe(false)
  })

  it('flags duplicate event ids', () => {
    const report = verifyHarmony(
      [event([{ book: 'Matthew', reference: '5:1' }]), event([{ book: 'Matthew', reference: '5:2' }])],
      corpus,
    )
    expect(report.ok).toBe(false)
    expect(report.issues.some((i) => /Duplicate event id/.test(i.message))).toBe(true)
  })

  it('flags an event with no accounts', () => {
    const report = verifyHarmony([event([])], corpus)
    expect(report.ok).toBe(false)
    expect(report.issues[0].message).toMatch(/No Gospel accounts/)
  })

  it('validates crossRefs when their book is in the loaded corpus', () => {
    const bad = verifyHarmony(
      [
        {
          ...event([{ book: 'Matthew', reference: '5:1' }]),
          crossRefs: [{ book: 'John', reference: '18:99', kind: 'echo' }],
        },
      ],
      corpus,
    )
    expect(bad.ok).toBe(false)
    expect(bad.issues[0].message).toMatch(/Cross-reference John 18:99/)
  })

  it('rejects reversed cross-chapter ranges', () => {
    const bad = verifyHarmony([event([{ book: 'Matthew', reference: '6:1-5:1' }])], corpus)
    expect(bad.ok).toBe(false)
    expect(bad.issues[0].message).toMatch(/reversed/)
  })
})
