interface Props {
  label?: string
  onMarkdown: () => void
  onJson: () => void
}

export default function ExportBar({ label = 'Export this pass', onMarkdown, onJson }: Props) {
  return (
    <div className="export-bar">
      <span className="export-label">{label}</span>
      <button type="button" className="btn-inline" onClick={onMarkdown}>
        Markdown
      </button>
      <span className="export-sep" aria-hidden>
        ·
      </span>
      <button type="button" className="btn-inline" onClick={onJson}>
        JSON
      </button>
    </div>
  )
}
