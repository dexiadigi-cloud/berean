// Vercel serverless proxy for live runs.
//
// Two ways to use it:
// - App also deployed on Vercel: set Proxy URL to "/api" (same origin).
// - App on GitHub Pages: set Proxy URL to "https://<project>.vercel.app/api".
//
// The API key is forwarded from the browser; nothing is stored server-side.
export const config = { maxDuration: 60 }

const UPSTREAM = 'https://api.subq.ai/v1/chat/completions'

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')

  if (req.method === 'OPTIONS') {
    res.status(204).end()
    return
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: { message: 'Method not allowed' } })
    return
  }

  try {
    const upstream = await fetch(UPSTREAM, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}),
      },
      body: typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}),
    })

    const text = await upstream.text()
    res.status(upstream.status)
    res.setHeader('content-type', upstream.headers.get('content-type') ?? 'application/json')
    res.end(text)
  } catch (err) {
    res.status(502).json({ error: { message: `Upstream request failed: ${String(err)}` } })
  }
}
