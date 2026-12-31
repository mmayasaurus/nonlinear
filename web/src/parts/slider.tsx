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

/** Where a place on the line is. The thumb is 24 pixels wide, and at both ends all of it has
    room. */
const along = (share: number) => `calc(12px + ${String(share)} * (100% - 24px))`

/** A number, or one of a few steps, by dragging and by the arrow keys. What it is stands beside
    it, because a place on a line alone says nothing exact. */
export function Slider({ label, value, from, to, step, says, dots = false, onChange, onChangeEnd, off }: SliderProps): ReactNode {
  const { isOff, whileOff, describedBy, why } = useOff(off)
  const input = useRef<HTMLInputElement>(null)
  // React Aria only says the number, and has no way to give it other words. It writes them anew
  // only when the number changes, and that draws this again.
  useLayoutEffect(() => {
    if (says !== undefined) input.current?.setAttribute('aria-valuetext', says)
    // React Aria names it by what is around it. Not every reader follows that to words that
    // nobody sees.
    input.current?.setAttribute('aria-label', label)
    input.current?.toggleAttribute('aria-disabled', isOff)
    if (isOff) input.current?.setAttribute('aria-disabled', 'true')
  })
  const share = to > from ? (Math.min(to, Math.max(from, value)) - from) / (to - from) : 0
  // What can go below zero is filled from there, so that nothing is filled at zero.
  const zero = from < 0 && to > 0 ? -from / (to - from) : null
  const fill = zero === null ? { width: along(share) } : { left: along(Math.min(zero, share)), width: `calc(${String(Math.abs(share - zero))} * (100% - 24px))` }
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
        <span className="slider-fill" style={fill} />
        {Array.from({ length: steps }, (_, i) => (
          <span
            key={i}
            className="slider-dot"
            data-on={i / (steps - 1) < share || undefined}
            style={{ left: along(i / (steps - 1)) }}
          />
        ))}
        <SliderTrack className="slider-track" data-takes-press="" data-again="">
          <SliderThumb className="slider-thumb" inputRef={input} aria-describedby={describedBy} />
        </SliderTrack>
      </Slid>
      {why}
    </div>
  )
}
