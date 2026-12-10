// Remaps public/art/index.json (keyed by old event ids) onto the current
// harmony events, by title or shared Scripture reference.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const PARTS = 'harmony-parts'
const ART = 'public/art/index.json'
const HARMONY = 'public/data/demo/harmony.json'

const titleKey = (title) =>
  String(title ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/^the /, '')
    .trim()

const art = JSON.parse(readFileSync(ART, 'utf8'))
const current = JSON.parse(readFileSync(HARMONY, 'utf8')).events

const oldById = new Map()
for (const file of readdirSync(PARTS)) {
  if (!file.endsWith('.json') || file.startsWith('_')) continue
  const part = JSON.parse(readFileSync(join(PARTS, file), 'utf8'))
  for (const event of part.events ?? []) oldById.set(event.id, event)
}

function findMatch(oldEvent) {
  const title = titleKey(oldEvent.title)
  const byTitle = current.find((event) => titleKey(event.title) === title)
  if (byTitle) return byTitle

  const references = new Set(
    (oldEvent.accounts ?? []).map((account) => `${account.book.toLowerCase()} ${account.reference}`),
  )
  return current.find((event) =>
    (event.accounts ?? []).some((account) => references.has(`${account.book.toLowerCase()} ${account.reference}`)),
  )
}

const next = {}
const used = new Set()
let mapped = 0
const unmapped = []

for (const [oldId, credit] of Object.entries(art)) {
  // already remapped by a previous run
  if (current.some((event) => event.id === oldId)) {
    next[oldId] = credit
    used.add(oldId)
    mapped += 1
    continue
  }
  const oldEvent = oldById.get(oldId)
  const match = oldEvent ? findMatch(oldEvent) : undefined
  if (match && !used.has(match.id)) {
    next[match.id] = credit
    used.add(match.id)
    mapped += 1
  } else {
    unmapped.push(oldId)
  }
}

writeFileSync(ART, JSON.stringify(next, null, 2) + '\n')
console.log(`mapped ${mapped} of ${Object.keys(art).length} engravings`)
if (unmapped.length > 0) console.log(`unmapped: ${unmapped.join(', ')}`)
