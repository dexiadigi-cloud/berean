# Berean

![Berean - whole-corpus Scripture workbench](public/brand/berean-lockup.svg)

A whole-corpus Scripture workbench built on **SubQ Savant** for the
Subquadratic Contextmaxxing Competition.

Berean reads an entire corpus in a single request - the full canon, a journal
archive, or a world bible - and answers from all of it at once. No chunking,
no embeddings, no retrieval. If a question's answer depends on connecting
verses, entries, or chapters that sit far apart, that is exactly the kind of
question Berean is built for.

## Lenses

- **Harmony** - aligns the four Gospels event by event, with every claim cited
  and proposed harmonizations where the accounts differ.
- **Chronicle** - traces themes across years of journals, sermons and letters.
- **Forge** - writes scenes from a world bible and checks every sentence
  against the whole canon.

## How Savant is used

The app sends the whole loaded corpus in one Chat Completions request to
`https://api.subq.ai/v1` with model `subq-savant-1.4`
([docs](https://docs.subq.ai)). Structured outputs come back as JSON and are
rendered with citations.

Two modes:

- **Demo mode** (default): long-context passes are precomputed and shipped as
  JSON in `public/data/demo/`. Every pass is labeled with the corpus size it
  saw. `scripts/generate.mjs` regenerates them from the live API when
  `SUBQ_API_KEY` is set.
- **Live mode**: connect a model in the app. SubQ Savant is the default;
  any OpenAI-compatible API also works (OpenAI, Anthropic compat, Gemini
  compat, Ollama, or a custom base URL). Keys are kept only in the tab's
  session storage.

Every pass - shipped or live - is re-verified in the app: event ids, required
fields and every chapter:verse citation are checked against the loaded corpus.
A pass that fails verification never replaces the one on screen.

## Data

Public-domain Scripture from
[scrollmapper/bible_databases](https://github.com/scrollmapper/bible_databases):

- Berean Standard Bible (BSB) - primary
- King James Version (KJV) - secondary

The raw corpus is downloaded on demand into `corpus/` (gitignored) and
converted into compact per-book files by `npm run corpus`.

Artwork: 19th-century public-domain engravings by Gustave Doré, sourced from
Wikimedia Commons. See [ART-CREDITS.md](ART-CREDITS.md) for every image and
its source file.

## Development

```bash
npm install
npm run corpus      # downloads + converts the translations
npm run chronicle   # parses Brainerd's diary into dated entries
npm run dev         # http://localhost:5173
npm run build
```

## Harmony data

Each pass is written per period in `harmony-parts/` and merged into
`public/data/demo/harmony.json`:

```bash
npm run harmony
```

The merge renumbers events by period order, and
`scripts/check-harmony.mjs` verifies every cited chapter:verse against the
corpus before it ships.

## Testing

```bash
npm test   # unit tests for the in-app citation verifier
```

## Live mode and CORS

Browser calls to API providers are subject to CORS. SubQ's API allows simple
GET requests from the browser but blocks authenticated POSTs from static
origins, so live runs from GitHub Pages go through a small local proxy:

```bash
node scripts/proxy.mjs https://api.subq.ai/v1 8787
```

Then enter `http://localhost:8787` as the Proxy URL in the app's Connect
dialog. The demo itself needs no key, no proxy and no network.

## License

MIT - see [LICENSE](LICENSE). The Berean name and logo are reserved by the
project owner; see [NOTICE](NOTICE).

Deployed to GitHub Pages from `main` via `.github/workflows/deploy.yml`.
