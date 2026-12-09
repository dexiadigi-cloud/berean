// Dev helper: searches Wikimedia Commons for public-domain Bible illustrations.
// Usage: node scripts/art-search.mjs "Gustave Dore Baptism"
const queries = process.argv.slice(2)
if (queries.length === 0) {
  console.error('pass one or more search terms')
  process.exit(1)
}

const UA = 'BereanDemo/0.1 (Subquadratic Contextmaxxing Competition project)'

for (const query of queries) {
  const url =
    'https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search' +
    `&gsrnamespace=6&gsrlimit=8&gsrsearch=${encodeURIComponent(query)}`
  const res = await fetch(url, { headers: { 'User-Agent': UA } })
  const data = await res.json()
  const pages = data.query?.pages ? Object.values(data.query.pages) : []
  console.log(`\n## ${query}`)
  for (const page of pages) console.log(`- ${page.title}`)
}
