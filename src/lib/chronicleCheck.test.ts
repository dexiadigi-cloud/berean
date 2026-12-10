import { describe, expect, it } from 'vitest'
import type { Book, ChronicleEntry } from '../types'
import { normalizeQuote, verifyChronicle } from './chronicleCheck'

const entries: ChronicleEntry[] = [
  {
    id: 'e1',
    date: '1742-04-01',
    text: 'I seem to be declining, with respect to my life and warmth in divine things.',
  },
  { id: 'e2', date: '1742-05-02', text: 'My soul seemed lifted above the deep waters.' },
]

function theme(date: string, quote: string) {
  return { id: 't1', title: 'Test', summary: 's', from: date, to: date, points: [{ date, quote }] }
}

describe('verifyChronicle', () => {
  it('accepts quotes that exist in the cited entry', () => {
    const report = verifyChronicle(
      { themes: [theme('1742-04-01', 'declining, with respect to my life')], prayers: [] },
      entries,
    )
    expect(report.ok).toBe(true)
    expect(report.checked).toBe(1)
  })

  it('tolerates case, whitespace and typographic quotes', () => {
    const report = verifyChronicle(
      { themes: [theme('1742-05-02', '“My soul seemed lifted above the deep waters”')], prayers: [] },
      entries,
    )
    expect(report.ok).toBe(true)
  })

  it('rejects a quote that is not in the entry', () => {
    const report = verifyChronicle(
      { themes: [theme('1742-04-01', 'I was full of joy')], prayers: [] },
      entries,
    )
    expect(report.ok).toBe(false)
    expect(report.issues[0].message).toMatch(/quote not found/)
  })

  it('rejects a date that does not exist', () => {
    const report = verifyChronicle(
      {
        themes: [],
        prayers: [
          {
            id: 'p1',
            request: 'x',
            status: 'pleading',
            summary: '',
            entries: [{ date: '1800-01-01', quote: 'x' }],
          },
        ],
      },
      entries,
    )
    expect(report.ok).toBe(false)
    expect(report.issues[0].message).toMatch(/no entry dated/)
  })

  it('normalizes typographic variants', () => {
    expect(normalizeQuote('“God’s  grace”')).toBe('"god\'s grace"')
  })

  it('validates echo references against the canon when provided', () => {
    const canon: Book[] = [
      { name: 'Psalms', chapters: [{ chapter: 42, verses: [{ verse: 1, text: 'a' }] }] },
    ]
    const base = theme('1742-04-01', 'declining')

    const good = verifyChronicle(
      { themes: [{ ...base, echoes: [{ book: 'Psalms', reference: '42:1' }] }], prayers: [] },
      entries,
      canon,
    )
    expect(good.ok).toBe(true)

    const bad = verifyChronicle(
      { themes: [{ ...base, echoes: [{ book: 'Psalms', reference: '42:9' }] }], prayers: [] },
      entries,
      canon,
    )
    expect(bad.ok).toBe(false)
    expect(bad.issues[0].message).toMatch(/out of range/)
  })

  it('resolves numbered book aliases in echoes', () => {
    const canon: Book[] = [
      { name: 'II Corinthians', chapters: [{ chapter: 4, verses: [{ verse: 8, text: 'a' }, { verse: 9, text: 'b' }] }] },
    ]
    const base = theme('1742-04-01', 'declining')
    const ok = verifyChronicle(
      { themes: [{ ...base, echoes: [{ book: '2 Corinthians', reference: '4:8-9' }] }], prayers: [] },
      entries,
      canon,
    )
    expect(ok.ok).toBe(true)
  })
})
