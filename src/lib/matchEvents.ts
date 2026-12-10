import type { HarmonyEvent } from '../types'

export interface EventMatch {
  id: string
  crossRefs?: HarmonyEvent['crossRefs']
}

// Finds an existing event for a freshly generated one. Matching is scoped to
// the same period, and prefers an identical title, then a shared account
// reference. Used ids are never matched twice.
export function matchEventId(
  candidate: HarmonyEvent,
  period: string,
  pool: HarmonyEvent[],
  used: Set<string>,
): EventMatch | null {
  const title = candidate.title.trim().toLowerCase()
  const references = new Set(
    (candidate.accounts ?? []).map((account) => `${account.book.toLowerCase()} ${account.reference}`),
  )

  const eligible = pool.filter((event) => event.period === period && !used.has(event.id))

  const byTitle = eligible.find((event) => event.title.trim().toLowerCase() === title)
  if (byTitle) return { id: byTitle.id, crossRefs: byTitle.crossRefs }

  const byReference = eligible.find((event) =>
    (event.accounts ?? []).some((account) => references.has(`${account.book.toLowerCase()} ${account.reference}`)),
  )
  if (byReference) return { id: byReference.id, crossRefs: byReference.crossRefs }

  return null
}
