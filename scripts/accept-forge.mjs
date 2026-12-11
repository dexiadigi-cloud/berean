// Validates a generated Forge pass and promotes it into the app.
//
//   node scripts/accept-forge.mjs generated/forge-all.json
//
// Ids are normalized to unique slugs, per-draft summaries are recomputed from
// the checks, and the shipped world bible is kept (it is the brief, not the
// output). If validation fails, the previous pass is restored.
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const file = process.argv[2]
if (!file) {
  console.error('Usage: node scripts/accept-forge.mjs <generated file>')
  process.exit(1)
}

const generated = JSON.parse(readFileSync(file, 'utf8'))
const rawOutline = Array.isArray(generated.outline) ? generated.outline : []
const rawDrafts = Array.isArray(generated.drafts) ? generated.drafts : []

if (rawOutline.length === 0 || rawDrafts.length < 2) {
  console.error('The generated file needs an outline and at least two drafts.')
  process.exit(1)
}

const outPath = 'public/data/demo/forge.json'
const current = JSON.parse(readFileSync(outPath, 'utf8'))

const VERDICTS = ['aligned', 'allusion', 'invented', 'contradiction']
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

const outline = rawOutline.map((beat, i) => ({
  id: uniqueId(beat.id, `beat-${i + 1}`),
  title: String(beat.title ?? `Beat ${i + 1}`),
  summary: String(beat.summary ?? ''),
  status: beat.status === 'drafted' ? 'drafted' : 'planned',
}))

const outlineIds = new Set(outline.map((beat) => beat.id))

const drafts = rawDrafts.map((draft, i) => {
  const checks = (draft.checks ?? []).map((check, j) => {
    const references = (check.references ?? []).map((ref) => ({
      book: String(ref.book),
      reference: String(ref.reference),
    }))
    return {
      id: uniqueId(check.id, `check-${i + 1}-${j + 1}`),
      text: String(check.text ?? ''),
      // Kept raw so the check can reject an unknown verdict instead of it
      // being silently relabelled.
      verdict: check.verdict,
      ...(check.note ? { note: String(check.note) } : {}),
      references,
      ...(check.voice === 'narrator' || check.voice === 'character' ? { voice: check.voice } : {}),
    }
  })
  const summary = Object.fromEntries(VERDICTS.map((verdict) => [verdict, 0]))
  for (const check of checks) if (check.verdict in summary) summary[check.verdict]++

  let beatId
  if (draft.beatId) {
    beatId = slugify(draft.beatId)
    if (!outlineIds.has(beatId)) {
      console.error(`draft ${i + 1}: beatId "${draft.beatId}" does not match an outline beat.`)
      process.exit(1)
    }
  }

  return {
    id: uniqueId(draft.id, `draft-${i + 1}`),
    ...(beatId ? { beatId } : {}),
    label: String(draft.label ?? `Draft ${i + 1}`),
    note: String(draft.note ?? ''),
    paragraphs: (draft.paragraphs ?? []).map((paragraph) => String(paragraph)),
    checks,
    summary,
  }
})

const next = {
  ...current,
  title: String(generated.title ?? current.title),
  // A regenerated world bible replaces the brief only when it is complete.
  worldBible:
    generated.worldBible?.title && generated.worldBible?.summary && Array.isArray(generated.worldBible?.facts) && generated.worldBible.facts.length > 0
      ? {
          ...current.worldBible,
          ...generated.worldBible,
          facts: generated.worldBible.facts.map((fact) => String(fact)),
        }
      : current.worldBible,
  outline,
  drafts,
  generatedBy: 'SubQ Savant · subq-savant-1.4 · live API pass',
  generatedAt: new Date().toISOString(),
  corpusTokens: generated.usage?.prompt_tokens ?? generated.promptTokenEstimate ?? current.corpusTokens,
}

writeFileSync(`${outPath}.tmp`, JSON.stringify(next, null, 2) + '\n')

const result = spawnSync('node', ['scripts/check-forge.mjs', `${outPath}.tmp`], { encoding: 'utf8' })
if (result.status !== 0) {
  rmSync(`${outPath}.tmp`, { force: true })
  console.error(result.stdout)
  console.error(result.stderr)
  console.error('Rejected: the generated pass failed validation. Previous state kept.')
  process.exit(1)
}

renameSync(`${outPath}.tmp`, outPath)
console.log(result.stdout)
console.log(`accepted "${next.title}" · prompt tokens: ${next.corpusTokens ?? 'unknown'}`)
