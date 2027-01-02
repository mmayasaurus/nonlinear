import { usePaneActive } from '../../parts/panes/active.ts'
import { createPortal } from 'react-dom'
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Button } from '../../parts/button.tsx'
import { placeQuote, readQuotableSelection, registerQuoteReader, type Box } from './quote.ts'

interface QuoteInCommentProps {
  /** The issue's scrollable article containing the description and comments. */
  container: RefObject<HTMLElement | null>
  /** The comment textarea. Without a writable one, nothing is shown. */
  field: RefObject<HTMLTextAreaElement | null>
  /** True when nothing can be written now (such as in a read-only backup copy). */
  disabled: boolean
  onQuote: (selected: string) => void
  label?: string
  /** What a chosen text has to stand in. */
  quotable?: string
  /** Several chats can stand on one page, so only an issue offers it in ⌘K. */
  inCommands?: boolean
}

interface Chosen {
  text: string
  rect: Box
}

/** Floating "Quote in a comment" button shown near text selected in an issue's description or
    comments, and registered with ⌘K while something is chosen. Works for both mouse and keyboard
    selection, never covers the selected words, and disappears when nothing is chosen or nothing
    can be written. */
export function QuoteInComment({ container, field, disabled, onQuote, label = 'Quote in a comment', quotable, inCommands = true }: QuoteInCommentProps) {
  const active = usePaneActive()
  const [chosen, setChosen] = useState<Chosen | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const isDragging = useRef(false)
  const latestOnQuote = useRef(onQuote)
  useLayoutEffect(() => {
    latestOnQuote.current = onQuote
  })

  if ((!active || disabled) && chosen !== null) setChosen(null)

  const refresh = useEffectEvent(() => {
    if (disabled) {
      setChosen(null)
      return
    }
    const next = readQuotableSelection(container.current, field.current, quotable)
    setChosen((prev) => {
      if (!next) return prev === null ? prev : null
      if (
        prev &&
        prev.text === next.text &&
        prev.rect.top === next.rect.top &&
        prev.rect.left === next.rect.left &&
        prev.rect.width === next.rect.width &&
        prev.rect.height === next.rect.height
      ) {
        return prev
      }
      return next
    })
  })

  useEffect(() => {
    if (!active || disabled) return
    const stopReader = !inCommands ? () => undefined : registerQuoteReader(() => {
      const found = readQuotableSelection(container.current, field.current, quotable)
      if (!found) return undefined
      return {
        text: found.text,
        quote: () => {
          latestOnQuote.current(found.text)
        },
      }
    })
    const onSelectionChange = () => {
      if (isDragging.current) return
      refresh()
    }
    const onPointerDown = (event: PointerEvent) => {
      // Pressing the floating button itself shouldn't hide it before onPress runs.
      if (event.target instanceof Element && event.target.closest('.issue-quote') !== null) return
      isDragging.current = true
    }
    const onPointerEnd = () => {
      if (!isDragging.current) return
      isDragging.current = false
      refresh()
    }
    const onMove = () => {
      if (!isDragging.current) refresh()
    }
    const scroller = container.current
    document.addEventListener('selectionchange', onSelectionChange)
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('pointerup', onPointerEnd, true)
    window.addEventListener('pointercancel', onPointerEnd, true)
    window.addEventListener('resize', onMove)
    scroller?.addEventListener('scroll', onMove, { passive: true })
    return () => {
      stopReader()
      isDragging.current = false
      document.removeEventListener('selectionchange', onSelectionChange)
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('pointerup', onPointerEnd, true)
      window.removeEventListener('pointercancel', onPointerEnd, true)
      window.removeEventListener('resize', onMove)
      scroller?.removeEventListener('scroll', onMove)
    }
  }, [active, disabled, container, field, quotable, inCommands])

  // Position the portal directly before paint so it never flickers or shows an old spot.
  useLayoutEffect(() => {
    const el = box.current
    const boundsEl = container.current
    if (!el || !boundsEl || !chosen || disabled) return
    const rect = boundsEl.getBoundingClientRect()
    const measured = el.getBoundingClientRect()
    const size = measured.width > 0 ? { width: measured.width, height: measured.height } : { width: 170, height: 30 }
    const next = placeQuote(
      chosen.rect,
      size,
      { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left, width: rect.width, height: rect.height },
      { width: window.innerWidth, height: window.innerHeight },
    )
    if (next) {
      el.style.left = `${String(Math.round(next.left))}px`
      el.style.top = `${String(Math.round(next.top))}px`
      el.style.visibility = 'visible'
    } else {
      el.style.visibility = 'hidden'
    }
  }, [chosen, disabled, container])

  if (!chosen || disabled || typeof document === 'undefined') return null

  return createPortal(
    <div
      ref={box}
      className="issue-quote"
      // Keep the browser selection alive until onPress runs.
      onMouseDown={(event) => {
        event.preventDefault()
      }}
    >
      <Button
        look="secondary"
        size="small"
        icon="comment"
        onPress={() => {
          const words = chosen.text
          setChosen(null)
          onQuote(words)
        }}
      >
        {label}
      </Button>
    </div>,
    document.body,
  )
}
