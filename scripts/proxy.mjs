// Minimal CORS proxy for live runs from the static demo.
//
//   node scripts/proxy.mjs [upstreamBase] [port]
//   node scripts/proxy.mjs https://api.subq.ai/v1 8787
//
// Then enter http://localhost:8787 as the Proxy URL in the app's Connect
// dialog. The browser never talks to the provider directly, so CORS does not
// apply. The proxy runs on your machine only; the API key still travels from
// your browser to the provider through it.
import { createServer } from 'node:http'

const upstreamBase = (process.argv[2] ?? 'https://api.subq.ai/v1').replace(/\/+$/, '')
const port = Number(process.argv[3] ?? 8787)

const server = createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type')
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')

  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const body = Buffer.concat(chunks)

  try {
    const upstream = await fetch(`${upstreamBase}${req.url ?? ''}`, {
      method: req.method,
      headers: {
        'content-type': req.headers['content-type'] ?? 'application/json',
        ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}),
      },
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
    })
    res.writeHead(upstream.status, {
      'Content-Type': upstream.headers.get('content-type') ?? 'application/json',
    })
    if (upstream.body) {
      const reader = upstream.body.getReader()
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        res.write(Buffer.from(value))
      }
    }
    res.end()
  } catch (err) {
    res.writeHead(502, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: `Upstream request failed: ${String(err)}` }))
  }
})

server.listen(port, () => {
  console.log(`Berean live proxy on http://localhost:${port} -> ${upstreamBase}`)
})
