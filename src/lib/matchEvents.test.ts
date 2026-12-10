import { describe, expect, it } from 'vitest'
import type { HarmonyEvent } from '../types'
import { matchEventId } from './matchEvents'

function event(id: string, period: string, title: string, accounts: HarmonyEvent['accounts']): HarmonyEvent {
  return { id, order: 1, period, title, summary: '', accounts, crossRefs: [{ book: 'Isaiah', reference: '7:14', kind: 'prophecy' }] }
}

const pool = [
  event('annunciation', 'Birth and infancy', 'The annunciation', [{ book: 'Luke', reference: '1:26-38' }]),
  event('baptism', 'Preparation', 'The baptism of Jesus', [{ book: 'Matthew', reference: '3:13-17' }]),
]

const candidate = (title: string, accounts: HarmonyEvent['accounts']): HarmonyEvent => ({
  id: 'generated',
  order: 1,
  period: 'Birth and infancy',
  title,
  summary: '',
  accounts,
})

describe('matchEventId', () => {
  it('matches by title within the same period', () => {
    const match = matchEventId(candidate('The Annunciation', [{ book: 'Luke', reference: '1:26-38' }]), 'Birth and infancy', pool, new Set())
    expect(match?.id).toBe('annunciation')
    expect(match?.crossRefs?.[0].reference).toBe('7:14')
  })

  it('matches by shared reference when titles differ', () => {
    const match = matchEventId(candidate('Gabriel visits Mary', [{ book: 'Luke', reference: '1:26-38' }]), 'Birth and infancy', pool, new Set())
    expect(match?.id).toBe('annunciation')
  })

  it('never matches across periods', () => {
    const match = matchEventId(candidate('The baptism of Jesus', [{ book: 'Matthew', reference: '3:13-17' }]), 'Birth and infancy', pool, new Set())
    expect(match).toBeNull()
  })

  it('never reuses an id already taken', () => {
    const match = matchEventId(candidate('The annunciation', [{ book: 'Luke', reference: '1:26-38' }]), 'Birth and infancy', pool, new Set(['annunciation']))
    expect(match).toBeNull()
  })
})
