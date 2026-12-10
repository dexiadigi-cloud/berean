import { describe, expect, it } from 'vitest'
import type { Book } from '../types'
import { normalizeBookName } from './bookNames'
import { extractPassage, parseReferenceRanges, validateReference } from './reference'

const sampleBook: Book = {
  name: 'Matthew',
  chapters: [
    { chapter: 5, verses: [{ verse: 1, text: 'v1' }, { verse: 2, text: 'v2' }, { verse: 3, text: 'v3' }] },
    {
      chapter: 6,
      verses: [
        { verse: 1, text: 'c6v1' },
        { verse: 2, text: 'c6v2' },
        { verse: 3, text: 'c6v3' },
        { verse: 4, text: 'c6v4' },
        { verse: 5, text: 'c6v5' },
      ],
    },
  ],
}

describe('parseReferenceRanges', () => {
  it('advances chapter context after cross-chapter ranges on comma continuations', () => {
    const ranges = parseReferenceRanges('5:2-6:1, 4-5')
    expect(ranges).toEqual([
      { startChapter: 5, startVerse: 2, endChapter: 6, endVerse: 1 },
      { startChapter: 6, startVerse: 4, endChapter: 6, endVerse: 5 },
    ])
  })

  it('normalizes en-dash and em-dash range separators', () => {
    const ranges = parseReferenceRanges('5:1–3')
    expect(ranges).toEqual([{ startChapter: 5, startVerse: 1, endChapter: 5, endVerse: 3 }])
  })

  it('extracts verses accurately across multi-chapter comma continuations', () => {
    const verses = extractPassage(sampleBook, '5:2-6:1, 4-5')
    expect(verses.map((v) => `${v.chapter}:${v.verse}`)).toEqual(['5:2', '5:3', '6:1', '6:4', '6:5'])
  })
})

describe('validateReference', () => {
  it('rejects reversed chapter ranges', () => {
    expect(validateReference(sampleBook, '6:1-5:2')).toMatch(/reversed/)
  })

  it('rejects verse numbers below 1', () => {
    expect(validateReference(sampleBook, '5:0-2')).toMatch(/out of range/)
  })

  it('rejects chapters with empty verse arrays safely', () => {
    const emptyChap: Book = { name: 'Obadiah', chapters: [{ chapter: 1, verses: [] }] }
    expect(validateReference(emptyChap, '1:1')).toMatch(/no verses/)
  })
})

describe('normalizeBookName', () => {
  it('maps common book aliases to canonical corpus names', () => {
    expect(normalizeBookName('Psalm')).toBe('Psalms')
    expect(normalizeBookName('1 Corinthians')).toBe('I Corinthians')
    expect(normalizeBookName('2nd Peter')).toBe('II Peter')
    expect(normalizeBookName('Revelation')).toBe('Revelation of John')
    expect(normalizeBookName('Song of Songs')).toBe('Song of Solomon')
  })
})
