// Validates the merged harmony: every cited chapter:verse (accounts and
// canon cross-references) must exist in the corpus, ids must be unique, every
// event must cite at least one Gospel account, periods must be in order with
// contiguous orders, no event may duplicate another period's event, and every
// engraving must belong to a real event.
import { readFileSync } from 'node:fs'

const pass = JSON.parse(readFileSync('public/data/demo/harmony.json', 'utf8'))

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

// Harmony accounts attest events in the four Gospels; anything else is a
// cross-reference.
const GOSPELS = new Set(['matthew', 'mark', 'luke', 'john'])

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
    chapter = endChapter

    if (startChapter > endChapter) {
      problems.push(`${eventId}: ${label}: reversed range ${startChapter}:${startVerse}-${endChapter}:${endVerse}`)
      continue
    }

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

// Expand an event's accounts into a set of "book chapter:verse" keys.
function versesOf(event) {
  const out = new Set()
  for (const account of event.accounts ?? []) {
    const b = book(account.book)
    if (!b) continue
    const name = account.book.toLowerCase()
    let chapter = null
    for (const piece of String(account.reference ?? '').split(',')) {
      const m = piece.trim().match(/^(?:(\d+):)?(\d+)(?:-(?:(\d+):)?(\d+))?$/)
      if (!m) continue
      if (m[1]) chapter = Number(m[1])
      if (chapter === null) continue
      const startChapter = chapter
      const startVerse = Number(m[2])
      const endChapter = m[3] ? Number(m[3]) : startChapter
      const endVerse = m[4] ? Number(m[4]) : startVerse
      for (let c = startChapter; c <= endChapter; c++) {
        const ch = b.chapters.find((x) => x.chapter === c)
        if (!ch) continue
        const max = ch.verses[ch.verses.length - 1].verse
        const from = c === startChapter ? startVerse : 1
        const to = c === endChapter ? Math.min(endVerse, max) : max
        for (let v = from; v <= to; v++) out.add(`${name} ${c}:${v}`)
      }
      chapter = endChapter
    }
  }
  return out
}

for (const [index, event] of pass.events.entries()) {
  if (ids.has(event.id)) problems.push(`duplicate id: ${event.id}`)
  ids.add(event.id)

  if (event.order !== index + 1) problems.push(`${event.id}: order ${event.order} should be ${index + 1}`)
  const rank = PERIODS.indexOf(event.period)
  if (rank < 0) problems.push(`${event.id}: unknown period "${event.period}"`)
  else if (index > 0) {
    const previous = PERIODS.indexOf(pass.events[index - 1].period)
    if (previous > rank) problems.push(`${event.id}: period "${event.period}" appears after a later period`)
  }

  if (!event.accounts || event.accounts.length === 0) {
    problems.push(`${event.id}: no Gospel accounts`)
  } else {
    for (const account of event.accounts) {
      if (!GOSPELS.has(String(account.book).toLowerCase())) {
        problems.push(`${event.id}: account "${account.book}" is not one of the four Gospels (put it in crossRefs)`)
      }
      checkCitation(event.id, account.book, account.book, account.reference)
    }
  }

  for (const cross of event.crossRefs ?? []) {
    checkCitation(event.id, `cross-ref (${cross.kind})`, cross.book, cross.reference)
  }
}

// No event may retell another period's event: two events from different
// periods sharing >= 90% of the smaller verse set are duplicates.
const verseSets = pass.events.map((event) => ({ event, verses: versesOf(event) }))
for (let i = 0; i < verseSets.length; i++) {
  for (let j = i + 1; j < verseSets.length; j++) {
    const a = verseSets[i]
    const b = verseSets[j]
    if (a.event.period === b.event.period) continue
    const smaller = Math.min(a.verses.size, b.verses.size)
    if (smaller < 3) continue
    let shared = 0
    for (const verse of a.verses) if (b.verses.has(verse)) shared++
    if (shared / smaller >= 0.9) {
      problems.push(`duplicate across periods: "${a.event.title}" (${a.event.period}) ~ "${b.event.title}" (${b.event.period})`)
    }
  }
}

const art = JSON.parse(readFileSync('public/art/index.json', 'utf8'))
for (const id of Object.keys(art)) {
  if (!ids.has(id)) problems.push(`art index: "${id}" does not match any harmony event`)
}

if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}

const crossCount = pass.events.reduce((sum, event) => sum + (event.crossRefs?.length ?? 0), 0)
console.log(
  `ok: ${pass.events.length} events, ${crossCount} cross-references, no cross-period duplicates, all citations exist in the corpus`,
)
