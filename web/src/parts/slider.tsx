import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Slider as Slid, SliderThumb, SliderTrack } from 'react-aria-components/Slider'
import { useOff, type CanBeOff } from './off.tsx'
import './slider.css'

interface SliderProps extends CanBeOff {
  /** What is set here, for VoiceOver. The words around it say it to everybody else. */
  label: string
  value: number
  from: number
  to: number
  /** How far one press of an arrow key goes. */
  step: number
  /** What the value means, if its number says little: "High". VoiceOver says it. */
  says?: string
  /** A dot at each step: for a few of them, each with a name. */
  dots?: boolean
  /** With each pixel that it is dragged. */
  onChange: (value: number) => void
  /** Once it is let go, and after each key. */
  onChangeEnd: (value: number) => void
}

/** A number, or one of a few steps, by dragging and by the arrow keys. What it is stands beside
    it, because a place on a line alone says nothing exact. */
export function Slider({ label, value, from, to, step, says, dots = false, onChange, onChangeEnd, off }: SliderProps): ReactNode {
  const { isOff, whileOff, describedBy, why } = useOff(off)
  const input = useRef<HTMLInputElement>(null)
  // React Aria only says the number, and has no way to give it other words. It writes them anew
  // only when the number changes, and that draws this again.
  useLayoutEffect(() => {
    if (says !== undefined) input.current?.setAttribute('aria-valuetext', says)
  })
  const share = to > from ? (Math.min(to, Math.max(from, value)) - from) / (to - from) : 0
  const steps = dots ? Math.round((to - from) / step) + 1 : 0
  return (
    <div className="slider-around" {...whileOff}>
      <Slid
        className="slider"
        aria-label={label}
        minValue={from}
        maxValue={to}
        step={step}
        value={value}
        // It can still be reached, and says why nothing happens. The value stays the one it is given.
        onChange={(now) => {
          if (!isOff) onChange(now)
        }}
        onChangeEnd={(now) => {
          if (!isOff) onChangeEnd(now)
        }}
      >
        <SliderTrack className="slider-track">
          <span className="slider-fill" style={{ width: `calc(${String(share * 100)}% + 9px)` }} />
          {Array.from({ length: steps }, (_, i) => (
            <span
              key={i}
              className="slider-dot"
              data-on={i / (steps - 1) < share || undefined}
              style={{ left: `${String((i / (steps - 1)) * 100)}%` }}
            />
          ))}
          <SliderThumb className="slider-thumb" inputRef={input} aria-describedby={describedBy} />
        </SliderTrack>
      </Slid>
      {why}
    </div>
  )
}
