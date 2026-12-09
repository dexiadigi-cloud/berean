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
