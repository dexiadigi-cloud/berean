// Scripture citation validation shared by the check scripts: every cited
// chapter:verse must exist in the BSB corpus.
import { readFileSync } from 'node:fs'

const slug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

const ROMAN = {
  1: 'I',
  '1st': 'I',
  first: 'I',
  i: 'I',
  2: 'II',
  '2nd': 'II',
  second: 'II',
  ii: 'II',
  3: 'III',
  '3rd': 'III',
  third: 'III',
  iii: 'III',
}

// Corpus files are slugged with Roman numerals ("i-kings"), so "1 Kings"
// becomes "I Kings" before slugging.
const ALIASES = {
  psalm: 'psalms',
  ps: 'psalms',
  revelation: 'revelation of john',
  rev: 'revelation of john',
  apocalypse: 'revelation of john',
  'song of songs': 'song of solomon',
  canticles: 'song of solomon',
}

export const bookSlug = (name) => {
  const cleaned = String(name ?? '')
    .trim()
    .replace(/\s+/g, ' ')
  const alias = ALIASES[cleaned.toLowerCase()]
  if (alias) return slug(alias)
  const match = cleaned.match(/^(1st|2nd|3rd|1|2|3|first|second|third|i{1,3})\s+(.+)$/i)
  if (match && ROMAN[match[1].toLowerCase()]) return slug(`${ROMAN[match[1].toLowerCase()]} ${match[2]}`)
  return slug(cleaned)
}

const cache = new Map()
function book(name) {
  const s = bookSlug(name)
  if (!cache.has(s)) {
    try {
      cache.set(s, JSON.parse(readFileSync(`public/data/bibles/bsb/${s}.json`, 'utf8')))
    } catch {
      cache.set(s, null)
    }
  }
  return cache.get(s)
}

// Pushes a problem string for every invalid citation; returns nothing.
export function checkCitation(problems, id, label, bookName, reference) {
  const b = book(bookName)
  if (!b) {
    problems.push(`${id}: ${label}: unknown book "${bookName}"`)
    return
  }

  let chapter = null
  for (const piece of String(reference ?? '').split(',')) {
    const range = piece.trim()
    const m = range.match(/^(?:(\d+):)?(\d+)(?:-(?:(\d+):)?(\d+))?$/)
    if (!m) {
      problems.push(`${id}: ${label}: cannot parse "${range}"`)
      continue
    }
    if (m[1]) chapter = Number(m[1])
    if (chapter === null) {
      problems.push(`${id}: ${label}: no chapter for "${range}"`)
      continue
    }

    const startChapter = chapter
    const startVerse = Number(m[2])
    const endChapter = m[3] ? Number(m[3]) : startChapter
    const endVerse = m[4] ? Number(m[4]) : startVerse

    // A range like "Psalms 117:1-118:1, 29" continues in the last chapter.
    chapter = endChapter

    if (startChapter > endChapter) {
      problems.push(`${id}: ${label}: reversed range ${startChapter}:${startVerse}-${endChapter}:${endVerse}`)
      continue
    }

    const start = b.chapters.find((c) => c.chapter === startChapter)
    const end = b.chapters.find((c) => c.chapter === endChapter)
    if (!start) {
      problems.push(`${id}: ${label}: chapter ${startChapter} does not exist`)
      continue
    }
    if (!end) {
      problems.push(`${id}: ${label}: chapter ${endChapter} does not exist`)
      continue
    }

    const startMax = start.verses[start.verses.length - 1].verse
    const endMax = end.verses[end.verses.length - 1].verse
    const same = startChapter === endChapter
    if (startVerse < 1 || startVerse > startMax || endVerse < 1 || endVerse > endMax || (same && startVerse > endVerse)) {
      problems.push(`${id}: ${label}: ${startChapter}:${startVerse}-${endChapter}:${endVerse} out of range`)
    }
  }
}
