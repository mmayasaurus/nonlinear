import {
  use,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import { Dialog, DialogTrigger, Heading } from 'react-aria-components/Dialog'
import { Popover, type PopoverProps } from 'react-aria-components/Popover'
import { Text } from 'react-aria-components/Text'
import { AnyWords } from './any-words.tsx'
import { reasonOf, useHanging, type Anchor, type ReturnTo } from './hanging.ts'
import { few } from './listed.ts'
import { RestOf } from './long-list.tsx'
import { Words } from './long-words.tsx'
import { AllOff } from './off.tsx'
import './pop.css'
import './popup.css'

/** What a small window hangs on, and what happens when it opens and closes. */
export type Hung = {
  /** `byItself`: nobody closed it. What it hangs on went away, or can't be used any more. */
  onOpenChange?: (isOpen: boolean, byItself?: boolean) => void
  /** Where the focus goes if what had it before is gone. Without it: the page itself. */
  returnTo?: ReturnTo | undefined
  side?: PopoverProps['placement']
} & (
  | {
      /** What opens it: a `Button` or an `IconButton`. */
      button: ReactElement
      isOpen?: boolean
    }
  | {
      /** What it hangs on, if no button opens it. */
      anchor: Anchor
      isOpen: boolean
    }
)

type PopupProps = Hung & {
  /** What it is about. VoiceOver says it. */
  label: string
  /** What is in it. As a function it is given what closes it. */
  children: ReactNode | ((close: () => void) => ReactNode)
  /** In pixels. */
  width?: number
}

/** A small window that hangs on what it belongs to: more than a menu, less than a
    `Dialog`. Esc and a press beside it close it. If its button goes off meanwhile, it closes
    too. But with a `Field` in it, it stays, and everything in it is off for the same reason.
    With a `Field` or a day to pick in it, it also stays when agents move what it hangs on. */
export function Popup({
  label,
  children,
  isOpen,
  onOpenChange,
  returnTo,
  side = 'bottom end',
  width = 312,
  ...of
}: PopupProps) {
  const beforeButton = useRef<HTMLSpanElement>(null)
  const dialog = useRef<HTMLElement>(null)
  const button = 'button' in of ? of.button : undefined
  const anchor = 'anchor' in of ? of.anchor : undefined
  // It can hang in another small window, and then what is off there is off here too.
  const around = use(AllOff)
  const off = reasonOf(button) ?? around
  const { open, pop } = useHanging({
    on: () => (anchor ? anchor.current : beforeButton.current?.nextElementSibling),
    isOpen,
    onOpenChange,
    isOff: reasonOf(button) !== undefined,
    returnTo,
    // What somebody has written in it would be lost. A `Field` is off by itself. A day to pick
    // isn't, so that one only stays while nothing is off.
    stays: () => dialog.current?.querySelector(off === undefined ? '.field-box, .day-pick' : '.field-box') !== null,
    bring: anchor?.bring,
  })
  const closeHere = () => {
    open.onOpenChange(false)
  }
  const { height, hold } = useHeld()
  const inside = (
    <AllOff value={off}>
      <Dialog ref={dialog} className="popup" aria-label={label}>
        {({ close }) => (
          // Without a button, React Aria gives a `close` that does nothing.
          <AnyWords>{typeof children === 'function' ? children(anchor ? closeHere : close) : children}</AnyWords>
        )}
      </Dialog>
    </AllOff>
  )
  const place = {
    ...pop,
    placement: side,
    offset: 6,
    style: { width, height },
    onPointerDownCapture: hold,
  } as const
  if (!('button' in of)) {
    return (
      <Popover {...place} {...open} triggerRef={of.anchor}>
        {inside}
      </Popover>
    )
  }
  return (
    <DialogTrigger {...open}>
      <span ref={beforeButton} hidden />
      {of.button}
      <Popover {...place}>{inside}</Popover>
    </DialogTrigger>
  )
}

/** The height of a window while something in it is pressed. A press can change what is in it,
    such as which lines there are. Near the edge of the screen it would move then, and the
    press would end on something else. So its height changes only when the press is over. */
export function useHeld() {
  const [height, setHeight] = useState<number>()
  useEffect(() => {
    if (height === undefined) return
    const listening = new AbortController()
    const release = () => {
      setHeight(undefined)
    }
    // Whoever drags a link or a text never lets go of a pointer: that ends in "dragend".
    for (const end of ['pointerup', 'pointercancel', 'dragend']) {
      window.addEventListener(end, release, listening)
    }
    return () => {
      listening.abort()
    }
  }, [height])
  return {
    height,
    hold: ({ button, ctrlKey, currentTarget }: PointerEvent<HTMLElement>) => {
      // The menu of the browser doesn't say when the button is let go.
      if (button === 0 && !ctrlKey) setHeight(currentTarget.getBoundingClientRect().height)
    },
  }
}

interface AskProps {
  /** The question in a few words, such as "Put 3 issues in the trash?". */
  title: string
  /** The issue that it is about, or whatever else: `TST-14, Say who has it`. It stands below
      the title. Lists move while somebody reads, so the place alone doesn't tell. `null`
      only if the title names it. */
  about: string | readonly string[] | null
  /** A list with its own order and lines that must stay visible. */
  details?: ReactNode
  /** Smaller, below that. */
  note?: ReactNode
  /** Beside the title: a `Portrait`, usually. */
  lead?: ReactNode
  /** What happens then. */
  children?: ReactNode
  /** The answers, as `Button`s. Each one also has to close the question. */
  answers: ReactNode
  /** What it is about, on the screen. */
  anchor: Anchor
  isOpen: boolean
  /** It is closed: by Esc, by a press beside it, or because what it hangs on went away.
      That doesn't mean that nobody answered. If an answer takes away what the question hangs
      on, this comes right after it. `byItself`: what it hangs on went away, and nobody closed
      it. */
  onClose: (byItself?: boolean) => void
  /** Where the focus goes then, if what had it before is gone. Without it: the page itself. */
  returnTo?: ReturnTo
  side?: PopoverProps['placement']
  width?: number
}

/** A question that hangs on what it is about. None of its answers has the focus at first,
    so Enter alone picks none. */
export function Ask({
  title,
  about: given,
  details,
  note,
  lead,
  children,
  answers,
  onClose,
  side = 'bottom start',
  width = 336,
  ...where
}: AskProps) {
  const about = typeof given === 'string' || given === null ? given : few(given)
  return (
    <Popup
      {...where}
      label={about ? `${title}, ${about}` : title}
      side={side}
      width={width}
      onOpenChange={(isOpen, byItself) => {
        if (!isOpen) onClose(byItself)
      }}
    >
      <div className="ask">
        <div className="ask-top">
          <AnyWords inRow>{lead}</AnyWords>
          <Heading className="ask-title" level={3}>
            <Words>{title}</Words>
            {about && <span className="ask-about"><AnyWords>{about}</AnyWords></span>}
            {note && <span className="ask-note"><AnyWords>{note}</AnyWords></span>}
          </Heading>
        </div>
        {details}
        {given && typeof given !== 'string' && <RestOf names={given} />}
        {children && (
          <Text slot="description" elementType="div" className="ask-text">
            <AnyWords>{children}</AnyWords>
          </Text>
        )}
        <div className="ask-answers"><AnyWords inRow>{answers}</AnyWords></div>
      </div>
    </Popup>
  )
}
