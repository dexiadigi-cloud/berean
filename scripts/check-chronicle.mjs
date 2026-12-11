// Validates a Chronicle pass: ids are unique, every date is a diary date,
// every quote is verbatim from that date's entry, theme from/to match their
// points, prayer statuses are known, and every Scripture echo exists in the
// corpus.
//
//   node scripts/check-chronicle.mjs                        # the shipped pass
//   node scripts/check-chronicle.mjs generated/chronicle-all.json
import { readFileSync } from 'node:fs'
import { loadDiary, normalizeQuote } from './lib/chronicle.mjs'
import { checkCitation as checkScriptureCitation } from './lib/citations.mjs'

const file = process.argv[2] ?? 'public/data/demo/chronicle.json'
const pass = JSON.parse(readFileSync(file, 'utf8'))
const { normalized: diaryText } = loadDiary()

const STATUSES = new Set(['longing', 'pleading', 'partly-answered', 'resolved', 'unresolved'])

const problems = []
const ids = new Set()

const checkCitation = (id, label, bookName, reference) =>
  checkScriptureCitation(problems, id, label, bookName, reference)

// --- points ---------------------------------------------------------------

function checkPoint(id, label, point) {
  const date = String(point?.date ?? '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    problems.push(`${id}: ${label}: bad date "${date}"`)
    return
  }
  const text = diaryText.get(date)
  if (text === undefined) {
    problems.push(`${id}: ${label}: ${date} is not a diary date`)
    return
  }
  const quote = normalizeQuote(point?.quote ?? '')
  if (!quote) {
    problems.push(`${id}: ${label}: empty quote for ${date}`)
  } else if (!text.includes(quote)) {
    problems.push(`${id}: ${label}: quote not found in ${date}: "${String(point.quote).slice(0, 70)}..."`)
  }
}

// --- themes ---------------------------------------------------------------

if ((pass.themes ?? []).length === 0) problems.push('no themes')
if ((pass.prayers ?? []).length === 0) problems.push('no prayers')

for (const theme of pass.themes ?? []) {
  const id = theme.id ?? '(no id)'
  if (ids.has(id)) problems.push(`duplicate id: ${id}`)
  ids.add(id)
  if (!theme.title) problems.push(`${id}: no title`)
  if (!theme.summary) problems.push(`${id}: no summary`)

  const points = theme.points ?? []
  if (points.length === 0) {
    problems.push(`${id}: no points`)
  } else {
    points.forEach((point, i) => checkPoint(id, `point ${i + 1}`, point))
    if (theme.from !== points[0]?.date)
      problems.push(`${id}: from "${theme.from}" is not the first point (${points[0]?.date})`)
    if (theme.to !== points[points.length - 1]?.date)
      problems.push(`${id}: to "${theme.to}" is not the last point (${points[points.length - 1]?.date})`)
  }

  for (const echo of theme.echoes ?? []) {
    checkCitation(id, `echo`, echo.book, echo.reference)
  }
  if ((theme.echoes ?? []).length < 2) problems.push(`${id}: fewer than 2 Scripture echoes`)
}

const echoBooks = new Set((pass.themes ?? []).flatMap((theme) => (theme.echoes ?? []).map((echo) => echo.book)))
if ((pass.themes ?? []).length > 0 && echoBooks.size < 8) {
  problems.push(`echoes reach only ${echoBooks.size} canon books; need at least 8`)
}

// --- prayers --------------------------------------------------------------

for (const prayer of pass.prayers ?? []) {
  const id = prayer.id ?? '(no id)'
  if (ids.has(id)) problems.push(`duplicate id: ${id}`)
  ids.add(id)
  if (!prayer.request) problems.push(`${id}: no request`)
  if (!prayer.summary) problems.push(`${id}: no summary`)
  if (!STATUSES.has(prayer.status)) problems.push(`${id}: unknown status "${prayer.status}"`)

  const points = prayer.entries ?? []
  if (points.length === 0) problems.push(`${id}: no entries`)
  points.forEach((point, i) => checkPoint(id, `entry ${i + 1}`, point))
}

if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}

const echoes = (pass.themes ?? []).reduce((sum, theme) => sum + (theme.echoes?.length ?? 0), 0)
console.log(
  `ok: ${(pass.themes ?? []).length} themes, ${(pass.prayers ?? []).length} prayers, ${echoes} echoes, all dates and quotes are in the diary`,
)
