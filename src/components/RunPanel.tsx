import type { AuditReport } from '../lib/audit'
import type { VerificationReport } from '../lib/verify'

interface Props {
  gospelCount: number
  providerLabel: string | null
  running: boolean
  phase: 'idle' | 'reading' | 'auditing'
  verification: VerificationReport | null
  auditEnabled: boolean
  audit: AuditReport | null
  auditError: string | null
  onLoadCorpus: () => void
  onConnect: () => void
  onRun: () => void
  onToggleAudit: (enabled: boolean) => void
}

export default function RunPanel({
  gospelCount,
  providerLabel,
  running,
  phase,
  verification,
  auditEnabled,
  audit,
  auditError,
  onLoadCorpus,
  onConnect,
  onRun,
  onToggleAudit,
}: Props) {
  const corpusReady = gospelCount === 4
  const canRun = corpusReady && !!providerLabel && !running
  const flagged = audit ? audit.findings.filter((f) => f.verdict !== 'confirmed') : []

  return (
    <section className="run-panel">
      <div className="run-head">
        <h3>New run</h3>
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
            <button className="ghost small" onClick={onLoadCorpus}>
              Load the Gospels
            </button>
          )}
        </li>

        <li className={providerLabel ? 'done' : ''}>
          <span className="step-mark">{providerLabel ? '✓' : '2'}</span>
          <span className="step-label">{providerLabel ? `Model connected · ${providerLabel}` : 'Connect a model'}</span>
          {!providerLabel && (
            <button className="ghost small" onClick={onConnect}>
              Connect
            </button>
          )}
        </li>

        <li>
          <span className="step-mark">3</span>
          <span className="step-label">Read the whole corpus and verify every citation</span>
          <button className="small" onClick={onRun} disabled={!canRun}>
            {running ? (phase === 'auditing' ? 'Auditing…' : 'Reading…') : 'Run harmony pass'}
          </button>
        </li>
      </ol>

      <label className="audit-toggle">
        <input type="checkbox" checked={auditEnabled} onChange={(e) => onToggleAudit(e.target.checked)} />
        <span>
          Second-pass audit - Savant re-reads every event against its citations before the pass is
          accepted.
        </span>
      </label>

      <p className="run-foot">
        Your key stays in this tab. The whole corpus goes in one request, and the result is checked before it
        replaces the pass below.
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
    </section>
  )
}
