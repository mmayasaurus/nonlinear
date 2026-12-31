import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { SIDEBAR_DEFAULT_WIDTH, SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH, clampSidebarWidth } from './state.ts'

const STEP = 20

export interface SideEdgeProps {
  width: number
  controls: string
  defaultWidth?: number | undefined
  onWidth: (width: number, commit: boolean) => void
}

/** Movable divider between the talk on the left and the sidebar on the right. Dragging left widens
    the sidebar; dragging right narrows it. Also responds to Left/Right/Home/End/Enter and double-click. */
export function SideEdge({ width, controls, defaultWidth = SIDEBAR_DEFAULT_WIDTH, onWidth }: SideEdgeProps) {
  const held = useRef<{ x: number; width: number } | undefined>(undefined)
  const [isHeld, setHeld] = useState(false)

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next =
      event.key === 'ArrowLeft' ? clampSidebarWidth(width + STEP)
      : event.key === 'ArrowRight' ? clampSidebarWidth(width - STEP)
      : event.key === 'Home' ? SIDEBAR_MIN_WIDTH
      : event.key === 'End' ? SIDEBAR_MAX_WIDTH
      : event.key === 'Enter' ? clampSidebarWidth(defaultWidth)
      : null
    if (next === null) return
    event.preventDefault()
    onWidth(next, true)
  }

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    held.current = { x: event.clientX, width }
    event.currentTarget.setPointerCapture(event.pointerId)
    setHeld(true)
    event.preventDefault()
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!held.current) return
    onWidth(clampSidebarWidth(held.current.width + (held.current.x - event.clientX)), false)
  }

  const finish = (event: PointerEvent<HTMLDivElement>) => {
    if (!held.current) return
    const delta = held.current.x - event.clientX
    if (delta !== 0) onWidth(clampSidebarWidth(held.current.width + delta), true)
    held.current = undefined
    setHeld(false)
  }

  return (
    <div
      className="stabs-edge"
      role="separator"
      aria-orientation="vertical"
      aria-label="Chat sidebar width"
      aria-controls={controls}
      aria-valuemin={SIDEBAR_MIN_WIDTH}
      aria-valuemax={SIDEBAR_MAX_WIDTH}
      aria-valuenow={width}
      aria-valuetext={`${String(width)} pixels`}
      tabIndex={0}
      data-held={isHeld || undefined}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onDoubleClick={() => { onWidth(clampSidebarWidth(defaultWidth), true) }}
    />
  )
}
