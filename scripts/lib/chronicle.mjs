// Shared diary helpers for the Chronicle check/accept scripts.
import { readFileSync } from 'node:fs'

// Quotes must be verbatim apart from whitespace, case, dash style and curly
// quotes - the things a model reliably normalizes on its own.
export const normalizeQuote = (text) =>
  String(text)
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/^["']+|["']+$/g, '')

export function loadDiary() {
  const entries = JSON.parse(readFileSync('public/data/chronicle/entries.json', 'utf8')).entries
  const byDate = new Map()
  for (const entry of entries) {
    byDate.set(entry.date, `${byDate.get(entry.date) ?? ''} ${entry.text}`)
  }
  return {
    entries,
    byDate,
    normalized: new Map([...byDate].map(([date, text]) => [date, normalizeQuote(text)])),
  }
}
