// Merges focused slices of one harmony period into a single pass file that
// accept-harmony.mjs can promote.
//
//   node scripts/merge-slices.mjs "Galilean ministry" \
//     generated/harmony-galilean-ministry-focus-1-11.json \
//     generated/harmony-galilean-ministry-focus-12-22.json \
//     generated/harmony-galilean-ministry-focus-23-33.json
//
// Slices must be given in narrative order. A title repeated across slices is
// dropped (first wins), matching the dedupe in merge-harmony.mjs. The merged
// file must cover every event the shipped period has; pass --allow-missing to
// merge anyway.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const args = process.argv.slice(2)
const allowMissing = args.includes('--allow-missing')
const [period, ...files] = args.filter((arg) => arg !== '--allow-missing')
if (!period || files.length === 0) {
  console.error('Usage: node scripts/merge-slices.mjs "<period>" <slice1.json> <slice2.json> ... [--allow-missing]')
  process.exit(1)
}

const titleKey = (title) =>
  String(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/^the /, '')
    .trim()

const seen = new Set()
const events = []
let usage = null
let promptTokenEstimate = null

for (const file of files) {
  const slice = JSON.parse(readFileSync(file, 'utf8'))
  if (slice.period !== period) {
    console.error(`${file}: period is "${slice.period}", expected "${period}".`)
    process.exit(1)
  }
  if (!Array.isArray(slice.events)) {
    console.error(`${file}: no events array.`)
    process.exit(1)
  }
  usage ??= slice.usage ?? null
  promptTokenEstimate ??= slice.promptTokenEstimate ?? null
  // Trust the model's narrative order inside a slice, not the file order.
  const ordered = [...slice.events].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  for (const event of ordered) {
    const key = titleKey(event.title)
    if (seen.has(key)) {
      console.warn(`dropping duplicate across slices: ${event.title}`)
      continue
    }
    seen.add(key)
    events.push({ ...event, order: events.length + 1 })
  }
}

if (events.length === 0) {
  console.error('No events in the slices.')
  process.exit(1)
}

// A slice that failed or came back short would silently delete events when
// accept-harmony replaces the whole period, so require full coverage.
const harmony = JSON.parse(readFileSync('public/data/demo/harmony.json', 'utf8'))
const shipped = harmony.events.filter((event) => event.period === period)
const missing = shipped.filter((event) => !seen.has(titleKey(event.title)))
if (missing.length > 0 && !allowMissing) {
  console.error(`The merged slices are missing ${missing.length} shipped events of "${period}" (--allow-missing to merge anyway):`)
  for (const event of missing) console.error(`  - ${event.title}`)
  process.exit(1)
}

mkdirSync('generated', { recursive: true })
const slug = period.toLowerCase().replace(/[^a-z0-9]+/g, '-')
const outPath = join('generated', `harmony-${slug}-merged.json`)
writeFileSync(
  outPath,
  JSON.stringify({ period, generatedAt: new Date().toISOString(), usage, promptTokenEstimate, events }, null, 2) + '\n',
)
console.log(`merged ${files.length} slices · ${events.length} events · ${outPath}`)
