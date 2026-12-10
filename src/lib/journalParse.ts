import type { ChronicleEntry } from '../types'

export interface ParsedJournal {
  entries: ChronicleEntry[]
  skipped: number
}

const DATE_LINE = /^(\d{4}-\d{2}-\d{2})\s*(?:[-–—:|]\s*)?(.*)$/

function isValidDate(iso: string): boolean {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  )
}

// Accepts entries introduced by an ISO date line:
//
//   1742-04-01
//   I seem to be declining...
//
// or "1742-04-01 - I seem to be declining..." on one line. Text until the next
// date line belongs to the entry.
export function parseJournal(text: string): ParsedJournal {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const raw: { date: string; text: string }[] = []
  let current: { date: string; lines: string[] } | null = null

  for (const line of lines) {
    const match = line.match(DATE_LINE)
    if (match) {
      if (current) raw.push({ date: current.date, text: current.lines.join(' ').trim() })
      current = { date: match[1], lines: [match[2]] }
    } else if (current) {
      current.lines.push(line)
    }
  }
  if (current) raw.push({ date: current.date, text: current.lines.join(' ').trim() })

  const valid = raw.filter((entry) => isValidDate(entry.date) && entry.text.length > 0)
  const entries = valid
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((entry, i) => ({
      id: `${entry.date}-${i}`,
      date: entry.date,
      text: entry.text.replace(/\s+/g, ' '),
    }))

  return { entries, skipped: raw.length - valid.length }
}
