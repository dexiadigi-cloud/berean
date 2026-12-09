import type { VerificationReport } from '../lib/verify'

interface Props {
  gospelCount: number
  providerLabel: string | null
  running: boolean
  verification: VerificationReport | null
  onLoadCorpus: () => void
  onConnect: () => void
  onRun: () => void
}

export default function RunPanel({
  gospelCount,
  providerLabel,
  running,
  verification,
  onLoadCorpus,
  onConnect,
  onRun,
}: Props) {
  const corpusReady = gospelCount === 4
  const canRun = corpusReady && !!providerLabel && !running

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
            {running ? 'Reading…' : 'Run harmony pass'}
          </button>
        </li>
      </ol>

      <p className="run-foot">
        Your key stays in this tab. The whole corpus goes in one request, and the result is checked before it
        replaces the pass below.
      </p>

      {verification && (
        <div className={`verify ${verification.ok ? 'ok' : 'bad'}`}>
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
    </section>
  )
}
