// Validates a generated Chronicle pass and promotes it into the app.
//
//   node scripts/accept-chronicle.mjs generated/chronicle-all.json
//
// Ids are normalized to unique slugs, theme from/to are taken from the first
// and last point, and the shipped metadata (source, range, entry count) is
// kept. If validation fails, the previous pass is restored.
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { loadDiary, normalizeQuote } from './lib/chronicle.mjs'

const file = process.argv[2]
if (!file) {
  console.error('Usage: node scripts/accept-chronicle.mjs <generated file>')
  process.exit(1)
}

const generated = JSON.parse(readFileSync(file, 'utf8'))
const rawThemes = Array.isArray(generated.themes) ? generated.themes : []
const rawPrayers = Array.isArray(generated.prayers) ? generated.prayers : []

if (rawThemes.length === 0 || rawPrayers.length === 0) {
  console.error('The generated file has no themes or no prayers.')
  process.exit(1)
}

const outPath = 'public/data/demo/chronicle.json'
const current = JSON.parse(readFileSync(outPath, 'utf8'))

const slugify = (value) =>
  String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

const usedIds = new Set()
function uniqueId(raw, fallback) {
  const base = slugify(raw) || fallback
  let id = base
  let n = 2
  while (usedIds.has(id)) id = `${base}-${n++}`
  usedIds.add(id)
  return id
}

const { normalized: diaryText } = loadDiary()
const byDate = (a, b) => a.date.localeCompare(b.date)

// The quote is ground truth and the date is derived from it: when a point's
// date does not contain its quote but exactly one diary entry does, move the
// point to that date. Ambiguous or unknown quotes are left for the check to
// reject.
function repairPoint(id, label, point) {
  const date = String(point.date)
  const quote = String(point.quote)
  const normalized = normalizeQuote(quote)
  if (!normalized || diaryText.get(date)?.includes(normalized)) return { date, quote }
  const hits = [...diaryText].filter(([, text]) => text.includes(normalized)).map(([entryDate]) => entryDate)
  const unique = [...new Set(hits)]
  if (unique.length === 1) {
    console.warn(`${id}: ${label}: date ${date} -> ${unique[0]} (the quote is from there)`)
    return { date: unique[0], quote }
  }
  return { date, quote }
}

const themes = rawThemes.map((theme, i) => {
  const id = uniqueId(theme.id, `theme-${i + 1}`)
  const points = (theme.points ?? [])
    .map((point, j) => repairPoint(id, `point ${j + 1}`, point))
    .sort(byDate)
  const echoes = (theme.echoes ?? []).map((echo) => ({
    book: String(echo.book),
    reference: String(echo.reference),
    ...(echo.note ? { note: String(echo.note) } : {}),
  }))
  return {
    id,
    title: String(theme.title ?? `Theme ${i + 1}`),
    summary: String(theme.summary ?? ''),
    from: points[0]?.date ?? '',
    to: points[points.length - 1]?.date ?? '',
    points,
    ...(echoes.length > 0 ? { echoes } : {}),
  }
})

const prayers = rawPrayers.map((prayer, i) => {
  const id = uniqueId(prayer.id, `prayer-${i + 1}`)
  return {
    id,
    request: String(prayer.request ?? `Prayer ${i + 1}`),
    // Kept raw so the check can reject an unknown status instead of it being
    // silently coerced.
    status: prayer.status,
    summary: String(prayer.summary ?? ''),
    entries: (prayer.entries ?? [])
      .map((point, j) => repairPoint(id, `entry ${j + 1}`, point))
      .sort(byDate),
  }
})

const next = {
  ...current,
  generatedBy: 'SubQ Savant · subq-savant-1.4 · live API pass',
  generatedAt: new Date().toISOString(),
  corpusTokens: generated.usage?.prompt_tokens ?? generated.promptTokenEstimate ?? current.corpusTokens,
  themes,
  prayers,
}

writeFileSync(`${outPath}.tmp`, JSON.stringify(next, null, 2) + '\n')

const result = spawnSync('node', ['scripts/check-chronicle.mjs', `${outPath}.tmp`], { encoding: 'utf8' })
if (result.status !== 0) {
  rmSync(`${outPath}.tmp`, { force: true })
  console.error(result.stdout)
  console.error(result.stderr)
  console.error('Rejected: the generated pass failed validation. Previous state kept.')
  process.exit(1)
}

renameSync(`${outPath}.tmp`, outPath)
console.log(result.stdout)
console.log(
  `accepted ${themes.length} themes and ${prayers.length} prayers · prompt tokens: ${next.corpusTokens ?? 'unknown'}`,
)
