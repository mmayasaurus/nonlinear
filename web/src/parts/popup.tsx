import type { ReactElement, ReactNode, RefObject } from 'react'
import { Dialog, DialogTrigger, Heading } from 'react-aria-components/Dialog'
import { Popover, type PopoverProps } from 'react-aria-components/Popover'
import { Text } from 'react-aria-components/Text'
import './pop.css'
import './popup.css'

interface PopupProps {
  /** What it is about. VoiceOver says it. */
  label: string
  /** What is in it. As a function it is given what closes it. */
  children: ReactNode | ((close: () => void) => ReactNode)
  /** What opens it: a `Button` or an `IconButton`. */
  button?: ReactElement
  /** What it hangs on, if no button opens it. Then `isOpen` says whether it is open. */
  anchor?: RefObject<Element | null>
  isOpen?: boolean
  onOpenChange?: (isOpen: boolean) => void
  side?: PopoverProps['placement']
  /** In pixels. */
  width?: number
}

/** A small window that hangs on what it belongs to: more than a menu, less than a
    `Dialog`. Esc and a press beside it close it. */
export function Popup({
  label,
  children,
  button,
  anchor,
  isOpen,
  onOpenChange,
  side = 'bottom end',
  width = 312,
}: PopupProps) {
  const open = { isOpen, onOpenChange }
  const inside = (
    <Dialog className="popup" aria-label={label}>
      {({ close }) => (typeof children === 'function' ? children(close) : children)}
    </Dialog>
  )
  const place = { className: 'pop', placement: side, offset: 6, style: { width } } as const
  if (!button) {
    return (
      <Popover {...place} {...open} triggerRef={anchor}>
        {inside}
      </Popover>
    )
  }
  return (
    <DialogTrigger {...open}>
      {button}
      <Popover {...place}>{inside}</Popover>
    </DialogTrigger>
  )
}

interface AskProps {
  /** The question in a few words, such as "Put 3 issues in the trash?". */
  title: string
  /** Smaller, below the title. */
  note?: ReactNode
  /** Beside the title: a `Portrait`, usually. */
  lead?: ReactNode
  /** What happens then. */
  children?: ReactNode
  /** The answers, as `Button`s. Each one also has to close the question. */
  answers: ReactNode
  /** What it is about, on the screen. */
  anchor: RefObject<Element | null>
  isOpen: boolean
  /** It was closed without an answer, by Esc or a press beside it. */
  onClose: () => void
  side?: PopoverProps['placement']
  width?: number
}

/** A question that hangs on what it is about. None of its answers has the focus at first,
    so Enter alone picks none. */
export function Ask({
  title,
  note,
  lead,
  children,
  answers,
  onClose,
  side = 'bottom start',
  width = 336,
  ...where
}: AskProps) {
  return (
    <Popup
      {...where}
      label={title}
      side={side}
      width={width}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <div className="ask">
        <div className="ask-top">
          {lead}
          <Heading className="ask-title" level={3}>
            {title}
            {note && <span className="ask-note">{note}</span>}
          </Heading>
        </div>
        {children && (
          <Text slot="description" elementType="div" className="ask-text">
            {children}
          </Text>
        )}
        <div className="ask-answers">{answers}</div>
      </div>
    </Popup>
  )
}
