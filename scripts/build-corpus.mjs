// Converts the raw scrollmapper Bible JSON into compact per-book files served
// by the app from public/data/bibles/. Raw files are downloaded on demand into
// corpus/ (gitignored) when missing.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const TRANSLATIONS = [
  { id: 'bsb', file: 'BSB.json', name: 'Berean Standard Bible (BSB)' },
  { id: 'kjv', file: 'KJV.json', name: 'King James Version (KJV)' },
]

const SOURCE = 'https://raw.githubusercontent.com/scrollmapper/bible_databases/master/formats/json/'
const OUT = 'public/data/bibles'

async function ensureCorpus(file) {
  const path = join('corpus', file)
  if (existsSync(path)) return path
  mkdirSync('corpus', { recursive: true })
  const res = await fetch(SOURCE + file)
  if (!res.ok) throw new Error(`Could not download ${file} (${res.status})`)
  writeFileSync(path, Buffer.from(await res.arrayBuffer()))
  console.log(`downloaded ${file}`)
  return path
}

const slugify = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

const index = []

for (const translation of TRANSLATIONS) {
  const raw = JSON.parse(readFileSync(await ensureCorpus(translation.file), 'utf8'))
  const dir = join(OUT, translation.id)
  mkdirSync(dir, { recursive: true })

  const refs = []
  for (const book of raw.books) {
    const slug = slugify(book.name)
    refs.push({ slug, name: book.name })
    writeFileSync(join(dir, `${slug}.json`), JSON.stringify(book))
  }

  index.push({ id: translation.id, name: translation.name, books: refs })
  console.log(`${translation.id}: ${refs.length} books`)
}

writeFileSync(join(OUT, 'index.json'), JSON.stringify(index))
console.log(`wrote ${join(OUT, 'index.json')}`)
