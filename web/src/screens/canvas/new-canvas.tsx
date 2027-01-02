import { useState, type ReactNode } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import type { CanvasOf } from '../../wire/CanvasOf.ts'
import { useSaidHere } from '../panes/said-here.ts'
import { Problem, useSending } from '../panes/sending.tsx'
import { entryNow, useGo } from '../shell/router.tsx'
import { canvasHref } from './called.ts'

// "New canvas" stands at the canvases and above the message box of a chat. So it is apart from
// the drawing, which a chat doesn't load.

/** Makes a canvas, and opens it. */
export function useAddCanvas() {
  const say = useSaidHere(true)
  const go = useGo()
  return async (of: CanvasOf, title: string) => {
    const entry = entryNow()
    const id = await say({ canvas_new: { of, title } })
    if (entryNow() === entry) go.to(canvasHref(id))
  }
}

interface NewCanvasDialogProps {
  onAdd: (title: string) => Promise<unknown>
  onClose: () => void
  off: string | undefined
  returnTo: ReturnTo
  /** Something else has to be chosen first. */
  isIncomplete?: boolean
  /** What is asked before the title. */
  children?: ReactNode
}

/** What the canvas is about. It is there only while it is open. */
export function NewCanvasDialog({ onAdd, onClose, off, returnTo, isIncomplete = false, children }: NewCanvasDialogProps) {
  const [title, setTitle] = useState('')
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('new')
  const isEmpty = title.trim() === '' || isIncomplete
  const add = () => {
    if (isEmpty || off !== undefined) return
    send('new', async () => { await onAdd(title.trim()) }, onClose)
  }
  const close = () => { if (!isSending) onClose() }
  return (
    <Dialog
      title="New canvas"
      isOpen
      width={440}
      onClose={close}
      stays={isSending}
      returnTo={returnTo}
      actions={
        <>
          <Button isDisabled={isSending} onPress={close}>Cancel</Button>
          <Button look="primary" isDisabled={isEmpty} isPending={isSending} off={off} onPress={add}>Create canvas</Button>
        </>
      }
    >
      <form onSubmit={(event) => { event.preventDefault(); add() }}>
        {children}
        <Field label="Title" autoFocus value={title} onChange={setTitle} placeholder="What do you want to sketch?" />
      </form>
      <Problem>{problem}</Problem>
    </Dialog>
  )
}
