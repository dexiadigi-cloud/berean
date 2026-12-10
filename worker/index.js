// Berean live proxy - Cloudflare Worker
//
// Deploy: paste this file into a Worker (Workers & Pages -> Create -> Worker)
// or run `npx wrangler deploy` with wrangler.toml.
//
// Then in the app: Connect model -> Proxy URL = https://<your-worker>.workers.dev
//
// The browser calls this Worker; the Worker calls SubQ. No API key is stored
// here - it is forwarded from the browser request.

const UPSTREAM = 'https://api.subq.ai/v1'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS })
    }

    if (request.method !== 'POST') {
      return new Response(JSON.stringify({ error: { message: 'Method not allowed' } }), {
        status: 405,
        headers: { ...CORS, 'content-type': 'application/json' },
      })
    }

    const url = new URL(request.url)
    if (url.pathname !== '/chat/completions') {
      return new Response(JSON.stringify({ error: { message: 'Not found' } }), {
        status: 404,
        headers: { ...CORS, 'content-type': 'application/json' },
      })
    }

    const target = `${UPSTREAM}${url.pathname}${url.search}`

    try {
      const upstream = await fetch(target, {
        method: 'POST',
        headers: {
          'content-type': request.headers.get('content-type') ?? 'application/json',
          ...(request.headers.get('authorization')
            ? { authorization: request.headers.get('authorization') }
            : {}),
        },
        body: request.body,
        // ignored by the Workers runtime; Node's fetch requires it for streams
        duplex: 'half',
      })

      // Clone headers before mutating CORS headers so immutable header bags never throw.
      const headers = new Headers(upstream.headers)
      for (const [key, value] of Object.entries(CORS)) headers.set(key, value)
      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers,
      })
    } catch (err) {
      return new Response(JSON.stringify({ error: { message: `Upstream request failed: ${String(err)}` } }), {
        status: 502,
        headers: { ...CORS, 'content-type': 'application/json' },
      })
    }
  },
}
