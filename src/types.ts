export interface Verse {
  verse: number
  text: string
}

export interface Chapter {
  chapter: number
  verses: Verse[]
}

export interface Book {
  name: string
  chapters: Chapter[]
}

export interface BookRef {
  slug: string
  name: string
}

export interface TranslationIndex {
  id: string
  name: string
  books: BookRef[]
}

export interface HarmonyAccount {
  book: string
  reference: string
  note?: string
}

export interface CrossRef {
  book: string
  reference: string
  kind: 'prophecy' | 'quotation' | 'commentary' | 'echo'
  note?: string
}

export interface HarmonyEvent {
  id: string
  order: number
  period: string
  title: string
  summary: string
  accounts: HarmonyAccount[]
  crossRefs?: CrossRef[]
  difficulty?: boolean
  harmonization?: string
}

export interface HarmonyPass {
  translation: string
  generatedBy: string
  generatedAt: string
  scope: string
  corpusTokens?: number
  events: HarmonyEvent[]
}

export interface ArtCredit {
  file: string
  title: string
  artist: string
  year: string
  source: string
  license: string
}

export type ArtIndex = Record<string, ArtCredit>

export interface ChronicleEntry {
  id: string
  date: string
  text: string
}

export interface ChronicleCorpus {
  source: string
  author: string
  editor: string
  license: string
  sourceUrl: string
  entries: ChronicleEntry[]
}

export interface ChronicleCitation {
  date: string
  quote: string
}

export interface ChronicleEcho {
  book: string
  reference: string
  note?: string
}

export interface ChronicleTheme {
  id: string
  title: string
  summary: string
  from: string
  to: string
  points: ChronicleCitation[]
  echoes?: ChronicleEcho[]
}

export type PrayerStatus = 'longing' | 'pleading' | 'partly-answered' | 'resolved' | 'unresolved'

export interface ChroniclePrayer {
  id: string
  request: string
  status: PrayerStatus
  summary: string
  entries: ChronicleCitation[]
}

export interface ChroniclePass {
  source: string
  generatedBy: string
  generatedAt: string
  entryCount: number
  range: { from: string; to: string }
  corpusTokens?: number
  themes: ChronicleTheme[]
  prayers: ChroniclePrayer[]
}

export type ForgeVerdict = 'aligned' | 'allusion' | 'invented' | 'contradiction'

export interface ForgeCheck {
  id: string
  text: string
  verdict: ForgeVerdict
  note?: string
  references: { book: string; reference: string }[]
  voice?: 'narrator' | 'character'
}

export interface ForgeBeat {
  id: string
  title: string
  summary: string
  status: 'planned' | 'drafted'
}

export interface ForgeDraft {
  id: string
  beatId?: string
  label: string
  note: string
  paragraphs: string[]
  checks: ForgeCheck[]
  summary: Record<ForgeVerdict, number>
}

export interface ForgePass {
  title: string
  worldBible: {
    title: string
    summary: string
    facts: string[]
    timeline?: { year: number; label: string }
  }
  outline: ForgeBeat[]
  drafts: ForgeDraft[]
  generatedBy: string
  generatedAt: string
  corpusTokens?: number
}

export interface TimelineEvent {
  id: string
  label: string
  from: number
}

export interface TimelineBook {
  from: number
  to: number
}

export interface CanonTimeline {
  note: string
  sources?: string[]
  events: TimelineEvent[]
  books: Record<string, TimelineBook>
}
