import { useEffect, useRef, useState } from 'react'
import { chatComplete, DEFAULT_PROXY_URL, PROVIDER_PRESETS, type ProviderConfig } from '../lib/providers'
import { useDialogFocus } from '../lib/useDialogFocus'

interface Props {
  open: boolean
  initial: ProviderConfig | null
  onClose: () => void
  onSave: (config: ProviderConfig | null) => void
}

type Status = { kind: 'idle' | 'testing' | 'ok' | 'error'; message?: string }

export default function ConnectDialog({ open, initial, onClose, onSave }: Props) {
  const [presetId, setPresetId] = useState(initial?.presetId ?? 'subq')
  const [baseUrl, setBaseUrl] = useState(initial?.baseUrl ?? PROVIDER_PRESETS[0].baseUrl)
  const [model, setModel] = useState(initial?.model ?? PROVIDER_PRESETS[0].model)
  const [apiKey, setApiKey] = useState(initial?.apiKey ?? '')
  const [proxyUrl, setProxyUrl] = useState(initial?.proxyUrl ?? DEFAULT_PROXY_URL)
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const modalRef = useRef<HTMLDivElement>(null)
  useDialogFocus(open, modalRef)

  useEffect(() => {
    if (!open) return
    setPresetId(initial?.presetId ?? 'subq')
    setBaseUrl(initial?.baseUrl ?? PROVIDER_PRESETS[0].baseUrl)
    setModel(initial?.model ?? PROVIDER_PRESETS[0].model)
    setApiKey(initial?.apiKey ?? '')
    setProxyUrl(initial?.proxyUrl ?? DEFAULT_PROXY_URL)
    setStatus({ kind: 'idle' })
  }, [open, initial])

  if (!open) return null

  const preset = PROVIDER_PRESETS.find((p) => p.id === presetId)

  function choosePreset(id: string) {
    const next = PROVIDER_PRESETS.find((p) => p.id === id)
    setPresetId(id)
    if (next) {
      setBaseUrl(next.baseUrl)
      setModel(next.model)
    }
    setProxyUrl(id === 'subq' ? DEFAULT_PROXY_URL : '')
    setStatus({ kind: 'idle' })
  }

  function current(): ProviderConfig {
    return {
      presetId,
      label: preset?.label ?? 'Custom',
      baseUrl: baseUrl.trim(),
      model: model.trim(),
      apiKey: apiKey.trim(),
      proxyUrl: proxyUrl.trim() || undefined,
    }
  }

  async function test() {
    setStatus({ kind: 'testing' })
    try {
      const reply = await chatComplete({
        config: current(),
        messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
      })
      setStatus({ kind: 'ok', message: `Connected — ${reply.trim().slice(0, 80)}` })
    } catch (err) {
      setStatus({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
    }
  }

  const canSave = baseUrl.trim().length > 0 && model.trim().length > 0
  const proxyOverridesNonSubq = presetId !== 'subq' && proxyUrl.trim().length > 0

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Connect a model"
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
      >
        <h2>Connect a model</h2>
        <p className="modal-sub">
          SubQ Savant is the default. Any OpenAI-compatible API works too. Your key is kept only in this
          tab&apos;s session storage — never written to disk or to the repo.
        </p>

        <label className="field">
          <span>Provider</span>
          <select value={presetId} onChange={(e) => choosePreset(e.target.value)}>
            {PROVIDER_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        {preset?.note && <p className="field-note">{preset.note}</p>}

        <div className="field-row">
          <label className="field">
            <span>Base URL</span>
            <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.subq.ai/v1" />
          </label>
          <label className="field">
            <span>Model</span>
            <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="subq-savant-1.4" />
          </label>
        </div>

        <label className="field">
          <span>API key {preset && !preset.requiresKey ? '(optional)' : ''}</span>
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="sk-..."
            autoComplete="off"
          />
        </label>

        <label className="field">
          <span>Proxy URL (optional)</span>
          <input
            value={proxyUrl}
            onChange={(e) => setProxyUrl(e.target.value)}
            placeholder="http://localhost:8787"
          />
        </label>
        <p className="field-note">
          Browsers block direct API calls to some providers (CORS). Run{' '}
          <code>node scripts/proxy.mjs</code> from the repo and enter its URL here. GitHub Pages cannot host
          the proxy — it serves static files only.
        </p>

        {proxyOverridesNonSubq && (
          <p className="status error">
            Note: While Proxy URL is filled, requests route through the proxy instead of the Base URL above.
            The hosted default proxy only forwards to SubQ Savant.
          </p>
        )}

        {status.kind !== 'idle' && (
          <p className={`status ${status.kind}`}>
            {status.kind === 'testing' ? 'Testing…' : status.message}
          </p>
        )}

        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={test}
            disabled={!canSave || status.kind === 'testing'}
          >
            Test connection
          </button>
          <span className="spacer" />
          {initial && (
            <button type="button" className="btn btn-ghost btn-danger" onClick={() => onSave(null)}>
              Disconnect
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onSave(current())} disabled={!canSave}>
            Save for this session
          </button>
        </div>

        <p className="modal-foot">
          Requests go straight from this page to the provider (or your proxy). If a provider blocks browser
          requests (CORS), live mode cannot reach it without a proxy.
        </p>
      </div>
    </div>
  )
}
