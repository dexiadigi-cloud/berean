// Validates a generated harmony pass and promotes it into the app.
//
//   node scripts/accept-harmony.mjs generated/harmony-birth-and-infancy.json
//
// Reuses existing event ids when titles match, so artwork and cross-reference
// links survive regeneration. If validation fails, the previous state is kept.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const file = process.argv[2]
if (!file) {
  console.error('Usage: node scripts/accept-harmony.mjs <generated file>')
  process.exit(1)
}

const generated = JSON.parse(readFileSync(file, 'utf8'))
const rawEvents = Array.isArray(generated.events) ? generated.events : []
const period = generated.period

if (rawEvents.length === 0 || !period) {
  console.error('The generated file has no events or no period.')
  process.exit(1)
}

const current = JSON.parse(readFileSync('public/data/demo/harmony.json', 'utf8'))

const ROMAN = {
  '1': 'I',
  '1st': 'I',
  first: 'I',
  i: 'I',
  '2': 'II',
  '2nd': 'II',
  second: 'II',
  ii: 'II',
  '3': 'III',
  '3rd': 'III',
  third: 'III',
  iii: 'III',
}
const NUMBERED = new Set([
  'samuel',
  'kings',
  'chronicles',
  'corinthians',
  'thessalonians',
  'timothy',
  'peter',
  'john',
])
const ALIASES = {
  psalm: 'Psalms',
  psalms: 'Psalms',
  ps: 'Psalms',
  revelation: 'Revelation of John',
  rev: 'Revelation of John',
  apocalypse: 'Revelation of John',
  'song of songs': 'Song of Solomon',
  canticles: 'Song of Solomon',
}

function normalizeBook(raw) {
  const cleaned = String(raw ?? '').trim().replace(/\s+/g, ' ')
  const lower = cleaned.toLowerCase()
  if (ALIASES[lower]) return ALIASES[lower]
  const match = lower.match(/^(1st|2nd|3rd|1|2|3|first|second|third|i{1,3})\s+(.+)$/)
  if (match) {
    const numeral = ROMAN[match[1]]
    const rest = match[2].trim()
    if (numeral && NUMBERED.has(rest)) return `${numeral} ${rest[0].toUpperCase()}${rest.slice(1)}`
  }
  return cleaned
}

const cleanReference = (reference) =>
  String(reference ?? '')
    .replace(/^.*?(?=\d+\s*:\s*\d)/, '')
    .trim()

function titleKey(title) {  return String(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/^the /, '')
    .trim()
}

const byTitle = new Map(current.events.map((event) => [titleKey(event.title), event]))
const byReference = new Map()
for (const existing of current.events) {
  for (const account of existing.accounts ?? []) {
    byReference.set(`${normalizeBook(account.book).toLowerCase()} ${account.reference}`, existing)
  }
}
const usedIds = new Set(current.events.map((event) => event.id))
const assignedIds = new Set()

const events = rawEvents.map((event, i) => {
  const title = String(event.title ?? `Event ${i + 1}`)
  const generatedRefs = (event.accounts ?? []).map(
    (account) => `${normalizeBook(account.book).toLowerCase()} ${account.reference}`,
  )
  const matched =
    byTitle.get(titleKey(title)) ?? generatedRefs.map((ref) => byReference.get(ref)).find(Boolean)

  // Reuse an id only when it belongs to the same period and has not already
  // been claimed in this batch - otherwise the merged pass would have
  // duplicate ids.
  let id = matched && matched.period === period && !assignedIds.has(matched.id) ? matched.id : undefined
  if (!id) {
    const base = titleKey(title).replace(/\s+/g, '-') || `event-${i + 1}`
    id = `live-${base}`
    let n = 2
    while (usedIds.has(id)) id = `live-${base}-${n++}`
  }
  usedIds.add(id)
  assignedIds.add(id)

  const accounts = (event.accounts ?? []).map((account) => ({
    book: normalizeBook(account.book),
    reference: cleanReference(account.reference),
    ...(account.note ? { note: account.note } : {}),
  }))
  const crossRefs = (event.crossRefs ?? matched?.crossRefs ?? []).map((ref) => ({
    ...ref,
    book: normalizeBook(ref.book),
    reference: cleanReference(ref.reference),
  }))

  return {
    id,
    order: i + 1,
    period,
    title,
    summary: String(event.summary ?? ''),
    accounts,
    ...(crossRefs.length > 0 ? { crossRefs } : {}),
    ...(event.difficulty ? { difficulty: true } : {}),
    ...(event.harmonization ? { harmonization: String(event.harmonization) } : {}),
  }
})

const livePath = 'harmony-parts/_live.json'
const outPath = 'public/data/demo/harmony.json'
const previousLive = existsSync(livePath) ? readFileSync(livePath, 'utf8') : null
const previousOut = readFileSync(outPath, 'utf8')
const existingLive = previousLive ? JSON.parse(previousLive) : { events: [] }

// Coverage guard: a regenerated period must not silently shrink. Every
// book+chapter the previous pass covered must still be covered, or a short
// pass would delete events (the Preparation regression). --allow-shrink
// accepts an intentional reduction.
const chaptersOf = (accounts) => {
  const covered = new Set()
  for (const account of accounts ?? []) {
    const book = normalizeBook(account.book).toLowerCase()
    let chapter = null
    for (const piece of String(account.reference ?? '').split(',')) {
      const m = piece.trim().match(/^(?:(\d+):)?(\d+)(?:-(?:(\d+):)?(\d+))?$/)
      if (!m) continue
      if (m[1]) chapter = Number(m[1])
      if (chapter === null) continue
      const end = m[3] ? Number(m[3]) : chapter
      for (let c = chapter; c <= end; c++) covered.add(`${book} ${c}`)
      chapter = end
    }
  }
  return covered
}
const previousChapters = chaptersOf(
  current.events.filter((event) => event.period === period).flatMap((event) => event.accounts),
)
const nextChapters = chaptersOf(events.flatMap((event) => event.accounts))
const lostChapters = [...previousChapters].filter((key) => !nextChapters.has(key))
if (lostChapters.length > 0 && !process.argv.includes('--allow-shrink')) {
  console.error(
    `Rejected: the pass no longer covers ${lostChapters.length} chapters the previous one did (--allow-shrink to accept):`,
  )
  console.error(lostChapters.sort().join(', '))
  process.exit(1)
}

const nextLive = {
  generatedBy: 'SubQ Savant · subq-savant-1.4 · live API pass',
  corpusTokens: generated.usage?.prompt_tokens ?? generated.promptTokenEstimate ?? existingLive.corpusTokens,
  events: [...existingLive.events.filter((event) => event.period !== period), ...events],
}

writeFileSync(livePath, JSON.stringify(nextLive, null, 2) + '\n')

const result = spawnSync('npm', ['run', 'harmony'], { encoding: 'utf8' })
if (result.status !== 0) {
  if (previousLive !== null) writeFileSync(livePath, previousLive)
  else rmSync(livePath, { force: true })
  writeFileSync(outPath, previousOut)
  console.error(result.stdout)
  console.error(result.stderr)
  console.error('Rejected: the generated pass failed validation. Previous state restored.')
  process.exit(1)
}

console.log(result.stdout)
const reused = events.filter((event) => current.events.some((existing) => existing.id === event.id)).length
console.log(
  `accepted ${events.length} events for "${period}" · ${reused} existing ids reused · prompt tokens: ${nextLive.corpusTokens ?? 'unknown'}`,
)
