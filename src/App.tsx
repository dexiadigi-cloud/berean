import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import About from './components/About'
import Chronicle from './components/Chronicle'
import ConnectDialog from './components/ConnectDialog'
import ExportBar from './components/ExportBar'
import Forge from './components/Forge'
import Inspector, { type InspectorTarget } from './components/Inspector'
import RunPanel from './components/RunPanel'
import { artUrl, loadArtIndex } from './lib/art'
import { auditHarmony, type AuditReport } from './lib/audit'
import { corpusStats, listTranslations, loadBooks } from './lib/bible'
import type { Anachronism } from './lib/canonTimeline'
import {
  clearHarmonyCheckpoint,
  loadHarmonyCheckpoint,
  saveHarmonyCheckpoint,
  type HarmonyCheckpoint,
} from './lib/checkpoints'
import { renderCorpus } from './lib/corpusText'
import { download, exportJson, harmonyMarkdown } from './lib/export'
import { extractJson } from './lib/json'
import { matchEventId } from './lib/matchEvents'
import { chatComplete, loadProvider, saveProvider, type ProviderConfig } from './lib/providers'
import { useDialogFocus } from './lib/useDialogFocus'
import { verifyHarmony, type VerificationReport } from './lib/verify'
import type {
  ArtCredit,
  ArtIndex,
  Book,
  ChronicleEcho,
  ChronicleEntry,
  ForgeCheck,
  HarmonyEvent,
  HarmonyPass,
  TranslationIndex,
} from './types'

type LensId = 'harmony' | 'chronicle' | 'forge'
type ThemeMode = 'dark' | 'light'
type CorpusScope = 'none' | 'gospels' | 'canon'

const LENSES: { id: LensId; label: string; blurb: string }[] = [
  { id: 'harmony', label: 'Harmony', blurb: 'The four Gospels aligned event by event, every claim cited.' },
  { id: 'chronicle', label: 'Chronicle', blurb: 'Themes traced across five years of journals, sermons and letters.' },
  { id: 'forge', label: 'Forge', blurb: 'Scenes written from a world bible, checked against the whole canon.' },
]

const GOSPELS = ['matthew', 'mark', 'luke', 'john']
const GOSPEL_NAMES = ['Matthew', 'Mark', 'Luke', 'John']
const HARMONY_PERIODS = [
  'Birth and infancy',
  'Preparation',
  'Galilean ministry',
  'Journey to Jerusalem',
  'Passion week',
  'Betrayal and trials',
  'Crucifixion and burial',
  'Resurrection',
]
const GOSPEL_ABBR = ['Mt', 'Mk', 'Lk', 'Jn']

// Each period owns a span of the Gospel narrative; the prompt states it so a
// pass cannot repeat a neighbour or skip material at the seam.
const HARMONY_PERIOD_BOUNDS: Record<string, string> = {
  'Birth and infancy': 'Matthew 1-2 and Luke 1-2 (through the boy in the temple)',
  Preparation: "Matthew 3-4:11, Mark 1:1-13, Luke 3-4:13 and John 1:19-4:54 (John's ministry through the early Judean ministry)",
  'Galilean ministry': 'Matthew 4:12-17:23, Mark 1:14-9:32, Luke 4:14-9:45 and John 5-6',
  'Journey to Jerusalem': 'Luke 9:51-19:27 and John 7-11 (the travel narrative and the Judean feasts)',
  'Passion week': 'Matthew 21-26:35, Mark 11-14:31, Luke 19:28-22:38 and John 12-17 (triumphal entry through the upper-room discourse)',
  'Betrayal and trials': 'Matthew 26:36-27:31, Mark 14:32-15:20, Luke 22:39-23:25 and John 18',
  'Crucifixion and burial': 'Matthew 27:32-66, Mark 15:21-47, Luke 23:26-56 and John 19',
  Resurrection: 'Matthew 28, Mark 16, Luke 24 and John 20-21',
}

const HARMONY_PROMPT = `You are Berean, a whole-corpus Scripture workbench.
Build a harmony of the four Gospels: every event in the life of Jesus, in order, aligned across all four accounts.

Rules:
- Cite each Gospel that records an event with chapter:verse ranges (e.g. "21:1-11"). Never invent a reference.
- Group events into periods such as "Birth and infancy", "Baptism and temptation", "Galilean ministry", "Passion week", "Resurrection".
- Where the accounts appear to differ, set difficulty true and give a proposed harmonization using historical-grammatical interpretation. Be fair: say when a question is disputed.
- Order events chronologically.
- When the whole canon is provided, add crossRefs: Old Testament prophecy, exact Gospel quotations of the Old Testament, New Testament commentary, and clear echoes. Only cite passages you are confident exist; never invent one.

Return ONLY JSON of this shape:
{"events":[{"id":string,"order":number,"period":string,"title":string,"summary":string,"accounts":[{"book":string,"reference":string,"note"?:string}],"crossRefs"?:[{"book":string,"reference":string,"kind":"prophecy"|"quotation"|"commentary"|"echo","note"?:string}],"difficulty"?:boolean,"harmonization"?:string}]}`

