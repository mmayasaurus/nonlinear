import {
  useEffect,
  useId,
  useState,
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { Tooltip, TooltipTrigger } from 'react-aria-components/Tooltip'
import './off.css'

/** For every part that can be off. */
export interface CanBeOff {
  /** Why it can't be used now, such as "Not while Nonlinear doesn’t answer". The keyboard
      still reaches it then, and it says this when it is pointed at or reached. */
  off?: string | undefined
}

interface Shown {
  /** What it stands at. */
  at: Element
  by: 'pointer' | 'keyboard'
}

const nothing: Off = { whileOff: {}, describedBy: undefined, why: undefined }

interface Off {
  whileOff: {
    'data-off'?: true
    onPointerEnter?: (event: PointerEvent) => void
    onPointerLeave?: () => void
    onFocus?: (event: FocusEvent) => void
    onBlur?: () => void
  }
  describedBy: string | undefined
  why: ReactNode
}

/** What a part needs to be off: `whileOff` for its outermost element, `describedBy` for what
    has the focus, and `why` to put right behind it. The part itself sees to it that nothing
    happens. It has to stay the same element, or the focus would be lost each time. */
export function useOff(off: string | undefined): Off {
  const id = useId()
  const [shown, setShown] = useState<Shown | null>(null)
  if (off === undefined && shown) setShown(null)
  const hide = () => {
    setShown(null)
  }

  useEffect(() => {
    if (!shown) return
    // Before anything else: Esc takes these words away, and not the dialog behind them.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setShown(null)
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
    }
  }, [shown])

  if (off === undefined) return nothing

  const why: ReactNode = (
    <>
      <span id={id} hidden>
        {off}
      </span>
      <TooltipTrigger isOpen={shown !== null}>
        <Tooltip
          className={shown?.by === 'pointer' ? 'off-why off-why-pointed' : 'off-why'}
          placement="bottom start"
          offset={7}
          triggerRef={{ current: shown?.at ?? null }}
          onPointerEnter={() => {
            setShown(shown)
          }}
          onPointerLeave={hide}
        >
          {off}
        </Tooltip>
      </TooltipTrigger>
    </>
  )
  return {
    whileOff: {
      'data-off': true,
      onPointerEnter: ({ currentTarget }: PointerEvent) => {
        setShown((now) => now ?? { at: currentTarget, by: 'pointer' })
      },
      onPointerLeave: () => {
        setShown((now) => (now?.by === 'pointer' ? null : now))
      },
      onFocus: ({ target }: FocusEvent) => {
        const at = target.closest('[data-off]')
        if (at && target.matches(':focus-visible')) setShown({ at, by: 'keyboard' })
      },
      onBlur: hide,
    },
    describedBy: id,
    why,
  }
}
