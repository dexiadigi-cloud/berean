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
const focus = getArg('focus', null)
const passages = getArg('passages', null)
const dryRun = has('dry-run')
const outDir = 'generated'

if (!['harmony', 'chronicle', 'forge'].includes(task)) {
  console.error('Usage: generate-pass.mjs <harmony|chronicle|forge> [--period "<period>"] [--focus N-M] [--dry-run]')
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

// The diary is the Chronicle lens's own material; it rides after the canon.
const diaryEntries =
  task === 'chronicle' ? JSON.parse(readFileSync('public/data/chronicle/entries.json', 'utf8')).entries : null
const diaryText = diaryEntries ? diaryEntries.map((entry) => `${entry.date} ${entry.text}`).join('\n\n') : ''

// The world bible is the Forge lens's own material.
const worldBible = task === 'forge' ? JSON.parse(readFileSync('public/data/demo/forge.json', 'utf8')).worldBible : null
const worldBibleText = worldBible ? JSON.stringify(worldBible, null, 2) : ''

const contextTokens = Math.round((canonText.length + diaryText.length + worldBibleText.length) / 4)

// --- focused slice -------------------------------------------------------

// --focus N-M regenerates only events N..M (1-based, in period order) of an
// existing period, so a period that exceeds the output cap can be rebuilt in
// slices. Merge the slices with scripts/merge-slices.mjs, then accept the
// merged file with scripts/accept-harmony.mjs.
let focusRange = null
let focusEvents = []
if (focus) {
  if (task !== 'harmony') {
    console.error('--focus is only supported for harmony passes.')
    process.exit(1)
  }
  if (passages) {
    console.error('Use either --focus or --passages, not both.')
    process.exit(1)
  }
  if (!period) {
    console.error('--focus needs --period.')
    process.exit(1)
  }
  const match = String(focus).match(/^(\d+)-(\d+)$/)
  if (!match) {
    console.error('--focus expects a range like 1-11.')
    process.exit(1)
  }
  const from = Number(match[1])
  const to = Number(match[2])
  const harmony = JSON.parse(readFileSync('public/data/demo/harmony.json', 'utf8'))
  const periodEvents = harmony.events.filter((event) => event.period === period)
  if (periodEvents.length === 0) {
    console.error(`No shipped events for period "${period}".`)
    process.exit(1)
  }
  if (from < 1 || to < from || to > periodEvents.length) {
    console.error(`Range out of bounds: "${period}" has ${periodEvents.length} events.`)
    process.exit(1)
  }
  focusRange = { from, to, total: periodEvents.length }
  focusEvents = periodEvents.slice(from - 1, to)
}

if (passages) {
  if (task !== 'harmony') {
    console.error('--passages is only supported for harmony passes.')
    process.exit(1)
  }
  if (!period) {
    console.error('--passages needs --period.')
    process.exit(1)
  }
}

// --- prompt -------------------------------------------------------------

// Each period owns a span of the Gospel narrative. Without explicit bounds a
// pass either repeats a neighbouring period's events or skips material at the
// seam (John 5 was skipped, the passion was generated twice).
const PERIOD_BOUNDS = {
  'Birth and infancy': 'Matthew 1-2 and Luke 1-2 (through the boy in the temple)',
  Preparation: "Matthew 3-4:11, Mark 1:1-13, Luke 3-4:13 and John 1:19-4:54 (John's ministry through the early Judean ministry)",
  'Galilean ministry': 'Matthew 4:12-17:23, Mark 1:14-9:32, Luke 4:14-9:45 and John 5-6',
  'Journey to Jerusalem': 'Luke 9:51-19:27 and John 7-11 (the travel narrative and the Judean feasts)',
  'Passion week': 'Matthew 21-26:35, Mark 11-14:31, Luke 19:28-22:38 and John 12-17 (triumphal entry through the upper-room discourse)',
  'Betrayal and trials': 'Matthew 26:36-27:31, Mark 14:32-15:20, Luke 22:39-23:25 and John 18',
  'Crucifixion and burial': 'Matthew 27:32-66, Mark 15:21-47, Luke 23:26-56 and John 19',
  Resurrection: 'Matthew 28, Mark 16, Luke 24 and John 20-21',
}
const bounds = period ? PERIOD_BOUNDS[period] : undefined
const boundsBlock = bounds
  ? `\n\nStay inside this period's span: ${bounds}. Omit events that belong to another period - other passes cover them.`
  : ''

const scope = period ? `for one period only: "${period}"` : 'for the whole life of Jesus'
const passagesBlock = passages
  ? `

This is a gap-fill: the rest of this period already has events. These passages have none yet: ${passages}. Return events covering exactly them - nothing outside - and cite them directly.`
  : ''
const focusBlock = focusRange
  ? `

This is a focused slice of that period: regenerate only events ${focusRange.from}-${focusRange.to} of ${focusRange.total}, in narrative order. The events currently in that span are:
${focusEvents
  .map(
    (event, i) =>
      `${focusRange.from + i}. ${event.title} (${(event.accounts ?? [])
        .map((account) => `${account.book} ${account.reference}`)
        .join('; ')})`,
  )
  .join('\n')}

Cover that same span: keep each event's title when it is the same event, correct and complete its citations from the whole canon, and split or merge events only when the text clearly warrants it. Number "order" from 1 inside your response.`
  : ''

const harmonyPrompt = `You are Berean, a whole-corpus Scripture workbench. The complete canon is in context.
Build the harmony of the four Gospels ${scope}.${boundsBlock}

Rules:
- Every event cites each Gospel that records it, with chapter:verse ranges. Never invent a reference.
- Order events chronologically.
- Where the accounts differ, set difficulty true and give a proposed harmonization using historical-grammatical interpretation. Say when a question is disputed.
- When the wider canon clarifies an event, add crossRefs (OT prophecy, exact Gospel quotations of the OT, NT commentary, echoes). Only cite passages you are confident exist.${focusBlock}${passagesBlock}

Return ONLY JSON of this shape:
{"events":[{"id":string,"order":number,"period":string,"title":string,"summary":string,"accounts":[{"book":string,"reference":string,"note"?:string}],"crossRefs"?:[{"book":string,"reference":string,"kind":"prophecy"|"quotation"|"commentary"|"echo","note"?:string}],"difficulty"?:boolean,"harmonization"?:string}]}`

const chroniclePrompt = `You are Berean, a whole-corpus Scripture workbench. The complete canon and the whole diary of David Brainerd are in context.
Build the Chronicle pass: theme threads traced across the diary, and an answered-prayer ledger.

Rules:
- Every point cites an exact diary date (YYYY-MM-DD) and a quote copied verbatim from that day's entry. Never paraphrase a quote, never invent a date.
- Copy quotes character for character and keep each under 25 words. If you cannot copy an exact phrase, pick a shorter one you can.
- A theme's from/to are its first and last point dates.
- Give every theme 3-5 echoes, spread across the canon (Law, Prophets, Writings, Gospels, Epistles), each with a one-line note on why the diary text echoes it. Only cite passages you are confident exist in the canon.
- Each prayer is one request, with a status: longing, pleading, partly-answered, resolved or unresolved.
- Ids are short lowercase slugs, unique across themes and prayers.
- Give 5 themes and 5 prayers.

Return ONLY JSON of this shape:
{"themes":[{"id":string,"title":string,"summary":string,"from":string,"to":string,"points":[{"date":string,"quote":string}],"echoes"?:[{"book":string,"reference":string,"kind"?: "prophecy"|"quotation"|"commentary"|"echo","note"?:string}]}],"prayers":[{"id":string,"request":string,"status":"longing"|"pleading"|"partly-answered"|"resolved"|"unresolved","summary":string,"entries":[{"date":string,"quote":string}]}]}`

const forgePrompt = `You are Berean, a whole-corpus Scripture workbench. The complete canon and a world bible are in context.
Build the Forge pass: a five-beat outline, then two drafts of one scene, each checked against the canon.

Rules:
- Stay inside the world bible: characters, setting and timeline are as given. No supernatural events beyond those recorded in Scripture.
- Also return the world bible itself, completed and consistent with the one in context: title, one-paragraph summary, concrete facts (people, place, year, what is fiction), and the timeline year.
- Outline: exactly 5 beats with ids beat-1..beat-5, a title, a one-sentence summary, and status "drafted" for the beat you write, "planned" for the rest.
- Drafts: Draft 1 and Draft 2 of that same beat. Each has prose paragraphs and checks annotating the claims in the prose.
- Draft 1 contains exactly one contradiction: a proverb or claim that sounds biblical but contradicts the canon. Draft 2 resolves it by quoting the letter itself, so its contradiction count is 0.
- Every check cites the passages it judges. Never invent a reference. verdict: "aligned" (agrees with the canon), "allusion" (echoes without quoting), "invented" (fiction the canon does not speak to), "contradiction" (contradicts the canon).
- Draw on the whole canon, not one book: cite several different books across the checks.
- A check's "text" is the prose sentence it judges, copied from the draft; "voice" is narrator or character.
- Each draft's summary counts must equal its checks by verdict.

Return ONLY JSON of this shape:
{"title":string,"worldBible":{"title":string,"summary":string,"facts":[string],"timeline"?:{"year":number,"label":string}},"outline":[{"id":string,"title":string,"summary":string,"status":"planned"|"drafted"}],"drafts":[{"id":string,"beatId":string,"label":string,"note":string,"paragraphs":[string],"checks":[{"id":string,"text":string,"verdict":"aligned"|"allusion"|"invented"|"contradiction","note"?:string,"references":[{"book":string,"reference":string}],"voice"?: "narrator"|"character"}],"summary":{"aligned":number,"allusion":number,"invented":number,"contradiction":number}}]}`

const prompt = task === 'harmony' ? harmonyPrompt : task === 'chronicle' ? chroniclePrompt : forgePrompt

const body = {
  model: 'subq-savant-1.4',
  messages: [
    { role: 'system', content: prompt },
    {
      role: 'user',
      content: `# The canon\n\n${canonText}${diaryText ? `\n\n# The diary of David Brainerd\n\n${diaryText}` : ''}${worldBibleText ? `\n\n# The world bible\n\n${worldBibleText}` : ''}`,
    },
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
console.log(
  `task: ${task}${period ? ` · ${period}` : ''}${focusRange ? ` · focus ${focusRange.from}-${focusRange.to} of ${focusRange.total}` : ''}`,
)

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

const shapeOk =
  task === 'harmony'
    ? Array.isArray(parsed.events)
    : task === 'chronicle'
      ? Array.isArray(parsed.themes) && Array.isArray(parsed.prayers)
      : Array.isArray(parsed.outline) && Array.isArray(parsed.drafts)
if (!shapeOk) {
  console.error(`The response is missing the expected ${task} fields.`)
  process.exit(1)
}

mkdirSync(outDir, { recursive: true })
const slug = (period ?? 'all').toLowerCase().replace(/[^a-z0-9]+/g, '-')
const focusSlug = focusRange ? `-focus-${focusRange.from}-${focusRange.to}` : ''
const passagesSlug = passages
  ? `-passages-${String(passages).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`
  : ''
const outPath = join(
  outDir,
  `${task}-${slug}${focusSlug}${passagesSlug}${corpusScope === 'gospels' ? '-gospels' : ''}.json`,
)
const pass =
  task === 'harmony'
    ? { events: parsed.events }
    : task === 'chronicle'
      ? { themes: parsed.themes, prayers: parsed.prayers }
      : { title: parsed.title, worldBible: parsed.worldBible, outline: parsed.outline, drafts: parsed.drafts }
writeFileSync(
  outPath,
  JSON.stringify(
    {
      period,
      ...(focusRange ? { focus: { from: focusRange.from, to: focusRange.to, total: focusRange.total } } : {}),
      generatedAt: new Date().toISOString(),
      usage,
      promptTokenEstimate: contextTokens,
      ...pass,
    },
    null,
    2,
  ) + '\n',
)

console.log(
  task === 'harmony'
    ? `events: ${parsed.events?.length ?? 0}`
    : task === 'chronicle'
      ? `themes: ${parsed.themes?.length ?? 0} · prayers: ${parsed.prayers?.length ?? 0}`
      : `beats: ${parsed.outline?.length ?? 0} · drafts: ${parsed.drafts?.length ?? 0}`,
)
console.log(`usage: ${JSON.stringify(usage ?? {})}`)
console.log(`saved: ${outPath}`)