const HARMONY_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    events: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          order: { type: 'integer' },
          period: { type: 'string' },
          title: { type: 'string' },
          summary: { type: 'string' },
          accounts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                book: { type: 'string' },
                reference: { type: 'string' },
                note: { type: 'string' },
              },
              required: ['book', 'reference'],
            },
          },
          crossRefs: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                book: { type: 'string' },
                reference: { type: 'string' },
                kind: { type: 'string', enum: ['prophecy', 'quotation', 'commentary', 'echo'] },
                note: { type: 'string' },
              },
              required: ['book', 'reference', 'kind'],
            },
          },
          difficulty: { type: 'boolean' },
          harmonization: { type: 'string' },
        },
        required: ['id', 'order', 'period', 'title', 'summary', 'accounts'],
      },
    },
  },
  required: ['events'],
}

function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(n)
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function initialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem('berean.theme')
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // ignore storage errors
  }
  return 'dark'
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(initialTheme)
  const [translations, setTranslations] = useState<TranslationIndex[]>([])
  const [translationId, setTranslationId] = useState('bsb')
  const [books, setBooks] = useState<Book[]>([])
  const [loadedScope, setLoadedScope] = useState<CorpusScope>('none')
  const [bookFilter, setBookFilter] = useState('')
  const [lens, setLens] = useState<LensId>('harmony')
  const [busy, setBusy] = useState(false)
  const [loadProgress, setLoadProgress] = useState<{ scope: string; loaded: number; total: number } | null>(null)
  const [running, setRunning] = useState(false)
  const [streamPreview, setStreamPreview] = useState('')
  const [progress, setProgress] = useState<{ period: string; index: number; total: number } | null>(null)
  const [checkpoint, setCheckpoint] = useState<HarmonyCheckpoint | null>(() => loadHarmonyCheckpoint())
  const [error, setError] = useState<string | null>(null)
  const [harmony, setHarmony] = useState<HarmonyPass | null>(null)
  const [selectedEvent, setSelectedEvent] = useState<HarmonyEvent | null>(null)
  const [periodFilter, setPeriodFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [harmonyView, setHarmonyView] = useState<'list' | 'synopsis' | 'gallery'>('list')
  const [onlyDifficult, setOnlyDifficult] = useState(false)
  const [lightbox, setLightbox] = useState<ArtCredit | null>(null)
  const lightboxRef = useRef<HTMLDivElement>(null)
  useDialogFocus(lightbox !== null, lightboxRef)
  const [art, setArt] = useState<ArtIndex>({})
  const [verification, setVerification] = useState<VerificationReport | null>(null)
  const [phase, setPhase] = useState<'idle' | 'reading' | 'auditing'>('idle')
  const [auditEnabled, setAuditEnabled] = useState(true)
  const [audit, setAudit] = useState<AuditReport | null>(null)
  const [auditError, setAuditError] = useState<string | null>(null)
  const [provider, setProvider] = useState<ProviderConfig | null>(() => loadProvider())
  const [connectOpen, setConnectOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false)

  // Chronicle Inspector state
  const [chronicleInspector, setChronicleInspector] = useState<
    | {
        kind: 'entry'
        entry: ChronicleEntry
        index: number
        entries: ChronicleEntry[]
        source: string
        highlightQuote?: string
      }
    | { kind: 'echo'; echo: ChronicleEcho; themeTitle: string }
    | null
  >(null)
  const [chronicleReaderIndex, setChronicleReaderIndex] = useState<number | null>(null)

  // Forge Inspector state
  const [forgeInspector, setForgeInspector] = useState<{
    check: ForgeCheck
    year: number
    anachronisms: Anachronism[]
  } | null>(null)

  const searchInputRef = useRef<HTMLInputElement>(null)
  const loadSeqRef = useRef(0)
  const autoLoadedRef = useRef(false)
  const harmonyAbortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('berean.theme', theme)
    } catch {
      // ignore storage errors
    }
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', theme === 'light' ? '#f6f0e4' : '#100e0a')
  }, [theme])

  useEffect(() => {
    let cancelled = false
    listTranslations()
      .then((list) => {
        if (cancelled) return
        setTranslations(list)
        if (list.length > 0 && !list.some((t) => t.id === 'bsb')) setTranslationId(list[0].id)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorMessage(err))
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    fetch(`${import.meta.env.BASE_URL}data/demo/harmony.json`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: HarmonyPass | null) => {
        if (cancelled || !data) return
        setHarmony(data)
        if (window.innerWidth > 1100) {
          const featured =
            data.events.find((e) => e.id === 'annunciation-jesus') ?? data.events[0] ?? null
          setSelectedEvent((cur) => cur ?? featured)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    loadArtIndex()
      .then((index) => {
        if (!cancelled) setArt(index)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => () => harmonyAbortRef.current?.abort(), [])

  const translation = translations.find((t) => t.id === translationId)

  const loadCorpusScope = useCallback(
    async (targetTranslation: TranslationIndex, scope: Exclude<CorpusScope, 'none'>) => {
      const seq = ++loadSeqRef.current
      const slugs = scope === 'gospels' ? GOSPELS : targetTranslation.books.map((b) => b.slug)
      setBusy(true)
      setError(null)
      setLoadProgress({ scope, loaded: 0, total: slugs.length })
      try {
        const nextBooks = await loadBooks(targetTranslation.id, slugs, (loaded, total) => {
          if (loadSeqRef.current === seq) setLoadProgress({ scope, loaded, total })
        })
        if (loadSeqRef.current !== seq) return null
        setBooks(nextBooks)
        setLoadedScope(scope)
        return nextBooks
      } catch (err) {
        if (loadSeqRef.current !== seq) return null
        setError(errorMessage(err))
        return null
      } finally {
        if (loadSeqRef.current === seq) {
          setBusy(false)
          setLoadProgress(null)
        }
      }
    },
    [],
  )

  // Auto-load the four Gospels on first visit so Scripture passages are visible immediately
  useEffect(() => {
    if (autoLoadedRef.current || !translation) return
    autoLoadedRef.current = true
    void loadCorpusScope(translation, 'gospels')
  }, [translation, loadCorpusScope])

  // Every pass on screen - shipped or live - is re-checked against the
  // loaded corpus: ids, required fields and every chapter:verse citation.
  useEffect(() => {
    if (!harmony || books.length === 0) {
      setVerification(null)
      return
    }
    setVerification(verifyHarmony(harmony.events, books))
  }, [harmony, books])

  const stats = useMemo(() => corpusStats(books), [books])
  const loaded = useMemo(() => new Set(books.map((b) => b.name.toLowerCase())), [books])
  const gospelCount = GOSPELS.filter((g) => loaded.has(g)).length
  const active = LENSES.find((l) => l.id === lens) ?? LENSES[0]
  const selectedFinding =
    selectedEvent && audit ? audit.findings.find((f) => f.eventId === selectedEvent.id) : undefined

  // What the harmony actually draws on: every book cited by an account or a
  // cross-reference, so the whole-canon claim is visible in the numbers.
  const harmonyCanonUse = useMemo(() => {
    if (!harmony) return null
    const citedBooks = new Set<string>()
    let crossRefs = 0
    for (const event of harmony.events) {
      for (const account of event.accounts ?? []) citedBooks.add(account.book)
      for (const ref of event.crossRefs ?? []) {
        citedBooks.add(ref.book)
        crossRefs += 1
      }
    }
    return { books: citedBooks.size, crossRefs }
  }, [harmony])

  const filteredBooks = useMemo(() => {
    const q = bookFilter.trim().toLowerCase()
    return q ? books.filter((b) => b.name.toLowerCase().includes(q)) : books
  }, [books, bookFilter])

  const periods = useMemo(() => {
    if (!harmony) return []
    const groups = new Map<string, HarmonyEvent[]>()
    for (const event of harmony.events) {
      const list = groups.get(event.period) ?? []
      list.push(event)
      groups.set(event.period, list)
    }
    return [...groups.entries()]
  }, [harmony])

  const visiblePeriods = useMemo(() => {
    const q = query.trim().toLowerCase()
    return periods
      .filter(([period]) => periodFilter === 'all' || period === periodFilter)
      .map(([period, events]) => {
        const base = onlyDifficult ? events.filter((event) => event.difficulty) : events
        const visible = q
          ? base.filter(
              (event) =>
                event.title.toLowerCase().includes(q) ||
                event.summary.toLowerCase().includes(q) ||
                event.accounts.some((a) => `${a.book} ${a.reference}`.toLowerCase().includes(q)),
            )
          : base
        return [period, visible] as const
      })
      .filter(([, events]) => events.length > 0)
  }, [periods, periodFilter, query, onlyDifficult])

  const visibleEvents = useMemo(
    () => visiblePeriods.flatMap(([, events]) => events),
    [visiblePeriods],
  )

  const galleryEvents = useMemo(
    () => visibleEvents.filter((event) => Boolean(art[event.id])),
    [visibleEvents, art],
  )

  const eventPosition = useMemo(() => {
    if (!selectedEvent || visibleEvents.length === 0) return null
    const idx = visibleEvents.findIndex((e) => e.id === selectedEvent.id)
    if (idx < 0) return null
    return { index: idx, total: visibleEvents.length }
  }, [selectedEvent, visibleEvents])

  const stepHarmonyEvent = useCallback(
    (delta: -1 | 1) => {
      if (visibleEvents.length === 0) return
      const currentIdx = selectedEvent
        ? visibleEvents.findIndex((e) => e.id === selectedEvent.id)
        : -1
      const nextIdx =
        currentIdx < 0
          ? 0
          : Math.max(0, Math.min(visibleEvents.length - 1, currentIdx + delta))
      setSelectedEvent(visibleEvents[nextIdx])
    },
    [visibleEvents, selectedEvent],
  )

  // Global keyboard shortcuts: Escape layering, '/' search, 'j'/'k' event stepping
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (lightbox) {
          setLightbox(null)
        } else if (connectOpen) {
          setConnectOpen(false)
        } else if (aboutOpen) {
          setAboutOpen(false)
        } else if (mobileInspectorOpen) {
          setMobileInspectorOpen(false)
        }
        return
      }

      if (lightbox || connectOpen || aboutOpen) return
      const target = event.target as HTMLElement | null
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      if (typing) return

      if (lens === 'harmony' && event.key === '/') {
        event.preventDefault()
        searchInputRef.current?.focus()
      } else if (lens === 'harmony' && event.key === 'j') {
        event.preventDefault()
        stepHarmonyEvent(1)
      } else if (lens === 'harmony' && event.key === 'k') {
        event.preventDefault()
        stepHarmonyEvent(-1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightbox, connectOpen, aboutOpen, mobileInspectorOpen, lens, stepHarmonyEvent])

  async function runHarmony() {
    if (!provider || !translation) return
    harmonyAbortRef.current?.abort()
    const controller = new AbortController()
    harmonyAbortRef.current = controller

    const previousPass = harmony
    setRunning(true)
    setError(null)
    setAudit(null)
    setAuditError(null)
    setPhase('reading')
    setStreamPreview('')

    const startingPass: HarmonyPass = checkpoint?.pass ?? {
      translation: translation?.name ?? '',
      generatedBy: 'SubQ Savant · subq-savant-1.4',
      generatedAt: new Date().toISOString().slice(0, 10),
      scope: 'Harmony',
      corpusTokens: corpusStats(books).tokens,
      events: [],
    }
    let merged: HarmonyEvent[] = [...startingPass.events]
    const matchUsed = new Set(merged.map((event) => event.id))

    try {
      let corpusBooks = books
      if (loadedScope !== 'canon') {
        const loaded = await loadCorpusScope(translation, 'canon')
        if (!loaded) throw new Error('Could not load the whole canon, so the run was not started.')
        corpusBooks = loaded
      }
      const corpus = renderCorpus(corpusBooks)

      const pending = HARMONY_PERIODS.filter((period) => !merged.some((event) => event.period === period))

      for (const [index, period] of pending.entries()) {
        setProgress({ period, index: index + 1, total: pending.length })
        setStreamPreview('')

        const content = await chatComplete({
          config: provider,
          messages: [
            {
              role: 'system',
              content: `${HARMONY_PROMPT}\n\nScope: return events for this period only: "${period}".${
                HARMONY_PERIOD_BOUNDS[period]
                  ? ` Stay inside this period's span: ${HARMONY_PERIOD_BOUNDS[period]}. Omit events that belong to another period.`
                  : ''
              }`,
            },
            {
              role: 'user',
              content: `The whole canon is in context. The four Gospels record the events to align; use the rest of the canon for prophecy, quotation checking and theological context, and cite every book you draw on.\n\n${corpus}`,
            },
          ],
          jsonSchema: HARMONY_SCHEMA,
          signal: controller.signal,
          onToken: (delta) => setStreamPreview((prev) => (prev + delta).slice(-400)),
        })

        const parsed = JSON.parse(extractJson(content)) as { events?: HarmonyEvent[] }
        if (!Array.isArray(parsed.events) || parsed.events.length === 0) {
          throw new Error(`The model returned no events for "${period}".`)
        }

        const pool = [...(harmony?.events ?? []), ...merged]
        const periodEvents = [...parsed.events]
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
          .map((event, i) => {
            const matched = matchEventId(event, period, pool, matchUsed)
            const id = matched?.id ?? `live-${period.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${i + 1}`
            matchUsed.add(id)
            return {
              ...event,
              id,
              crossRefs: event.crossRefs ?? matched?.crossRefs,
              period,
              order: i + 1,
            }
          })

        const report = verifyHarmony(periodEvents, books)
        if (!report.ok) {
          setVerification(report)
          throw new Error(
            `"${period}" failed verification (${report.issues.length} issue${report.issues.length === 1 ? '' : 's'}): ${report.issues[0].message}. Completed periods are kept.`,
          )
        }

        merged = [...merged.filter((event) => event.period !== period), ...periodEvents]

        const progressPass: HarmonyPass = {
          ...startingPass,
          generatedBy: `live pass · ${provider.label} · ${provider.model}`,
          generatedAt: new Date().toISOString().slice(0, 10),
          scope: `Harmony · ${merged.length} events`,
          corpusTokens: corpusStats(books).tokens,
          events: merged,
        }
        setHarmony(progressPass)
        setVerification(verifyHarmony(merged, books))

        const saved: HarmonyCheckpoint = {
          pass: progressPass,
          savedAt: new Date().toISOString(),
          label: `live · ${merged.length} events`,
        }
        saveHarmonyCheckpoint(saved)
        setCheckpoint(saved)
      }

      setSelectedEvent(merged[0] ?? null)
      setPeriodFilter('all')

      if (auditEnabled && merged.length > 0) {
        setPhase('auditing')
        try {
          const auditReport = await auditHarmony({ provider, events: merged, corpus })
          setAudit(auditReport)
          if (auditReport.mismatch > 0) {
            // Mismatches block the pass: the audited result is kept in the
            // checkpoint, but it never replaces what is on screen.
            if (previousPass) {
              setHarmony(previousPass)
              setSelectedEvent(previousPass.events[0] ?? null)
              setPeriodFilter('all')
            }
            setAuditError(
              `The second-pass audit flagged ${auditReport.mismatch} event${auditReport.mismatch === 1 ? '' : 's'} as not matching their citations, so the pass was not applied. It is kept in the checkpoint for review.`,
            )
          }
        } catch (err) {
          setAuditError(errorMessage(err))
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      // A failed pass never replaces what is on screen; completed periods stay
      // in the checkpoint so they can be resumed.
      if (previousPass) {
        setHarmony(previousPass)
        setSelectedEvent(previousPass.events[0] ?? null)
        setPeriodFilter('all')
      }
      setError(errorMessage(err))
    } finally {
      setRunning(false)
      setPhase('idle')
      setProgress(null)
    }
  }

  function resumeCheckpoint() {
    if (!checkpoint) return
    setHarmony(checkpoint.pass)
    setSelectedEvent(checkpoint.pass.events[0] ?? null)
    setPeriodFilter('all')
  }

  function discardCheckpoint() {
    clearHarmonyCheckpoint()
    setCheckpoint(null)
  }

  function selectHarmonyEvent(event: HarmonyEvent) {
    setSelectedEvent(event)
    if (window.innerWidth <= 1100) setMobileInspectorOpen(true)
  }

  const handleInspectChronicleEntry = useCallback(
    (
      entry: ChronicleEntry,
      index: number,
      entries: ChronicleEntry[],
      source: string,
      highlightQuote?: string,
    ) => {
      setChronicleInspector({ kind: 'entry', entry, index, entries, source, highlightQuote })
      if (window.innerWidth <= 1100) setMobileInspectorOpen(true)
    },
    [],
  )

  const handleInspectChronicleEcho = useCallback((echo: ChronicleEcho, themeTitle: string) => {
    setChronicleInspector({ kind: 'echo', echo, themeTitle })
    if (window.innerWidth <= 1100) setMobileInspectorOpen(true)
  }, [])

  const handleSelectForgeCheck = useCallback(
    (check: ForgeCheck | null, meta: { year: number; anachronisms: Anachronism[] }) => {
      setForgeInspector(check ? { check, ...meta } : null)
      if (check && window.innerWidth <= 1100) setMobileInspectorOpen(true)
    },
    [],
  )

  function stepChronicleEntry(delta: -1 | 1) {
    if (chronicleInspector?.kind !== 'entry') return
    const nextIdx = Math.max(
      0,
      Math.min(chronicleInspector.entries.length - 1, chronicleInspector.index + delta),
    )
    setChronicleInspector({
      ...chronicleInspector,
      index: nextIdx,
      entry: chronicleInspector.entries[nextIdx],
      highlightQuote: undefined,
    })
  }

  const inspectorTarget: InspectorTarget = useMemo(() => {
    if (lens === 'harmony') {
      return selectedEvent ? { kind: 'harmony', event: selectedEvent } : null
    }
    if (lens === 'chronicle') {
      if (!chronicleInspector) return null
      if (chronicleInspector.kind === 'entry') {
        return {
          kind: 'chronicle-entry',
          entry: chronicleInspector.entry,
          index: chronicleInspector.index,
          total: chronicleInspector.entries.length,
          source: chronicleInspector.source,
          highlightQuote: chronicleInspector.highlightQuote,
        }
      }
      return {
        kind: 'chronicle-echo',
        echo: chronicleInspector.echo,
        themeTitle: chronicleInspector.themeTitle,
      }
    }
    return forgeInspector
      ? {
          kind: 'forge-check',
          check: forgeInspector.check,
          year: forgeInspector.year,
          anachronisms: forgeInspector.anachronisms,
        }
      : null
  }, [lens, selectedEvent, chronicleInspector, forgeInspector])

  function clearHarmonyFilters() {
    setQuery('')
    setPeriodFilter('all')
    setOnlyDifficult(false)
  }

  return (
    <div className="app">
      <header className="masthead">
        <div className="brand">
          <h1 className="brand-logo">
            <span className="brand-logo-frame">
              <img src={`${import.meta.env.BASE_URL}brand/berean-logo.png`} alt="Berean" />
            </span>
          </h1>
          <p className="brand-tagline">Whole-corpus Scripture workbench</p>
        </div>

        <nav className="lenses masthead-lenses" aria-label="Workbench lenses">
          {LENSES.map((l) => (
            <button
              key={l.id}
              type="button"
              className={l.id === lens ? 'active' : ''}
              onClick={() => {
                setLens(l.id)
                setMobileInspectorOpen(false)
              }}
            >
              {l.label}
            </button>
          ))}
        </nav>

        <div className="masthead-meta">
          <button
            type="button"
            className="btn btn-icon"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'Switch to Parchment light mode' : 'Switch to Candlelight dark mode'}
            title={theme === 'dark' ? 'Parchment (light)' : 'Candlelight (dark)'}
          >
            {theme === 'dark' ? (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
              </svg>
            ) : (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            )}
          </button>
          <button type="button" className="btn btn-ghost btn-sm connect" onClick={() => setConnectOpen(true)}>
            {provider ? `Live · ${provider.label}` : 'Connect model'}
          </button>
          <span className="pill">
            {provider ? `${provider.model || provider.label}` : 'Demo · SubQ Savant 1.4'}
          </span>
          <button type="button" className="linkish" onClick={() => setAboutOpen(true)}>
            About
          </button>
        </div>
      </header>

      <main className="workspace">
        <aside className="panel library">
          <button
            className="library-toggle"
            onClick={() => setLibraryOpen((open) => !open)}
            aria-expanded={libraryOpen}
          >
            <span className="library-title">Library</span>
            <span className="library-summary">
              {books.length > 0
                ? `${translation?.name.split(' (')[0] ?? ''} · ${books.length} books · ~${compact(stats.tokens)} tokens`
                : 'No text loaded'}
            </span>
            <span className="library-chevron" aria-hidden>
              {libraryOpen ? '−' : '+'}
            </span>
          </button>

          {!libraryOpen && translation && loadedScope !== 'canon' && (
            <button
              className="btn btn-ghost btn-sm library-cta"
              onClick={() => loadCorpusScope(translation, 'canon')}
              disabled={busy}
            >
              {busy && loadProgress?.scope === 'canon'
                ? `Loading… ${loadProgress.loaded}/${loadProgress.total}`
                : `Load the whole canon · ${translation.books.length} books`}
            </button>
          )}

          {libraryOpen && (
            <div className="library-body">
              <label className="field">
            <span>Translation</span>
            <select
              value={translationId}
              onChange={(e) => {
                const nextId = e.target.value
                setTranslationId(nextId)
                const nextTrans = translations.find((t) => t.id === nextId)
                if (nextTrans && loadedScope !== 'none') {
                  void loadCorpusScope(nextTrans, loadedScope)
                }
              }}
            >
              {translations.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>

          <div className="load-actions">
            <button
              type="button"
              className={`btn ${loadedScope === 'gospels' ? 'btn-subtle active' : 'btn-primary'}`}
              onClick={() => translation && loadCorpusScope(translation, 'gospels')}
              disabled={!translation || busy}
            >
              {busy && loadProgress?.scope === 'gospels'
                ? `Loading… ${loadProgress.loaded}/${loadProgress.total}`
                : 'Load the Gospels (4)'}
            </button>
            <button
              type="button"
              className={`btn ${loadedScope === 'canon' ? 'btn-subtle active' : 'btn-ghost'}`}
              onClick={() => translation && loadCorpusScope(translation, 'canon')}
              disabled={!translation || busy}
            >
              {busy && loadProgress?.scope === 'canon'
                ? `Loading… ${loadProgress.loaded}/${loadProgress.total}`
                : 'Load the whole canon (66)'}
            </button>
          </div>

          {error && <p className="error">{error}</p>}

          {books.length > 0 && (
            <>
              <div className="stat-grid">
                <div>
                  <strong>{stats.books}</strong>
                  <span>books</span>
                </div>
                <div>
                  <strong>{compact(stats.verses)}</strong>
                  <span>verses</span>
                </div>
                <div>
                  <strong>{compact(stats.tokens)}</strong>
                  <span>tokens</span>
                </div>
              </div>

              <div className="context-meter">
                <div className="context-meter-head">
                  <span>Context in use</span>
                  <span>
                    {compact(stats.tokens)} / 4M ({((stats.tokens / 4_000_000) * 100).toFixed(1)}%)
                  </span>
                </div>
                <div className="context-meter-track">
                  <div
                    className="context-meter-fill"
                    style={{ width: `${Math.max(1.5, Math.min(100, (stats.tokens / 4_000_000) * 100))}%` }}
                  />
                </div>
                {stats.tokens >= 200_000 && (
                  <span className="ctx-badge">
                    {stats.tokens >= 1_000_000 ? 'beyond 1M tokens' : 'beyond 200k tokens'}
                  </span>
                )}
                <p>SubQ Savant reads the entire loaded corpus in one request.</p>
              </div>

              {books.length > 6 && (
                <input
                  type="search"
                  className="library-filter"
                  value={bookFilter}
                  onChange={(e) => setBookFilter(e.target.value)}
                  placeholder="Filter loaded books…"
                  aria-label="Filter loaded books"
                />
              )}

              <ul className="book-list">
                {filteredBooks.map((book) => (
                  <li key={book.name}>
                    <span>{book.name}</span>
                    <em>{book.chapters.length} ch</em>
                  </li>
                ))}
              </ul>
            </>
          )}
            </div>
          )}
        </aside>

        <section className="panel stage">
          <div className="stage-head">
            <div className="stage-head-row">
              <div>
                <h2>{active.label}</h2>
                <p>{active.blurb}</p>
              </div>
              {inspectorTarget && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm mobile-inspector-trigger"
                  onClick={() => setMobileInspectorOpen(true)}
                >
                  View citations
                </button>
              )}
            </div>
          </div>

          {lens === 'harmony' && (
            <div className="harmony">
              {harmony && (
                <p className="harmony-meta">
                  {harmony.events.length} events · {periods.length} periods ·{' '}
                  {harmony.events.filter((event) => art[event.id]).length} Doré engravings
                </p>
              )}

              <RunPanel
                bookCount={books.length}
                canonReady={loadedScope === 'canon'}
                providerLabel={provider ? provider.model || provider.label : null}
                running={running}
                phase={phase}
                progress={progress}
                streamText={streamPreview}
                verification={verification}
                auditEnabled={auditEnabled}
                audit={audit}
                auditError={auditError}
                onLoadCorpus={() => translation && loadCorpusScope(translation, 'canon')}
                onConnect={() => setConnectOpen(true)}
                onRun={runHarmony}
                onCancel={() => harmonyAbortRef.current?.abort()}
                onToggleAudit={setAuditEnabled}
                errorText={error}
                checkpoint={checkpoint}
                onResume={resumeCheckpoint}
                onDiscardCheckpoint={discardCheckpoint}
              />

              {gospelCount < 4 && !harmony && (
                <div className="empty-state">
                  <h3>Load the four Gospels</h3>
                  <p>
                    Pick a translation in the library and load the Gospels. The harmony pass reads all four
                    accounts together — never a chunk at a time.
                  </p>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => translation && loadCorpusScope(translation, 'gospels')}
                    disabled={!translation || busy}
                  >
                    Load the Gospels
                  </button>
                </div>
              )}

              {harmony ? (
                <div className="harmony-table">
                  <p className="pass-meta">
                    {harmony.scope} · {harmony.translation} · {harmony.generatedBy}
                    {harmony.corpusTokens ? ` · up to ~${compact(harmony.corpusTokens)} tokens in context` : ''}
                    {harmonyCanonUse
                      ? ` · ${harmonyCanonUse.books} canon books cited · ${harmonyCanonUse.crossRefs} cross-references`
                      : ''}
                  </p>
                  <div className="harmony-tools">
                    <div className="search-wrap">
                      <input
                        ref={searchInputRef}
                        className="harmony-search"
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search events, references… ( / )"
                        aria-label="Search harmony events"
                      />
                      {query && (
                        <button
                          type="button"
                          className="search-clear"
                          onClick={() => setQuery('')}
                          aria-label="Clear search"
                        >
                          ×
                        </button>
                      )}
                    </div>
                    <div className="view-toggle" role="group" aria-label="Harmony view">
                      <button
                        type="button"
                        className={harmonyView === 'list' ? 'active' : ''}
                        onClick={() => setHarmonyView('list')}
                      >
                        List
                      </button>
                      <button
                        type="button"
                        className={harmonyView === 'synopsis' ? 'active' : ''}
                        onClick={() => setHarmonyView('synopsis')}
                      >
                        Synopsis
                      </button>
                      <button
                        type="button"
                        className={harmonyView === 'gallery' ? 'active' : ''}
                        onClick={() => setHarmonyView('gallery')}
                      >
                        Gallery
                      </button>
                    </div>
                  </div>

                  {periods.length > 1 && (
                    <div className="period-chips">
                      <button
                        type="button"
                        className={periodFilter === 'all' && !onlyDifficult ? 'chip active' : 'chip'}
                        onClick={() => {
                          setPeriodFilter('all')
                          setOnlyDifficult(false)
                        }}
                      >
                        All <em>{harmony.events.length}</em>
                      </button>
                      <button
                        type="button"
                        className={onlyDifficult ? 'chip active' : 'chip'}
                        onClick={() => setOnlyDifficult((value) => !value)}
                      >
                        Harmonization notes <em>{harmony.events.filter((event) => event.difficulty).length}</em>
                      </button>
                      {periods.map(([period, evs]) => (
                        <button
                          key={period}
                          type="button"
                          className={periodFilter === period ? 'chip active' : 'chip'}
                          onClick={() => setPeriodFilter(period)}
                        >
                          {period} <em>{evs.length}</em>
                        </button>
                      ))}
                    </div>
                  )}

                  {(query || periodFilter !== 'all' || onlyDifficult) && (
                    <div className="filter-status">
                      <span>
                        Showing {visibleEvents.length} of {harmony.events.length} events
                      </span>
                      <button type="button" className="btn-inline" onClick={clearHarmonyFilters}>
                        Reset filters
                      </button>
                    </div>
                  )}

                  {visiblePeriods.length === 0 && (
                    <div className="empty-state compact-empty">
                      <p>No events match the active search or filter.</p>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={clearHarmonyFilters}>
                        Clear filters
                      </button>
                    </div>
                  )}

                  {harmonyView === 'synopsis' && visiblePeriods.length > 0 && (
                    <div className="synopsis">
                      <div className="synopsis-head" aria-hidden="true">
                        <span>Event</span>
                        {GOSPEL_NAMES.map((name) => (
                          <span key={name}>{name}</span>
                        ))}
                      </div>
                      {visiblePeriods.map(([period, evs]) => (
                        <section key={period}>
                          <h3 className="period">{period}</h3>
                          {evs.map((event) => (
                            <button
                              key={event.id}
                              type="button"
                              className={`synopsis-row${selectedEvent?.id === event.id ? ' selected' : ''}`}
                              onClick={() => selectHarmonyEvent(event)}
                            >
                              <span className="synopsis-title">{event.title}</span>
                              {GOSPEL_NAMES.map((name) => {
                                const refs = event.accounts.filter(
                                  (a) => a.book.toLowerCase() === name.toLowerCase(),
                                )
                                return (
                                  <span
                                    key={name}
                                    className={refs.length > 0 ? 'synopsis-cell filled' : 'synopsis-cell'}
                                  >
                                    {refs.length > 0 ? refs.map((r) => r.reference).join(', ') : '·'}
                                  </span>
                                )
                              })}
                            </button>
                          ))}
                        </section>
                      ))}
                    </div>
                  )}

                  {harmonyView === 'gallery' && (
                    galleryEvents.length > 0 ? (
                      <div className="gallery">
                        {galleryEvents.map((event) => {
                          const credit = art[event.id]
                          return (
                            <button
                              key={event.id}
                              type="button"
                              className={`gallery-card${selectedEvent?.id === event.id ? ' selected' : ''}`}
                              onClick={() => selectHarmonyEvent(event)}
                            >
                              <img src={artUrl(credit)} alt={credit.title} loading="lazy" />
                              <span className="gallery-title">{event.title}</span>
                              <span className="gallery-meta">{event.period}</span>
                            </button>
                          )
                        })}
                      </div>
                    ) : (
                      visiblePeriods.length > 0 && (
                        <div className="empty-state compact-empty">
                          <p>None of the filtered events have an engraving plate.</p>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={clearHarmonyFilters}>
                            Show all engravings
                          </button>
                        </div>
                      )
                    )
                  )}

                  {harmonyView === 'list' &&
                    visiblePeriods.map(([period, evs]) => (
                      <section key={period}>
                        <h3 className="period">{period}</h3>
                        {evs.map((event) => {
                          const credit = art[event.id]
                          return (
                            <button
                              key={event.id}
                              type="button"
                              className={`event${selectedEvent?.id === event.id ? ' selected' : ''}`}
                              onClick={() => selectHarmonyEvent(event)}
                            >
                              <span className="event-order">{event.order}</span>
                              <span className="event-body">
                                <span className="event-title">
                                  {event.title}
                                  {event.difficulty && <span className="flag">harmonization</span>}
                                </span>
                                <span className="event-summary">{event.summary}</span>
                                <span className="refs">
                                  {event.accounts.map((a) => (
                                    <span key={`${a.book}-${a.reference}`} className="ref">
                                      {a.book} {a.reference}
                                    </span>
                                  ))}
                                  <span className="agreement" aria-label="Attesting Gospels">
                                    {GOSPEL_NAMES.map((name, idx) => {
                                      const on = event.accounts.some(
                                        (a) => a.book.toLowerCase() === name.toLowerCase(),
                                      )
                                      return (
                                        <span
                                          key={name}
                                          className={on ? 'agree-badge on' : 'agree-badge'}
                                          title={`${name}: ${on ? 'attested' : 'not recorded'}`}
                                        >
                                          {GOSPEL_ABBR[idx]}
                                        </span>
                                      )
                                    })}
                                  </span>
                                </span>
                              </span>
                              {credit ? (
                                <img className="event-thumb" src={artUrl(credit)} alt="" loading="lazy" />
                              ) : (
                                <span />
                              )}
                            </button>
                          )
                        })}
                      </section>
                    ))}
                </div>
              ) : (
                <p className="muted-note">The precomputed harmony pass will appear here.</p>
              )}
              {harmony && (
                <ExportBar
                  onMarkdown={() => download('berean-harmony.md', harmonyMarkdown(harmony))}
                  onJson={() =>
                    exportJson(
                      'berean-harmony.json',
                      {
                        kind: 'harmony',
                        source: harmony.translation,
                        model: harmony.generatedBy,
                        generatedAt: harmony.generatedAt,
                      },
                      harmony,
                    )
                  }
                />
              )}
            </div>
          )}

          {lens === 'chronicle' && (
            <Chronicle
              provider={provider}
              books={books}
              selectedEntryDate={
                chronicleInspector?.kind === 'entry' ? chronicleInspector.entry.date : undefined
              }
              selectedEchoKey={
                chronicleInspector?.kind === 'echo'
                  ? `${chronicleInspector.echo.book} ${chronicleInspector.echo.reference}`
                  : undefined
              }
              externalReaderIndex={chronicleReaderIndex}
              onCloseExternalReader={() => setChronicleReaderIndex(null)}
              onConnect={() => setConnectOpen(true)}
              onInspectEntry={handleInspectChronicleEntry}
              onInspectEcho={handleInspectChronicleEcho}
            />
          )}

          {lens === 'forge' && (
            <Forge
              provider={provider}
              books={books}
              selectedCheck={forgeInspector?.check.id ?? null}
              onConnect={() => setConnectOpen(true)}
              onSelectCheck={handleSelectForgeCheck}
            />
          )}
        </section>

        <aside className={`panel citations${mobileInspectorOpen ? ' mobile-open' : ''}`}>
          <Inspector
            lens={lens}
            target={inspectorTarget}
            books={books}
            translation={translation}
            art={art}
            auditFinding={selectedFinding}
            eventPosition={lens === 'harmony' ? eventPosition : null}
            onStepEvent={stepHarmonyEvent}
            onStepChronicle={stepChronicleEntry}
            onOpenFullReader={(index) => setChronicleReaderIndex(index)}
            onOpenLightbox={setLightbox}
            onCloseMobile={() => setMobileInspectorOpen(false)}
          />
        </aside>
        {mobileInspectorOpen && (
          <div
            className="mobile-inspector-backdrop"
            onClick={() => setMobileInspectorOpen(false)}
            aria-hidden="true"
          />
        )}
      </main>

      <footer className="colophon">
        <span>Berean · Jeremiah Lee (Dexia Digi) · Subquadratic Contextmaxxing Competition</span>
        <span>Scripture: public-domain translations (BSB, KJV) · Engravings: Gustave Doré</span>
      </footer>

      {aboutOpen && <About onClose={() => setAboutOpen(false)} />}

      {lightbox && (
        <div className="lightbox-backdrop" onClick={() => setLightbox(null)}>
          <div
            className="lightbox"
            role="dialog"
            aria-modal="true"
            aria-label={lightbox.title}
            ref={lightboxRef}
            onClick={(event) => event.stopPropagation()}
          >
            <img src={artUrl(lightbox)} alt={lightbox.title} />
            <div className="lightbox-caption">
              <strong>{lightbox.title}</strong>
              <span>
                {lightbox.artist} · {lightbox.year} · Public domain
              </span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLightbox(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <ConnectDialog
        open={connectOpen}
        initial={provider}
        onClose={() => setConnectOpen(false)}
        onSave={(config) => {
          saveProvider(config)
          setProvider(config)
          setConnectOpen(false)
        }}
      />
    </div>
  )
}
