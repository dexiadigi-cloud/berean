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
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS })
    }

    const url = new URL(request.url)
    const target = `${UPSTREAM}${url.pathname}${url.search}`

    try {
      const upstream = await fetch(target, {
        method: request.method,
        headers: {
          'content-type': request.headers.get('content-type') ?? 'application/json',
          ...(request.headers.get('authorization')
            ? { authorization: request.headers.get('authorization') }
            : {}),
        },
        body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
        // ignored by the Workers runtime; Node's fetch requires it for streams
        duplex: 'half',
      })

      // Stream the upstream body back so long generations keep the
      // connection alive instead of buffering the whole answer.
      const response = new Response(upstream.body, upstream)
      for (const [key, value] of Object.entries(CORS)) response.headers.set(key, value)
      return response
    } catch (err) {
      return new Response(JSON.stringify({ error: { message: `Upstream request failed: ${String(err)}` } }), {
        status: 502,
        headers: { ...CORS, 'content-type': 'application/json' },
      })
    }
  },
}
