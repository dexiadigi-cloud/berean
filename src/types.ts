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

export interface HarmonyEvent {
  id: string
  order: number
  period: string
  title: string
  summary: string
  accounts: HarmonyAccount[]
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

export interface ChronicleTheme {
  id: string
  title: string
  summary: string
  from: string
  to: string
  points: ChronicleCitation[]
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
}

export interface ForgePass {
  worldBible: { title: string; summary: string; facts: string[] }
  scene: { title: string; paragraphs: string[] }
  checks: ForgeCheck[]
  revision?: { original: string; corrected: string; reason: string }
  summary: Record<ForgeVerdict, number>
  generatedBy: string
  generatedAt: string
  corpusTokens?: number
}
