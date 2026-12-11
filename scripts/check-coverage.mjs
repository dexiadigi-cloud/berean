// Canonical coverage: every chapter of the four Gospels must be cited by at
// least one harmony event. A period-scoped generation can leave a whole
// chapter uncovered at the seams (John 5 and John 14-17 were), so this runs as
// part of `npm run harmony`.
import { readFileSync } from 'node:fs'

const harmony = JSON.parse(readFileSync('public/data/demo/harmony.json', 'utf8'))

const GOSPELS = ['matthew', 'mark', 'luke', 'john']

const covered = Object.fromEntries(GOSPELS.map((gospel) => [gospel, new Set()]))
for (const event of harmony.events) {
  for (const account of event.accounts ?? []) {
    const gospel = String(account.book).toLowerCase()
    if (!covered[gospel]) continue
    let chapter = null
    for (const piece of String(account.reference ?? '').split(',')) {
      const m = piece.trim().match(/^(?:(\d+):)?(\d+)(?:-(?:(\d+):)?(\d+))?$/)
      if (!m) continue
      if (m[1]) chapter = Number(m[1])
      if (chapter === null) continue
      const end = m[3] ? Number(m[3]) : chapter
      for (let c = chapter; c <= end; c++) covered[gospel].add(c)
      chapter = end
    }
  }
}

const problems = []
for (const gospel of GOSPELS) {
  const book = JSON.parse(readFileSync(`public/data/bibles/bsb/${gospel}.json`, 'utf8'))
  const missing = []
  for (let chapter = 1; chapter <= book.chapters.length; chapter++) {
    if (!covered[gospel].has(chapter)) missing.push(chapter)
  }
  console.log(`${gospel}: ${covered[gospel].size}/${book.chapters.length} chapters cited`)
  if (missing.length > 0) problems.push(`${gospel} has no events for chapter${missing.length === 1 ? '' : 's'} ${missing.join(', ')}`)
}

const crossBooks = new Set(
  harmony.events.flatMap((event) => (event.crossRefs ?? []).map((ref) => ref.book)),
)
console.log(`cross-references reach ${crossBooks.size} books of the canon`)

if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}
