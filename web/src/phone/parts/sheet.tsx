import type { ReactNode } from 'react'
import { Dialog, Heading } from 'react-aria-components/Dialog'
import { Modal, ModalOverlay } from 'react-aria-components/Modal'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { useFocusBack, type ReturnTo } from '../../parts/hanging.ts'
import { Say } from './press.tsx'

interface SheetProps {
  title: string
  /** Above the title, such as the issue that it is about. */
  about?: string | undefined
  isOpen: boolean
  /** By Esc, by a press beside it, or by its own button. Nothing may be lost then. */
  onClose: () => void
  /** What the button at the top right says. `null` only if a button inside closes it. */
  close?: string | null
  /** A page of the sheet before this one. */
  back?: { name: string; onPress: () => void } | undefined
  /** `alertdialog` for a question that comes by itself. */
  role?: 'dialog' | 'alertdialog'
  /** What there is to press, below what scrolls. */
  foot?: ReactNode
  returnTo?: ReturnTo | undefined
  children?: ReactNode
}

/** Something that comes up from below. What was there stays behind it. It is never pulled down
    only: there is a button that does the same. */
export function Sheet({ title, about, isOpen, onClose, close = 'Close', back, role = 'dialog', foot, returnTo, children }: SheetProps) {
  const restoreFocus = useFocusBack(isOpen, returnTo)
  return (
    <ModalOverlay
      className="sheet-ground veil-of-phone"
      isDismissable
      isOpen={isOpen}
      onOpenChange={(open) => { if (!open) onClose() }}
      restoreFocus={restoreFocus}
    >
      <Modal className="sheet-frame">
        <Dialog className="sheet" role={role}>
          <span className="sheet-grip" aria-hidden="true" />
          {back && <div className="sheet-back"><Say onPress={back.onPress}>{back.name}</Say></div>}
          <div className="sheet-head">
            <div>
              {about !== undefined && <p className="small"><Words>{about}</Words></p>}
              <Heading slot="title" className="sheet-title"><Words>{title}</Words></Heading>
            </div>
            {close !== null && <Say onPress={onClose}>{close}</Say>}
          </div>
          {children !== undefined && <Scroller label={title} className="sheet-goes-on">{children}</Scroller>}
          {foot !== undefined && <div className="sheet-foot">{foot}</div>}
        </Dialog>
      </Modal>
    </ModalOverlay>
  )
}
