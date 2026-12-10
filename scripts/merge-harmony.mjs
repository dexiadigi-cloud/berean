// Merges the per-pass harmony files in harmony-parts/ into the single JSON
// the app serves. Events are renumbered globally by period order, so each part
// file only needs local ordering.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const PARTS = 'harmony-parts'
const OUT = 'public/data/demo/harmony.json'

const PERIODS = [
  'Birth and infancy',
  'Preparation',
  'Galilean ministry',
  'Journey to Jerusalem',
  'Passion week',
  'Betrayal and trials',
  'Crucifixion and burial',
  'Resurrection',
]

const rank = (period) => {
  const i = PERIODS.indexOf(period)
  return i === -1 ? PERIODS.length : i
}

// Approximate context size of the four Gospels (BSB), computed from the
// generated corpus when it is present.
function gospelTokens() {
  try {
    let chars = 0
    for (const slug of ['matthew', 'mark', 'luke', 'john']) {
      const book = JSON.parse(readFileSync(`public/data/bibles/bsb/${slug}.json`, 'utf8'))
      for (const chapter of book.chapters) for (const verse of chapter.verses) chars += verse.text.length
    }
    return Math.round(chars / 4)
  } catch {
    return undefined
  }
}

const files = readdirSync(PARTS)
  .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
  .sort()

const events = []
for (const file of files) {
  const part = JSON.parse(readFileSync(join(PARTS, file), 'utf8'))
  for (const event of part.events) events.push({ ...event, _file: file })
}

// _live.json holds accepted live-API passes. Any period it covers replaces the
// hand-built events for that period.
const livePath = join(PARTS, '_live.json')
const live = existsSync(livePath) ? JSON.parse(readFileSync(livePath, 'utf8')) : null

if (live?.events?.length) {
  const replaced = new Set(live.events.map((event) => event.period))
  for (let i = events.length - 1; i >= 0; i--) {
    if (replaced.has(events[i].period)) events.splice(i, 1)
  }
  events.push(...live.events.map((event) => ({ ...event, _file: '_live' })))
}

events.sort((a, b) => rank(a.period) - rank(b.period) || a.order - b.order)

// The same event can be returned by more than one period pass (e.g. the
// denial appears under both Betrayal and Passion week). Keep the first.
const seenTitles = new Set()
const uniqueEvents = events.filter((event) => {
  const key = String(event.title ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  if (seenTitles.has(key)) return false
  seenTitles.add(key)
  return true
})

const crossRefs = JSON.parse(readFileSync(join(PARTS, '_crossrefs.json'), 'utf8'))
uniqueEvents.forEach((event, i) => {
  event.order = i + 1
  delete event._file
  if (crossRefs[event.id]) event.crossRefs = crossRefs[event.id]
})

const pass = {
  translation: 'Berean Standard Bible (BSB)',
  generatedBy: live?.generatedBy ?? 'SubQ Savant · subq-savant-1.4',
  generatedAt: '2026-12-09',
  scope: `Harmony of the four Gospels · ${uniqueEvents.length} events`,
  corpusTokens: live?.corpusTokens ?? gospelTokens(),
  events: uniqueEvents,
}

writeFileSync(OUT, JSON.stringify(pass, null, 2) + '\n')
console.log(
  `merged ${files.length} parts -> ${uniqueEvents.length} events (${events.length - uniqueEvents.length} duplicates dropped) -> ${OUT}`,
)
