// Parses David Brainerd's diary (Project Gutenberg #65066) into dated
// entries for the Chronicle lens. Run after downloading:
//   curl -o corpus/brainerd.txt https://www.gutenberg.org/cache/epub/65066/pg65066.txt
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const SOURCE = 'corpus/brainerd.txt'
const SOURCE_URL = 'https://www.gutenberg.org/cache/epub/65066/pg65066.txt'
const OUT = 'public/data/chronicle/entries.json'

const MONTHS = {
  January: 0,
  February: 1,
  March: 2,
  April: 3,
  May: 4,
  June: 5,
  July: 6,
  August: 7,
  September: 8,
  October: 9,
  November: 10,
  December: 11,
}

if (!existsSync(SOURCE)) {
  mkdirSync('corpus', { recursive: true })
  const res = await fetch(SOURCE_URL)
  if (!res.ok) throw new Error(`Could not download the diary (${res.status})`)
  writeFileSync(SOURCE, Buffer.from(await res.arrayBuffer()))
  console.log(`downloaded ${SOURCE}`)
}

const lines = readFileSync(SOURCE, 'utf8').replace(/\r\n/g, '\n').split('\n')
const START = /^_([A-Z][a-z]+) (\d{1,2})(?:, (17\d{2}))?\._\s*(.*)$/
const HEADING = /^(CHAP\.|[A-Z][A-Z0-9 ,.'-]{8,}$)/

let currentYear = 1741
let lastMonth = 0
const entries = []

for (let i = 0; i < lines.length; i++) {
  const match = lines[i].match(START)
  if (!match) continue

  const [, monthName, dayText, yearText, rest] = match
  const month = MONTHS[monthName]
  if (month === undefined) continue

  const day = Number(dayText)
  if (yearText) currentYear = Number(yearText)
  else if (month < lastMonth) currentYear += 1
  lastMonth = month

  const parts = [rest]
  let j = i + 1
  while (j < lines.length && !START.test(lines[j]) && !HEADING.test(lines[j].trim())) {
    parts.push(lines[j])
    j++
  }

  let text = parts.join('\n').trim()
  const lastQuote = text.lastIndexOf('”')
  if (lastQuote > 40) text = text.slice(0, lastQuote + 1)
  text = text
    .replace(/_/g, '')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()

  if (text.length < 80) continue
  if (text.length > 2000) text = `${text.slice(0, 2000)}…`
  text = text.replace(/^[—–-]\s*/, '')
  if (text.startsWith('"')) text = text.slice(1)
  if (text.endsWith('"')) text = text.slice(0, -1)

  const date = `${currentYear}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  entries.push({ id: `${date}-${entries.length}`, date, text })
}

entries.sort((a, b) => a.date.localeCompare(b.date))

mkdirSync('public/data/chronicle', { recursive: true })
writeFileSync(
  OUT,
  JSON.stringify(
    {
      source: 'The Life of Rev. David Brainerd, Chiefly Extracted from His Diary',
      author: 'David Brainerd',
      editor: 'Jonathan Edwards',
      license: 'Public domain',
      sourceUrl: 'https://www.gutenberg.org/ebooks/65066',
      entries,
    },
    null,
    2,
  ) + '\n',
)

const chars = entries.reduce((sum, e) => sum + e.text.length, 0)
console.log(`${entries.length} entries, ${entries[0]?.date} .. ${entries.at(-1)?.date}, ~${Math.round(chars / 4)} tokens -> ${OUT}`)
