# Pass pipeline

Every lens ships precomputed JSON in `public/data/demo/` and can be regenerated
live. Generation always sends the whole corpus in one request; acceptance is
gated by validation, and writes are atomic.

## Harmony (`harmony.json`)

```
generate-pass.mjs harmony --period "<period>" [--focus N-M | --passages "John 5"]
  -> generated/harmony-<period>[-focus-N-M|-passages-...].json
merge-slices.mjs "<period>" <slices...>          # optional, for split periods
accept-harmony.mjs <generated file>
  -> harmony-parts/_live.json
  -> npm run harmony: merge-harmony.mjs -> harmony.json
                       check-harmony.mjs  -> citations, ids, period order, duplicates, art
                       check-coverage.mjs -> every Gospel chapter cited
```

Guards:
- citations validated against the BSB corpus (accounts and cross-references)
- event ids reused by title, then by shared reference, so artwork and
  cross-reference links survive
- a period may never lose chapter coverage it had before (`--allow-shrink` overrides)
- two events from different periods may not share >= 90% of their verses
- every Gospel chapter must be covered by some event
- artifacts (`public/art/index.json`) must point at real events

## Chronicle (`chronicle.json`)

```
generate-pass.mjs chronicle
  -> generated/chronicle-all.json
accept-chronicle.mjs <generated file>
  -> check-chronicle.mjs
```

Guards: every date is a diary date, every quote verbatim from that date's entry
(ambiguous date errors are repaired from the quote), theme from/to match the
points, prayer statuses are known, echoes cite real passages, and the pass must
ground itself in at least 8 canon books.

## Forge (`forge.json`)

```
generate-pass.mjs forge
  -> generated/forge-all.json
accept-forge.mjs <generated file>
  -> check-forge.mjs
```

Guards: unique ids, beats and drafts well formed, every check text is an exact
substring of the prose, summaries recomputed from the checks, Draft 1 has
exactly one contradiction and the last draft resolves them all, every citation
exists in the corpus, at least 5 canon books are cited, and the world bible (regenerated with the pass) is complete.

## One gate

`npm run qa` = tests + harmony (merge, citations, coverage) + chronicle + forge
+ build. It runs in CI on every push.
