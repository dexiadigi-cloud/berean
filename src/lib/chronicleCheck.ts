import type { ChronicleEntry, ChroniclePrayer, ChronicleTheme } from '../types'

export interface ChronicleIssue {
  where: string
  message: string
}

export interface ChronicleCheck {
  checked: number
  issues: ChronicleIssue[]
  ok: boolean
}

// Case, whitespace, and typographic quote/dash differences are tolerated;
// everything else must match the diary text.
export function normalizeQuote(text: string): string {
  return text
    .toLowerCase()
    .replace(/[“”„]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
}

export function verifyChronicle(
  candidate: { themes: ChronicleTheme[]; prayers: ChroniclePrayer[] },
  entries: ChronicleEntry[],
): ChronicleCheck {
  const byDate = new Map<string, string>()
  for (const entry of entries) {
    byDate.set(entry.date, `${byDate.get(entry.date) ?? ''} ${normalizeQuote(entry.text)}`)
  }

  const issues: ChronicleIssue[] = []
  let checked = 0

  const checkQuote = (where: string, citation: { date: string; quote: string }) => {
    checked += 1
    const text = byDate.get(citation.date)
    if (!text) {
      issues.push({ where, message: `no entry dated ${citation.date}` })
      return
    }
    if (!text.includes(normalizeQuote(citation.quote).replace(/^["']+|["']+$/g, ''))) {
      issues.push({
        where,
        message: `quote not found in ${citation.date}: "${citation.quote.slice(0, 60)}"`,
      })
    }
  }

  for (const theme of candidate.themes) {
    if (!theme.id || !theme.title) issues.push({ where: 'theme', message: 'theme is missing an id or title' })
    for (const point of theme.points ?? []) checkQuote(`theme ${theme.id}`, point)
  }

  for (const prayer of candidate.prayers) {
    if (!prayer.id || !prayer.request) {
      issues.push({ where: 'prayer', message: 'prayer is missing an id or request' })
    }
    for (const citation of prayer.entries ?? []) checkQuote(`prayer ${prayer.id}`, citation)
  }

  return { checked, issues, ok: issues.length === 0 }
}
