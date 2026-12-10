import { describe, expect, it } from 'vitest'
import { parseJournal } from './journalParse'

describe('parseJournal', () => {
  it('parses entries introduced by ISO date lines', () => {
    const { entries } = parseJournal(`1742-04-01
I seem to be declining.

1742-04-02
In the afternoon I felt much resigned.`)
    expect(entries).toHaveLength(2)
    expect(entries[0]).toMatchObject({ date: '1742-04-01', text: 'I seem to be declining.' })
    expect(entries[1].text).toBe('In the afternoon I felt much resigned.')
  })

  it('joins multi-line entries and accepts inline text', () => {
    const { entries } = parseJournal(`1742-05-01 - First line
second line
third line`)
    expect(entries).toHaveLength(1)
    expect(entries[0].text).toBe('First line second line third line')
  })

  it('sorts entries by date', () => {
    const { entries } = parseJournal(`1743-01-01
later

1742-01-01
earlier`)
    expect(entries.map((e) => e.date)).toEqual(['1742-01-01', '1743-01-01'])
  })

  it('skips invalid dates and empty entries', () => {
    const { entries, skipped } = parseJournal(`1742-13-45
impossible date

1742-04-01

1742-04-02
real entry`)
    expect(entries).toHaveLength(1)
    expect(entries[0].date).toBe('1742-04-02')
    expect(skipped).toBe(2)
  })

  it('ignores text before the first date', () => {
    const { entries } = parseJournal(`A preface nobody dated.

1742-04-01
entry`)
    expect(entries).toHaveLength(1)
  })

  it('returns nothing for undated text', () => {
    expect(parseJournal('just some prose').entries).toHaveLength(0)
  })
})
