// Validates a Forge pass: ids are unique, beats and drafts are well formed,
// each draft's summary matches its checks by verdict, Draft 1 carries a
// contradiction and the last draft resolves them all, and every Scripture
// citation in a check exists in the corpus.
//
//   node scripts/check-forge.mjs                        # the shipped pass
//   node scripts/check-forge.mjs generated/forge-all.json
import { readFileSync } from 'node:fs'
import { checkCitation } from './lib/citations.mjs'

const file = process.argv[2] ?? 'public/data/demo/forge.json'
const pass = JSON.parse(readFileSync(file, 'utf8'))

const VERDICTS = ['aligned', 'allusion', 'invented', 'contradiction']
const problems = []
const ids = new Set()

if (!pass.title) problems.push('no title')
if (pass.worldBible) {
  if (!pass.worldBible.title) problems.push('world bible has no title')
  if (!pass.worldBible.summary) problems.push('world bible has no summary')
  if (!Array.isArray(pass.worldBible.facts) || pass.worldBible.facts.length === 0) problems.push('world bible has no facts')
}

const outlineIds = new Set()
for (const beat of pass.outline ?? []) {
  const id = beat.id ?? '(no id)'
  if (ids.has(id)) problems.push(`duplicate id: ${id}`)
  ids.add(id)
  outlineIds.add(id)
  if (!beat.title) problems.push(`${id}: no title`)
  if (!beat.summary) problems.push(`${id}: no summary`)
  if (!['planned', 'drafted'].includes(beat.status)) problems.push(`${id}: bad status "${beat.status}"`)
}
if ((pass.outline ?? []).length === 0) problems.push('no outline beats')

const drafts = pass.drafts ?? []
if (drafts.length < 2) problems.push('need at least two drafts')

const draftedBeats = new Set((pass.outline ?? []).filter((beat) => beat.status === 'drafted').map((beat) => beat.id))
if (draftedBeats.size === 0) problems.push('no beat is marked drafted')

let firstContradictions = 0
let lastContradictions = 0
drafts.forEach((draft, i) => {
  const id = draft.id ?? '(no id)'
  if (ids.has(id)) problems.push(`duplicate id: ${id}`)
  ids.add(id)
  if (draft.beatId && !outlineIds.has(draft.beatId)) problems.push(`${id}: beatId "${draft.beatId}" is not in the outline`)
  if (draft.beatId && !draftedBeats.has(draft.beatId)) problems.push(`${id}: beatId "${draft.beatId}" is not a drafted beat`)
  if (!draft.label) problems.push(`${id}: no label`)
  if ((draft.paragraphs ?? []).length === 0) problems.push(`${id}: no paragraphs`)
  const prose = (draft.paragraphs ?? []).join('\n')

  const counts = { aligned: 0, allusion: 0, invented: 0, contradiction: 0 }
  const checks = draft.checks ?? []
  if (checks.length === 0) problems.push(`${id}: no checks`)
  const checkIds = new Set()
  for (const check of checks) {
    const cid = check.id ?? '(no id)'
    if (checkIds.has(cid)) problems.push(`${id}: duplicate check id: ${cid}`)
    checkIds.add(cid)
    if (!VERDICTS.includes(check.verdict)) problems.push(`${cid}: bad verdict "${check.verdict}"`)
    else counts[check.verdict]++
    if (!check.text) problems.push(`${cid}: no text`)
    else if (!prose.includes(check.text)) problems.push(`${cid}: text is not in the draft prose`)
    for (const ref of check.references ?? []) {
      checkCitation(problems, cid, 'reference', ref.book, ref.reference)
    }
  }

  for (const verdict of VERDICTS) {
    if ((draft.summary?.[verdict] ?? 0) !== counts[verdict]) {
      problems.push(`${id}: summary ${verdict} is ${draft.summary?.[verdict] ?? 0} but the checks count ${counts[verdict]}`)
    }
  }

  if (i === 0) firstContradictions = counts.contradiction
  if (i === drafts.length - 1) lastContradictions = counts.contradiction
})

if (drafts.length >= 2 && firstContradictions !== 1) problems.push('Draft 1 must contain exactly one contradiction')
if (drafts.length >= 2 && lastContradictions !== 0) problems.push('the last draft must resolve every contradiction')

const citedBooks = new Set(
  drafts.flatMap((draft) => (draft.checks ?? []).flatMap((check) => (check.references ?? []).map((ref) => ref.book))),
)
if (drafts.length > 0 && citedBooks.size < 5) {
  problems.push(`checks cite only ${citedBooks.size} canon books; draw on the whole canon (at least 5)`)
}

if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}

const checks = drafts.reduce((sum, draft) => sum + (draft.checks?.length ?? 0), 0)
console.log(`ok: ${(pass.outline ?? []).length} beats, ${drafts.length} drafts, ${checks} checks, all citations exist in the corpus`)