import type { Book, HarmonyEvent } from '../types'
import { findBookInCorpus } from './bookNames'
import { validateReference } from './reference'

export interface VerificationIssue {
  eventId: string
  severity: 'error' | 'warning'
  message: string
}

export interface VerificationReport {
  events: number
  references: number
  issues: VerificationIssue[]
  ok: boolean
}

export function verifyHarmony(events: HarmonyEvent[], corpus: Book[]): VerificationReport {
  const issues: VerificationIssue[] = []
  const ids = new Set<string>()
  const fullCanonLoaded = corpus.length >= 60
  let references = 0

  for (const event of events) {
    const id = event.id || '(no id)'

    if (!event.id) issues.push({ eventId: id, severity: 'error', message: 'Event has no id.' })
    else if (ids.has(event.id)) issues.push({ eventId: id, severity: 'error', message: 'Duplicate event id.' })
    else ids.add(event.id)

    if (!event.title?.trim()) issues.push({ eventId: id, severity: 'error', message: 'Event has no title.' })
    if (!event.period?.trim()) issues.push({ eventId: id, severity: 'warning', message: 'Event has no period.' })

    if (!event.accounts || event.accounts.length === 0) {
      issues.push({ eventId: id, severity: 'error', message: 'No Gospel accounts cited.' })
      continue
    }

    for (const account of event.accounts) {
      references += 1
      const book = findBookInCorpus(corpus, account.book ?? '')
      if (!book) {
        issues.push({
          eventId: id,
          severity: 'error',
          message: `${account.book || 'Unknown book'} is not in the loaded corpus.`,
        })
        continue
      }
      const problem = validateReference(book, account.reference ?? '')
      if (problem) {
        issues.push({
          eventId: id,
          severity: 'error',
          message: `${account.book} ${account.reference}: ${problem}`,
        })
      }
    }

    for (const cross of event.crossRefs ?? []) {
      const book = findBookInCorpus(corpus, cross.book ?? '')
      if (!book) {
        if (fullCanonLoaded) {
          references += 1
          issues.push({
            eventId: id,
            severity: 'error',
            message: `Cross-reference ${cross.book || 'Unknown book'} is not in the loaded canon.`,
          })
        }
        continue
      }
      references += 1
      const problem = validateReference(book, cross.reference ?? '')
      if (problem) {
        issues.push({
          eventId: id,
          severity: 'error',
          message: `Cross-reference ${cross.book} ${cross.reference}: ${problem}`,
        })
      }
    }
  }

  return {
    events: events.length,
    references,
    issues,
    ok: issues.every((issue) => issue.severity !== 'error'),
  }
}
