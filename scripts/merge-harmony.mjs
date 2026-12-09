// Merges the per-pass harmony files in harmony-parts/ into the single JSON
// the app serves. Events are renumbered globally by period order, so each part
// file only needs local ordering.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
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

const files = readdirSync(PARTS)
  .filter((f) => f.endsWith('.json'))
  .sort()

const events = []
for (const file of files) {
  const part = JSON.parse(readFileSync(join(PARTS, file), 'utf8'))
  for (const event of part.events) events.push({ ...event, _file: file })
}

events.sort((a, b) => rank(a.period) - rank(b.period) || a.order - b.order)
events.forEach((event, i) => {
  event.order = i + 1
  delete event._file
})

const pass = {
  translation: 'Berean Standard Bible (BSB)',
  generatedBy: 'SubQ Savant · subq-savant-1.4',
  generatedAt: '2026-12-09',
  scope: `Harmony of the four Gospels · ${events.length} events`,
  events,
}

writeFileSync(OUT, JSON.stringify(pass, null, 2) + '\n')
console.log(`merged ${files.length} parts -> ${events.length} events -> ${OUT}`)
