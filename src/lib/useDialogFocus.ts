import { useEffect } from 'react'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function isVisible(el: HTMLElement): boolean {
  const style = window.getComputedStyle(el)
  if (style.display === 'none' || style.visibility === 'hidden') return false
  return el.getClientRects().length > 0
}

// Minimal dialog focus management: focus the first control on open, keep Tab
// inside the container, and restore focus to the trigger on close.
export function useDialogFocus(open: boolean, container: { current: HTMLElement | null }) {
  useEffect(() => {
    if (!open) return
    const element = container.current
    if (!element) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null

    const focusables = () => [...element.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(isVisible)

    focusables()[0]?.focus()

    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Tab') return
      const items = focusables()
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    element.addEventListener('keydown', onKey)
    return () => {
      element.removeEventListener('keydown', onKey)
      previous?.focus?.()
    }
  }, [open, container])
}
