// Validates the merged harmony: every cited chapter:verse must exist in the
// corpus, ids must be unique, and every event must cite at least one account.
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
    cache.set(s, JSON.parse(readFileSync(`public/data/bibles/bsb/${s}.json`, 'utf8')))
  }
  return cache.get(s)
}

const problems = []
const ids = new Set()

for (const event of pass.events) {
  if (ids.has(event.id)) problems.push(`duplicate id: ${event.id}`)
  ids.add(event.id)

  if (!event.accounts || event.accounts.length === 0) {
    problems.push(`${event.id}: no accounts`)
    continue
  }

  for (const account of event.accounts) {
    const b = book(account.book)
    let chapter = null

    for (const piece of account.reference.split(',')) {
      const range = piece.trim()
      // C:V, C:V-V, C:V-C:V, or a continuation like "19-24"
      const m = range.match(/^(?:(\d+):)?(\d+)(?:-(?:(\d+):)?(\d+))?$/)
      if (!m) {
        problems.push(`${event.id}: cannot parse "${range}"`)
        continue
      }
      if (m[1]) chapter = Number(m[1])
      const startChapter = chapter
      const startVerse = Number(m[2])
      const endChapter = m[3] ? Number(m[3]) : startChapter
      const endVerse = m[4] ? Number(m[4]) : startVerse

      const start = b.chapters.find((c) => c.chapter === startChapter)
      const end = b.chapters.find((c) => c.chapter === endChapter)
      if (!start) {
        problems.push(`${event.id}: ${account.book} chapter ${startChapter} does not exist`)
        continue
      }
      if (!end) {
        problems.push(`${event.id}: ${account.book} chapter ${endChapter} does not exist`)
        continue
      }
      const startMax = start.verses[start.verses.length - 1].verse
      const endMax = end.verses[end.verses.length - 1].verse
      const same = startChapter === endChapter
      if (startVerse < 1 || startVerse > startMax || endVerse < 1 || endVerse > endMax || (same && startVerse > endVerse)) {
        problems.push(
          `${event.id}: ${account.book} ${startChapter}:${startVerse}-${endChapter}:${endVerse} out of range (max ${same ? startMax : `${startMax} / ${endMax}`})`,
        )
      }
    }
  }
}

if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}

console.log(`ok: ${pass.events.length} events, all references exist in the corpus`)
