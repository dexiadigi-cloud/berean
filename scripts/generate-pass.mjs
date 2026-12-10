// Generates a pass with SubQ Savant over the whole canon.
//
//   node --env-file=.env scripts/generate-pass.mjs harmony --period "Birth and infancy"
//   node --env-file=.env scripts/generate-pass.mjs harmony --period "Birth and infancy" --dry-run
//
// The key is read from SUBQ_API_KEY and never printed or written anywhere.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const key = process.env.SUBQ_API_KEY
if (!key) {
  console.error('SUBQ_API_KEY is not set. See the README section "API key handling".')
  process.exit(1)
}

const args = process.argv.slice(2)
const task = args[0]
const getArg = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
const has = (name) => args.includes(`--${name}`)

const period = getArg('period', null)
const dryRun = has('dry-run')
const outDir = 'generated'

if (task !== 'harmony') {
  console.error('Usage: generate-pass.mjs harmony --period "<period>" [--dry-run]')
  process.exit(1)
}

// --- corpus -------------------------------------------------------------

const index = JSON.parse(readFileSync('public/data/bibles/index.json', 'utf8'))
const bsb = index.find((t) => t.id === 'bsb')
if (!bsb) {
  console.error('BSB is not built. Run: npm run corpus')
  process.exit(1)
}

const loadBook = (slug) => JSON.parse(readFileSync(join('public/data/bibles/bsb', `${slug}.json`), 'utf8'))
const renderBook = (book) =>
  `# ${book.name}\n` +
  book.chapters
    .map((chapter) => chapter.verses.map((verse) => `${chapter.chapter}:${verse.verse} ${verse.text}`).join('\n'))
    .join('\n')

const corpusScope = getArg('scope', 'canon')
const selectedBooks =
  corpusScope === 'gospels'
    ? bsb.books.filter((ref) => ['matthew', 'mark', 'luke', 'john'].includes(ref.slug))
    : bsb.books

const canonText = selectedBooks.map((ref) => renderBook(loadBook(ref.slug))).join('\n\n')
const canonTokens = Math.round(canonText.length / 4)

// --- prompt -------------------------------------------------------------

const scope = period ? `for one period only: "${period}"` : 'for the whole life of Jesus'

const prompt = `You are Berean, a whole-corpus Scripture workbench. The complete canon is in context.
Build the harmony of the four Gospels ${scope}.

Rules:
- Every event cites each Gospel that records it, with chapter:verse ranges. Never invent a reference.
- Order events chronologically.
- Where the accounts differ, set difficulty true and give a proposed harmonization using historical-grammatical interpretation. Say when a question is disputed.
- When the wider canon clarifies an event, add crossRefs (OT prophecy, exact Gospel quotations of the OT, NT commentary, echoes). Only cite passages you are confident exist.

Return ONLY JSON of this shape:
{"events":[{"id":string,"order":number,"period":string,"title":string,"summary":string,"accounts":[{"book":string,"reference":string,"note"?:string}],"crossRefs"?:[{"book":string,"reference":string,"kind":"prophecy"|"quotation"|"commentary"|"echo","note"?:string}],"difficulty"?:boolean,"harmonization"?:string}]}`

const body = {
  model: 'subq-savant-1.4',
  messages: [
    { role: 'system', content: prompt },
    { role: 'user', content: `# The canon\n\n${canonText}` },
  ],
  response_format: { type: 'json_object' },
  max_tokens: 32000,
  reasoning_effort: getArg('effort', 'low'),
  // Streaming keeps the connection alive: a 1M-token request can take minutes
  // before the first visible token, and a buffered request times out on
  // headers after 300s.
  stream: true,
}

console.log(`canon: ${selectedBooks.length} books, ~${canonTokens} tokens (scope: ${corpusScope})`)
console.log(`task: harmony${period ? ` · ${period}` : ''}`)

if (dryRun) {
  console.log('dry run - no request sent')
  process.exit(0)
}

// --- request ------------------------------------------------------------

const started = Date.now()
const res = await fetch('https://api.subq.ai/v1/chat/completions', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
  body: JSON.stringify(body),
  signal: AbortSignal.timeout(15 * 60 * 1000),
})

console.log(`status: ${res.status} (${Math.round((Date.now() - started) / 1000)}s)`)

if (!res.ok) {
  console.error((await res.text()).slice(0, 400))
  process.exit(1)
}

const raw = await res.text()

let content = ''
let usage = null
const anomalies = []
if (raw.includes('data:')) {
  for (const line of raw.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('data:')) continue
    const payload = trimmed.slice(5).trim()
    if (!payload || payload === '[DONE]') continue
    try {
      const event = JSON.parse(payload)
      if (event.error) anomalies.push(payload.slice(0, 300))
      const delta = event.choices?.[0]?.delta?.content
      if (delta) content += delta
      if (event.usage) usage = event.usage
    } catch {
      anomalies.push(payload.slice(0, 200))
    }
  }
} else {
  const data = JSON.parse(raw)
  content = data.choices?.[0]?.message?.content ?? ''
  usage = data.usage ?? null
}

if (typeof content !== 'string' || content.length === 0) {
  console.error('No content returned.')
  if (anomalies.length > 0) console.error('Stream diagnostics:', JSON.stringify(anomalies.slice(-3)))
  else console.error('Stream tail:', JSON.stringify(raw.slice(-400)))
  process.exit(1)
}

const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/)
const jsonText = fenced ? fenced[1].trim() : content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1)
const parsed = JSON.parse(jsonText)

mkdirSync(outDir, { recursive: true })
const slug = (period ?? 'all').toLowerCase().replace(/[^a-z0-9]+/g, '-')
const outPath = join(outDir, `harmony-${slug}${scope === 'gospels' ? '-gospels' : ''}.json`)
writeFileSync(
  outPath,
  JSON.stringify(
    { period, generatedAt: new Date().toISOString(), usage, promptTokenEstimate: canonTokens, events: parsed.events },
    null,
    2,
  ) + '\n',
)

console.log(`events: ${parsed.events?.length ?? 0}`)
console.log(`usage: ${JSON.stringify(usage ?? {})}`)
console.log(`saved: ${outPath}`)
