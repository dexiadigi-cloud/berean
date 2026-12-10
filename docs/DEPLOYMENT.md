# Deployment and live mode

The app is a static site. GitHub Pages serves it perfectly, but **Pages cannot
proxy API calls** - it only serves files. Live model runs therefore need a
proxy somewhere else, or the app itself hosted on a platform with serverless
functions.

## The CORS problem in one paragraph

`api.subq.ai` allows simple GET requests from browsers but blocks the
preflight for an authenticated `POST` (verified from both `localhost` and
`dexiadigi-cloud.github.io`). So the browser cannot call the SubQ API
directly from any static origin. A server-side proxy fixes it: the browser
calls the proxy, the proxy calls SubQ.

## Option A - local proxy (works today, $0)

```bash
node scripts/proxy.mjs https://api.subq.ai/v1 8787
```

Then set Proxy URL `http://localhost:8787` in Connect model. Great for you and
for anyone who clones the repo; not available to visitors of the deployed
site.

## Option B - Vercel proxy ($0 Hobby)

The repo ships `api/chat/completions.ts`, which forwards to SubQ and adds CORS
headers.

1. Create a Vercel account with GitHub (Hobby, free, no card). Skip the
   "onboard your agent" prompt - it is unrelated.
2. Import the `berean` repository. Vercel builds the Vite app and the `api/`
   function together.
3. Deploy.
4. Either use the Vercel deployment directly, or keep GitHub Pages and set
   Proxy URL to `https://<project>.vercel.app/api` in Connect model.

Caveat: Hobby functions have a duration limit (60s with the `maxDuration`
config in the function). Very large passes can exceed it; the local proxy has
no such limit.

## Option C - Cloudflare Worker ($0)

The repo ships `worker/index.js` and `wrangler.toml`. The free plan needs no
card.

Dashboard (easiest, no local setup):

1. Create a free Cloudflare account.
2. Workers & Pages -> Create -> Worker.
3. Paste `worker/index.js`, deploy.
4. Copy the `https://<name>.<subdomain>.workers.dev` URL.
5. In Connect model, set Proxy URL to that URL.

CLI:

```bash
npx wrangler login
npm run worker:deploy
```

Caveats: the free plan is 100,000 requests/day and the proxy uses almost no
CPU. Very long requests may still hit platform timeouts; the Worker streams
the upstream body, and streaming the model output itself would be the next fix
if that happens.

## What needs no setup

The demo: every shipped pass is precomputed JSON. No key, no proxy, no
network beyond the static files.

## Checking a deployment

```bash
curl -i -X OPTIONS https://<proxy>/chat/completions \
  -H 'Origin: https://dexiadigi-cloud.github.io' \
  -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: authorization,content-type'
```

You want `204` (or `200`) with `access-control-allow-origin` present.
