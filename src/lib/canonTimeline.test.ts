import { describe, expect, it } from 'vitest'
import type { CanonTimeline, ForgeCheck } from '../types'
import { checkAnachronisms } from './canonTimeline'

const timeline: CanonTimeline = {
  note: '',
  events: [],
  books: {
    Ephesians: { from: 60, to: 62 },
    John: { from: 85, to: 100 },
  },
}

function check(id: string, voice: ForgeCheck['voice'], references: ForgeCheck['references']): ForgeCheck {
  return { id, text: '', verdict: 'aligned', references, voice }
}

describe('checkAnachronisms', () => {
  it('accepts a character citation of a book that exists by the scene year', () => {
    const result = checkAnachronisms(
      [check('c1', 'character', [{ book: 'Ephesians', reference: '2:8-9' }])],
      timeline,
      62,
    )
    expect(result).toHaveLength(1)
    expect(result[0].status).toBe('available')
  })

  it('flags a character citation of a book written later', () => {
    const result = checkAnachronisms(
      [check('c2', 'character', [{ book: 'John', reference: '3:16' }])],
      timeline,
      62,
    )
    expect(result[0].status).toBe('not-yet')
    expect(result[0].from).toBe(85)
  })

  it('never flags the narrator', () => {
    const result = checkAnachronisms([check('c3', 'narrator', [{ book: 'John', reference: '1:1' }])], timeline, 62)
    expect(result).toHaveLength(0)
  })

  it('treats unlisted books (the Hebrew Scriptures) as available', () => {
    const result = checkAnachronisms(
      [check('c4', 'character', [{ book: 'Psalms', reference: '23:1' }])],
      timeline,
      30,
    )
    expect(result).toHaveLength(0)
  })

  it('resolves numbered book aliases against timeline entries', () => {
    const extended: CanonTimeline = {
      ...timeline,
      books: { ...timeline.books, 'I Corinthians': { from: 53, to: 55 } },
    }
    const result = checkAnachronisms(
      [check('c5', 'character', [{ book: '1 Corinthians', reference: '15:3' }])],
      extended,
      45,
    )
    expect(result).toHaveLength(1)
    expect(result[0].status).toBe('not-yet')
    expect(result[0].book).toBe('I Corinthians')
  })
})
