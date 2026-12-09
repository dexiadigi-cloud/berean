// Second-pass audit: Savant re-reads each harmony event against the passages
// it cites. Advisory on "uncertain", blocking on "mismatch".
import { chatComplete, type ChatMessage, type ProviderConfig } from './providers'
import type { HarmonyEvent } from '../types'

export type AuditVerdict = 'confirmed' | 'uncertain' | 'mismatch'

export interface AuditFinding {
  eventId: string
  verdict: AuditVerdict
  note?: string
  correction?: string
}

export interface AuditReport {
  findings: AuditFinding[]
  confirmed: number
  uncertain: number
  mismatch: number
}

export const AUDIT_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    audits: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          eventId: { type: 'string' },
          verdict: { type: 'string', enum: ['confirmed', 'uncertain', 'mismatch'] },
          note: { type: 'string' },
          correction: { type: 'string' },
        },
        required: ['eventId', 'verdict'],
      },
    },
  },
  required: ['audits'],
}

const AUDIT_PROMPT = `You are Berean's auditor, a second pair of eyes over a Gospel harmony.

You will receive the complete text of the four Gospels, then a proposed harmony. Each event has a summary and a list of cited passages.

For every event:
- Read each cited passage in the corpus.
- Decide whether that passage records the event described.
- "confirmed": every citation clearly records it (or a recognizable part of it).
- "uncertain": the citation is plausible but not clear, or records only a related scene.
- "mismatch": a citation does not record the event at all.

Do not reward or punish wording differences: the summary is a paraphrase. Judge the event, not the phrasing. Be strict about references and charitable about paraphrase. Never invent a reference. For anything not confirmed, give a one-sentence note, and if you are confident of the right reference, a correction such as "Matthew 8:5-13".

Return ONLY JSON: {"audits":[{"eventId":string,"verdict":"confirmed"|"uncertain"|"mismatch","note"?:string,"correction"?:string}]}`

function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (fenced) return fenced[1].trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  return start >= 0 && end > start ? text.slice(start, end + 1) : text
}

export function buildAuditMessages(events: HarmonyEvent[], corpus: string): ChatMessage[] {
  const harmony = events
    .map(
      (event) =>
        `- ${event.id} | ${event.title} | ${event.summary} | ${event.accounts
          .map((a) => `${a.book} ${a.reference}`)
          .join('; ')}`,
    )
    .join('\n')

  return [
    { role: 'system', content: AUDIT_PROMPT },
    { role: 'user', content: `# The four Gospels\n\n${corpus}\n\n# Proposed harmony\n\n${harmony}` },
  ]
}

export async function auditHarmony(opts: {
  provider: ProviderConfig
  events: HarmonyEvent[]
  corpus: string
}): Promise<AuditReport> {
  const content = await chatComplete({
    config: opts.provider,
    messages: buildAuditMessages(opts.events, opts.corpus),
    jsonSchema: AUDIT_SCHEMA,
  })

  const parsed = JSON.parse(extractJson(content)) as { audits?: unknown }
  if (!Array.isArray(parsed.audits)) throw new Error('The audit returned no findings.')

  const findings: AuditFinding[] = []
  for (const raw of parsed.audits) {
    const item = raw as Partial<AuditFinding>
    if (!item.eventId || !item.verdict) continue
    if (!['confirmed', 'uncertain', 'mismatch'].includes(item.verdict)) continue
    findings.push({
      eventId: item.eventId,
      verdict: item.verdict,
      note: item.note,
      correction: item.correction,
    })
  }

  if (findings.length === 0) throw new Error('The audit returned no usable findings.')

  return {
    findings,
    confirmed: findings.filter((f) => f.verdict === 'confirmed').length,
    uncertain: findings.filter((f) => f.verdict === 'uncertain').length,
    mismatch: findings.filter((f) => f.verdict === 'mismatch').length,
  }
}
