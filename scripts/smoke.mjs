// Smoke test for the SubQ API. Never prints the key.
//
//   node --env-file=.env scripts/smoke.mjs
//
// The key comes from SUBQ_API_KEY in the environment (or .env). Nothing is
// written to disk.
const key = process.env.SUBQ_API_KEY

if (!key) {
  console.error(
    'SUBQ_API_KEY is not set. Add it to .env (gitignored) and run: node --env-file=.env scripts/smoke.mjs',
  )
  process.exit(1)
}

const res = await fetch('https://api.subq.ai/v1/chat/completions', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
  body: JSON.stringify({
    model: 'subq-savant-1.4',
    messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
    max_tokens: 1000,
  }),
})

console.log('status:', res.status)
if (!res.ok) {
  console.error((await res.text()).slice(0, 300))
  process.exit(1)
}

const data = await res.json()
console.log('model:', data.model)
console.log('reply:', data.choices?.[0]?.message?.content?.trim())
console.log('key: present (not printed)')
