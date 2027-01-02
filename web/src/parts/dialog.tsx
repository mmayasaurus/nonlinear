import { use, useState, useSyncExternalStore, type ReactNode, type Ref } from 'react'
import { Dialog as Box, Heading, OverlayTriggerStateContext } from 'react-aria-components/Dialog'
import { Modal, ModalOverlay } from 'react-aria-components/Modal'
import { Text } from 'react-aria-components/Text'
import { Around } from '../screens/shell/around.ts'
import { GuideButton } from './guide-button.tsx'
import { AnyWords } from './any-words.tsx'
import { IconButton } from './button.tsx'
import { useFocusBack, type ReturnTo } from './hanging.ts'
import { Words } from './long-words.tsx'
import { Scroller } from './scroller.tsx'
import './dialog.css'

type DialogProps = {
  ref?: Ref<HTMLElement>
  children: ReactNode
  isOpen: boolean
  /** By Esc, a press beside it, or the button at the top right. */
  onClose: () => void
  /** Where the focus goes if what had it before is gone. Without it: the page itself. */
  returnTo?: ReturnTo
  /** In pixels. In a small window it is as wide as there is room. */
  width?: number
  /** `alertdialog` for a question that comes by itself. */
  role?: 'dialog' | 'alertdialog'
  /** A press beside it doesn't close it: something would be lost, or left open. */
  stays?: boolean
} & (
  | {
      /** The buttons at the bottom right, the main one last. */
      actions: ReactNode
      /** At the bottom left, beside the buttons. */
      note?: ReactNode
      close?: string
    }
  | {
      actions?: undefined
      note?: undefined
      /** Puts a button to close it at the top right, and says what that does, such as
          "Close, and keep the draft". `null` only if what is inside says how it closes: its
          answers do, or it shows that Esc does. */
      close: string | null
    }
) & (
  | {
      title: string
      /** Below the title. */
      sub?: ReactNode
      label?: undefined
    }
  | {
      /** For VoiceOver, if what is inside has a head of its own, and scrolls by itself. */
      label: string
      title?: undefined
      sub?: undefined
    }
)

/** A dialog that stands in another and would open together with it waits until that one is open. Each
    makes everything outside it inert, so the one in front has to be the last to open. */
function useAfterOuter() {
  const isInside = use(OverlayTriggerStateContext) !== null
  const [outer] = useState(() => {
    let isOpen = !isInside
    return {
      isOpen: () => isOpen,
      // React listens once everything of this step is on the page, and then asks again.
      listen: () => {
        isOpen = true
        return () => undefined
      },
    }
  })
  return useSyncExternalStore(outer.listen, outer.isOpen, outer.isOpen)
}

/** A small window over the whole screen. Nothing else can be used until it is closed. */
export function Dialog({
  ref,
  children,
  isOpen: wanted,
  onClose,
  returnTo,
  width = 560,
  title,
  sub,
  label,
  actions,
  note,
  close,
  role = 'dialog',
  stays = false,
}: DialogProps) {
  const guide = use(Around)?.guide?.dialog
  const isOpen = useAfterOuter() && wanted
  const restoreFocus = useFocusBack(isOpen, returnTo)
  return (
    <ModalOverlay
      className={width <= 560 ? 'veil veil-narrow' : 'veil'}
      isDismissable={!stays}
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      restoreFocus={restoreFocus}
    >
      <Modal className="dialog-frame" style={{ width }}>
        <Box
          ref={ref}
          className={actions ? 'dialog dialog-with-foot' : 'dialog'}
          role={role}
          aria-label={label}
        >
          {title && (
            <header className="dialog-head">
              <Heading slot="title" className="dialog-title">
                <Words>{title}</Words>
              </Heading>
              {sub && (
                <Text slot="description" elementType="div" className="dialog-sub">
                  <AnyWords>{sub}</AnyWords>
                </Text>
              )}
            </header>
          )}
          {(close ?? guide) && (
            <div className="dialog-close">
              {guide && <GuideButton />}
              {close && <IconButton icon="close" label={close} onPress={onClose} />}
            </div>
          )}
          {title ? (
            <Scroller label={title} className="dialog-body">
              <AnyWords>{children}</AnyWords>
            </Scroller>
          ) : (
            <div className="dialog-bare"><AnyWords inRow>{children}</AnyWords></div>
          )}
          {actions && (
            <footer className="dialog-foot">
              <div className="dialog-note"><AnyWords>{note}</AnyWords></div>
              <AnyWords inRow>{actions}</AnyWords>
            </footer>
          )}
        </Box>
      </Modal>
    </ModalOverlay>
  )
}
