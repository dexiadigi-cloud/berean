// Validates the merged harmony: every cited chapter:verse (accounts and
// canon cross-references) must exist in the corpus, ids must be unique, and
// every event must cite at least one Gospel account.
import { readFileSync } from 'node:fs'

const pass = JSON.parse(readFileSync('public/data/demo/harmony.json', 'utf8'))

const slug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

const cache = new Map()
function book(name) {
  const s = slug(name)
  if (!cache.has(s)) {
    try {
      cache.set(s, JSON.parse(readFileSync(`public/data/bibles/bsb/${s}.json`, 'utf8')))
    } catch {
      cache.set(s, null)
    }
  }
  return cache.get(s)
}

const problems = []
const ids = new Set()

function checkCitation(eventId, label, bookName, reference) {
  const b = book(bookName)
  if (!b) {
    problems.push(`${eventId}: ${label}: unknown book "${bookName}"`)
    return
  }

  let chapter = null
  for (const piece of reference.split(',')) {
    const range = piece.trim()
    const m = range.match(/^(?:(\d+):)?(\d+)(?:-(?:(\d+):)?(\d+))?$/)
    if (!m) {
      problems.push(`${eventId}: ${label}: cannot parse "${range}"`)
      continue
    }
    if (m[1]) chapter = Number(m[1])
    if (chapter === null) {
      problems.push(`${eventId}: ${label}: no chapter for "${range}"`)
      continue
    }

    const startChapter = chapter
    const startVerse = Number(m[2])
    const endChapter = m[3] ? Number(m[3]) : startChapter
    const endVerse = m[4] ? Number(m[4]) : startVerse

    const start = b.chapters.find((c) => c.chapter === startChapter)
    const end = b.chapters.find((c) => c.chapter === endChapter)
    if (!start) {
      problems.push(`${eventId}: ${label}: chapter ${startChapter} does not exist`)
      continue
    }
    if (!end) {
      problems.push(`${eventId}: ${label}: chapter ${endChapter} does not exist`)
      continue
    }

    const startMax = start.verses[start.verses.length - 1].verse
    const endMax = end.verses[end.verses.length - 1].verse
    const same = startChapter === endChapter
    if (startVerse < 1 || startVerse > startMax || endVerse < 1 || endVerse > endMax || (same && startVerse > endVerse)) {
      problems.push(`${eventId}: ${label}: ${startChapter}:${startVerse}-${endChapter}:${endVerse} out of range`)
    }
  }
}

for (const event of pass.events) {
  if (ids.has(event.id)) problems.push(`duplicate id: ${event.id}`)
  ids.add(event.id)

  if (!event.accounts || event.accounts.length === 0) {
    problems.push(`${event.id}: no Gospel accounts`)
  } else {
    for (const account of event.accounts) {
      checkCitation(event.id, account.book, account.book, account.reference)
    }
  }

  for (const cross of event.crossRefs ?? []) {
    checkCitation(event.id, `cross-ref (${cross.kind})`, cross.book, cross.reference)
  }
}

if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}

const crossCount = pass.events.reduce((sum, event) => sum + (event.crossRefs?.length ?? 0), 0)
console.log(
  `ok: ${pass.events.length} events, ${crossCount} cross-references, all citations exist in the corpus`,
)
