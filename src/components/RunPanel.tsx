import { useEffect, useState } from 'react'
import type { AuditReport } from '../lib/audit'
import type { HarmonyCheckpoint } from '../lib/checkpoints'
import type { VerificationReport } from '../lib/verify'

interface Props {
  gospelCount: number
  providerLabel: string | null
  running: boolean
  phase: 'idle' | 'reading' | 'auditing'
  progress?: { period: string; index: number; total: number } | null
  streamText?: string
  verification: VerificationReport | null
  auditEnabled: boolean
  audit: AuditReport | null
  auditError: string | null
  onLoadCorpus: () => void
  onConnect: () => void
  onRun: () => void
  onCancel?: () => void
  onToggleAudit: (enabled: boolean) => void
  errorText?: string | null
  checkpoint: HarmonyCheckpoint | null
  onResume: () => void
  onDiscardCheckpoint: () => void
}

export default function RunPanel({
  gospelCount,
  providerLabel,
  running,
  phase,
  progress,
  streamText,
  verification,
  auditEnabled,
  audit,
  auditError,
  onLoadCorpus,
  onConnect,
  onRun,
  onCancel,
  onToggleAudit,
  errorText,
  checkpoint,
  onResume,
  onDiscardCheckpoint,
}: Props) {
  const [open, setOpen] = useState(false)

  // Automatically expand if a live run is active or verification/audit reported issues
  useEffect(() => {
    if (running || errorText || (verification && !verification.ok) || auditError || (audit && audit.mismatch > 0)) {
      setOpen(true)
    }
  }, [running, errorText, verification, auditError, audit])

  const corpusReady = gospelCount === 4
  const canRun = corpusReady && !!providerLabel && !running
  const flagged = audit ? audit.findings.filter((f) => f.verdict !== 'confirmed') : []

  const statusText = running
    ? phase === 'auditing'
      ? 'Auditing cited passages…'
      : progress
        ? `${progress.period} · ${progress.index} of ${progress.total} · whole canon in one context…`
        : 'Reading the whole corpus in one context…'
    : verification
      ? verification.ok
        ? `Verified · ${verification.events} events · ${verification.references} citations checked`
        : `Verification failed · ${verification.issues.length} issue${verification.issues.length === 1 ? '' : 's'}`
      : corpusReady
        ? 'Corpus ready · Demo pass active'
        : `${gospelCount} of 4 Gospels loaded`

  return (
    <section className={`run-panel${open ? ' open' : ' collapsed'}`}>
      <div className="run-summary-bar">
        <div className="run-summary-left">
          <span className={`dot${running ? ' pulsing' : verification?.ok || corpusReady ? ' ready' : ''}`} />
          <span className="run-summary-title">Live workbench</span>
          <span className="run-summary-status">{statusText}</span>
        </div>
        <div className="run-summary-actions">
          {running && onCancel && (
            <button type="button" className="btn btn-ghost btn-sm btn-danger" onClick={onCancel}>
              Cancel
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
          >
            {open ? 'Collapse' : 'New run'}
          </button>
        </div>
      </div>

      {errorText && (
        <div className="run-error" role="alert">
          <p>{errorText}</p>
          {checkpoint && (
            <div className="run-error-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={onResume}>
                Resume saved pass
              </button>
              <button type="button" className="btn-inline" onClick={onDiscardCheckpoint}>
                Discard
              </button>
            </div>
          )}
        </div>
      )}

      {!errorText && checkpoint && !running && (
        <p className="checkpoint-line">
          Saved pass · {checkpoint.label} · {new Date(checkpoint.savedAt).toLocaleString()}
          <button type="button" className="btn-inline" onClick={onResume}>
            Resume
          </button>
          <button type="button" className="btn-inline" onClick={onDiscardCheckpoint}>
            Discard
          </button>
        </p>
      )}

      {open && (
        <div className="run-body">
          <div className="run-head">
            <h3>New harmony pass</h3>
            <span className="run-badge">live · opt-in</span>
          </div>

          <ol className="run-steps">
            <li className={corpusReady ? 'done' : ''}>
              <span className="step-mark">{corpusReady ? '✓' : '1'}</span>
              <span className="step-label">
                Gospel text in context
                {gospelCount > 0 && !corpusReady ? ` (${gospelCount} of 4)` : ''}
              </span>
              {!corpusReady && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={onLoadCorpus}>
                  Load the Gospels
                </button>
              )}
            </li>

            <li className={providerLabel ? 'done' : ''}>
              <span className="step-mark">{providerLabel ? '✓' : '2'}</span>
              <span className="step-label">
                {providerLabel ? `Model connected · ${providerLabel}` : 'Connect a model'}
              </span>
              {!providerLabel && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={onConnect}>
                  Connect
                </button>
              )}
            </li>

            <li>
              <span className="step-mark">3</span>
              <span className="step-label">Read the whole corpus and verify every citation</span>
              <button type="button" className="btn btn-primary btn-sm" onClick={onRun} disabled={!canRun}>
                {running ? (phase === 'auditing' ? 'Auditing…' : 'Reading…') : 'Run harmony pass'}
              </button>
            </li>
          </ol>

          {running && streamText && (
            <pre className="stream-preview" aria-hidden>
              …{streamText.slice(-280)}
            </pre>
          )}

          <label className="audit-toggle">
            <input
              type="checkbox"
              checked={auditEnabled}
              onChange={(e) => onToggleAudit(e.target.checked)}
            />
            <span>
              Second-pass audit — Savant re-reads every event against its citations before the pass is
              accepted.
            </span>
          </label>

          <p className="run-foot">
            Your key stays in this tab. The whole corpus goes in one request, and the result is checked
            before it replaces the pass below.
          </p>

          {verification && (
            <div className={`verify ${verification.ok ? 'ok' : 'bad'}`} role="status" aria-live="polite">
              <div className="verify-head">
                <strong>{verification.ok ? 'Verified' : 'Verification failed'}</strong>
                <span>
                  {verification.events} events · {verification.references} references checked ·{' '}
                  {verification.issues.length} issue{verification.issues.length === 1 ? '' : 's'}
                </span>
              </div>
              {verification.issues.length > 0 && (
                <ul className="verify-list">
                  {verification.issues.slice(0, 8).map((issue, i) => (
                    <li key={`${issue.eventId}-${i}`}>
                      <em>{issue.eventId}</em> {issue.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {audit && (
            <div className={`verify ${audit.mismatch > 0 ? 'bad' : 'ok'}`}>
              <div className="verify-head">
                <strong>Second-pass audit</strong>
                <span>
                  {audit.confirmed} confirmed · {audit.uncertain} uncertain · {audit.mismatch} mismatch
                </span>
              </div>
              {flagged.length > 0 && (
                <ul className="verify-list">
                  {flagged.slice(0, 8).map((finding) => (
                    <li key={finding.eventId}>
                      <em>{finding.eventId}</em> {finding.verdict}
                      {finding.note ? `: ${finding.note}` : ''}
                      {finding.correction ? ` (suggested: ${finding.correction})` : ''}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {auditError && <p className="error">Audit could not complete: {auditError}</p>}
        </div>
      )}
    </section>
  )
}
