// Downloads public-domain Gustave Dore Bible engravings from Wikimedia
// Commons, writes them to public/art/, and generates the manifest + credits.
import { mkdirSync, writeFileSync } from 'node:fs'

const UA = 'BereanDemo/0.1 (Subquadratic Contextmaxxing Competition project; contact: dexiadigi@gmail.com)'
const OUT = 'public/art'

const ITEMS = [
  { eventId: 'annunciation-jesus', file: 'File:Gustave Dore - The Annunciation.jpg', title: 'The Annunciation' },
  { eventId: 'boy-in-temple', file: 'File:Gustave Dore - Jesus converses with the learned ones in the Temple.jpg', title: 'The Boy Jesus in the Temple' },
  { eventId: 'baptism-jesus', file: 'File:Gustave Dore - John the Baptist baptizes Jesus.jpg', title: 'The Baptism of Jesus' },
  { eventId: 'samaritan-woman', file: 'File:Jesus asks the Samaritan woman for a draft from the well.jpg', title: 'Jesus and the Samaritan Woman' },
  { eventId: 'sermon-mount', file: 'File:Dore Bible Sermon on the Mount.jpg', title: 'The Sermon on the Mount' },
  { eventId: 'stilling-storm', file: 'File:JesusCalmingtheTempestDore.jpg', title: 'Christ Calming the Tempest' },
  { eventId: 'feeding-five-thousand', file: 'File:JesusFeedingMultitude.jpg', title: 'The Feeding of the Multitude' },
  { eventId: 'transfiguration', file: 'File:Gustave Dore - The Transfiguration.jpg', title: 'The Transfiguration' },
  { eventId: 'prodigal-son', file: "File:Le retour de l'enfant prodigue, par Gustave Doré.jpg", title: 'The Return of the Prodigal Son' },
  { eventId: 'triumphal-entry', file: 'File:Gustave Dore - Jesus rides into Jerusalem on a donkey on Palm Sunday.jpg', title: 'The Entry into Jerusalem' },
  { eventId: 'render-caesar', file: 'File:Gustave Dore - Jesus talks of the tribute money.jpg', title: 'The Tribute Money' },
  { eventId: 'last-supper', file: 'File:Jesus and the disciples at the Last Supper.jpg', title: 'The Last Supper' },
  { eventId: 'gethsemane', file: 'File:Jesus suffers agony in the garden of Gethseman.jpg', title: 'The Agony in the Garden' },
  { eventId: 'before-pilate', file: 'File:Christ Presented to the PeopleDore.jpg', title: 'Christ Presented to the People' },
  { eventId: 'crucifixion', file: 'File:Gustave Doré - Crucifixion of Jesus.jpg', title: 'The Crucifixion' },
  { eventId: 'great-commission', file: "File:Gustave Doré - L'Ascension.jpg", title: 'The Ascension' },
]

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const stripHtml = (value = '') =>
  value
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()

const isPublicDomain = (license) => /public domain|pd-|cc0/i.test(license)

mkdirSync(OUT, { recursive: true })

const manifest = {}
const credits = []

for (const item of ITEMS) {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiurlwidth: '900',
    titles: item.file,
    redirects: '1',
  })
  const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, {
    headers: { 'User-Agent': UA },
  })
  const data = await res.json()
  const page = Object.values(data.query?.pages ?? {})[0]
  if (!page || page.missing !== undefined) {
    console.warn(`missing on Commons: ${item.file}`)
    continue
  }
  const info = page.imageinfo?.[0]
  if (!info) {
    console.warn(`no imageinfo: ${item.file}`)
    continue
  }

  const meta = info.extmetadata ?? {}
  const license = stripHtml(meta.LicenseShortName?.value ?? 'unknown')
  const artist = stripHtml(meta.Artist?.value ?? 'Gustave Doré') || 'Gustave Doré'
  const date = stripHtml(meta.DateTimeOriginal?.value ?? '')
  const year = date.match(/\d{4}/)?.[0] ?? '1866'
  const source = info.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(item.file)}`

  if (!isPublicDomain(license)) {
    console.warn(`skipping (not public domain: ${license}): ${item.file}`)
    continue
  }

  const image = await fetch(info.thumburl ?? info.url, { headers: { 'User-Agent': UA } })
  if (!image.ok) {
    console.warn(`download failed (${image.status}): ${item.file}`)
    continue
  }
  const filename = `${item.eventId}.jpg`
  writeFileSync(`${OUT}/${filename}`, Buffer.from(await image.arrayBuffer()))

  manifest[item.eventId] = {
    file: `art/${filename}`,
    title: item.title,
    artist,
    year,
    source,
    license,
  }
  credits.push(`- **${item.title}** - ${artist}, ${year} - [Wikimedia Commons](${source}) - ${license}`)
  console.log(`ok: ${item.eventId} <- ${item.file} (${license})`)
  await sleep(350)
}

writeFileSync(`${OUT}/index.json`, JSON.stringify(manifest, null, 2) + '\n')
writeFileSync(
  'ART-CREDITS.md',
  [
    '# Art credits',
    '',
    'All artwork in this project is in the public domain (Gustave Doré, 19th century).',
    'Files were retrieved from Wikimedia Commons; each entry links to its source file.',
    '',
    ...credits,
    '',
  ].join('\n'),
)
console.log(`\n${Object.keys(manifest).length} images -> ${OUT}, credits -> ART-CREDITS.md`)
