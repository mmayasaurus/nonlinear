import {
  createContext,
  use,
  useEffect,
  useEffectEvent,
  useId,
  useState,
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { Tooltip, TooltipTrigger } from 'react-aria-components/Tooltip'
import { AnyWords } from './any-words.tsx'
import { offToWrite } from './away.ts'
import './off.css'

/** For every part that can be off. */
export interface CanBeOff {
  /** Why it can't be used now, such as "Not while Nonlinear doesn’t answer". The keyboard
      still reaches it then, and it says this when it is pointed at or reached. */
  off?: string | undefined
}

/** Why everything in here is off: a small window stays open with what somebody has written in
    it, although its button is off. */
export const AllOff = createContext<string | undefined>(undefined)

/** Around what only leads to a field, such as a title that is pressed to change it, or "Add a
    line": while Nonlinear is away it isn't off, as the field takes letters then. */
export function StillWrites({ children }: { children: ReactNode }) {
  return <AllOff value={offToWrite(use(AllOff))}>{children}</AllOff>
}

interface Shown {
  /** What it stands at. */
  at: Element
  by: 'pointer' | 'keyboard'
}

const nothing: Off = { isOff: false, whileOff: {}, describedBy: undefined, why: undefined }

interface Off {
  isOff: boolean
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
    happens. It has to stay the same element, or the focus would be lost each time. `isOn`: it can
    be used all the same. */
export function useOff(own: string | undefined, isOn = false, caption?: string): Off {
  const around = use(AllOff)
  const off = isOn ? undefined : (own ?? around)
  const id = useId()
  const [shown, setShown] = useState<Shown | null>(null)
  const explanation = off ?? caption
  if (explanation === undefined && shown) setShown(null)
  const hide = () => {
    setShown(null)
  }
  /** What the keyboard shows stays until the focus goes, also if the pointer has been on it. */
  const leave = () => {
    setShown((now) => (now?.by === 'pointer' ? null : now))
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

  // Whoever is just using it wonders why nothing happens any more.
  const isOff = off !== undefined
  const tellWhoeverHasIt = useEffectEvent(() => {
    const has = document.activeElement
    const at = has?.getAttribute('aria-describedby')?.split(' ').includes(id) && has.closest('[data-off]')
    if (at) setShown({ at, by: 'keyboard' })
  })
  useEffect(() => {
    if (isOff) queueMicrotask(tellWhoeverHasIt)
  }, [isOff])

  if (explanation === undefined) return nothing
  // A pointer can enter before React Aria sees the first move after a key.
  // Use the same explicit trigger for an icon’s hidden caption as for a refusal.
  const needsTip = (at: Element) => {
    if (isOff) return true
    const words = at.querySelector('.button-caption')
    return words && getComputedStyle(words).display === 'none'
  }

  const why: ReactNode = (
    <>
      {isOff && <span id={id} hidden>
        <AnyWords>{off}</AnyWords>
      </span>}
      <TooltipTrigger isOpen={shown !== null}>
        <Tooltip
          className={shown?.by === 'pointer' ? 'off-why off-why-pointed' : 'off-why'}
          placement="bottom start"
          offset={7}
          triggerRef={{ current: shown?.at ?? null }}
          // Where these words stand beside what is off and not in it, as at an icon, going onto them
          // has just taken them away.
          onPointerEnter={() => {
            setShown(shown)
          }}
          onPointerLeave={leave}
        >
          <AnyWords>{explanation}</AnyWords>
        </Tooltip>
      </TooltipTrigger>
    </>
  )
  return {
    isOff,
    whileOff: {
      ...(isOff && { 'data-off': true as const }),
      onPointerEnter: ({ currentTarget }: PointerEvent) => {
        if (needsTip(currentTarget)) setShown((now) => now ?? { at: currentTarget, by: 'pointer' })
      },
      onPointerLeave: leave,
      onFocus: ({ target, currentTarget }: FocusEvent) => {
        const at = isOff ? target.closest('[data-off]') : target.matches(':focus-visible') && needsTip(currentTarget) && currentTarget
        // A press shows it already. Without one, the focus came back from something that has
        // closed by itself.
        if (at) setShown((now) => (now && !target.matches(':focus-visible') ? now : { at, by: 'keyboard' }))
      },
      onBlur: hide,
    },
    describedBy: isOff ? id : undefined,
    why,
  }
}
