import { useEffect, useRef, useState } from 'react'
import { Actions } from '../../parts/actions/actions.tsx'
import { MenuItem, MenuRule } from '../../parts/actions/offer.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Problem, useSending } from '../panes/sending.tsx'
import type { ChatTip, TipAction } from './tips.ts'

export interface ShownTip {
  tip: ChatTip
  /** Unique stamp for this tip appearance so a screen reader announces it once. */
  stamp: string
  /** Label for the primary button ("Show setting", "Ask for opinions…", etc.). */
  actionLabel: string
}

interface TipBarProps {
  shown: ShownTip
  off: string | undefined
  settingsHref: string | undefined
  onAction: () => void
  onLearnMore: (() => void) | undefined
  onClose: () => void
  onHideHere: () => void
  onTurnOff: () => void
}

/** One quiet line above the message box: no colored box, no blinking icon, no exclamation mark.
    Never takes focus when appearing, and announces itself once politely to screen readers. */
export function TipBar({ shown, off, settingsHref, onAction, onLearnMore, onClose, onHideHere, onTurnOff }: TipBarProps) {
  const { tip, actionLabel } = shown
  return (
    <div className="around-tip" data-actions data-tip={tip.rule}>
      <span className="around-tip-says">{tip.says}</span>
      <span className="around-tip-acts">
        <Button look="text" size="snug" off={off} onPress={onAction}>{actionLabel}</Button>
        {onLearnMore && <Button look="quiet" size="snug" onPress={onLearnMore}>Learn more</Button>}
        <Actions name="Tip" menuName="Tips">
          <MenuItem icon="away" off={off} onAction={onHideHere}>Hide tips in this chat</MenuItem>
          <MenuItem icon="quiet" off={off} onAction={onTurnOff}>Turn off tips</MenuItem>
          {settingsHref !== undefined && <MenuRule />}
          {settingsHref !== undefined && <MenuItem icon="display" href={settingsHref}>Around the message box…</MenuItem>}
        </Actions>
        <IconButton icon="close" iconSize={12} size={26} label="Close tip" off={off} onPress={onClose} />
      </span>
    </div>
  )
}

/** Polite live region that announces each new tip once without moving focus. */
export function TipAnnouncement({ shown }: { shown: ShownTip | undefined }) {
  const last = useRef('')
  const [said, setSaid] = useState('')
  const stamp = shown?.stamp ?? ''
  const text = shown ? `${shown.tip.says} ${shown.actionLabel}.` : ''
  useEffect(() => {
    if (stamp !== '' && stamp !== last.current) {
      last.current = stamp
      setSaid(text)
    } else if (stamp === '' && last.current !== '') {
      last.current = ''
      setSaid('')
    }
  }, [stamp, text])
  return <p className="unseen" role="status" aria-live="polite" aria-atomic="true">{said}</p>
}

export function actionLabelFor(tip: ChatTip): string {
  const action: TipAction | undefined = tip.action
  if (action === 'opinions') return 'Ask for opinions…'
  if (action === 'canvas') return 'New canvas…'
  if (action === 'message-menu') return 'Show message menu'
  return 'Show setting'
}

interface TipNewCanvasProps {
  isOpen: boolean
  projects: readonly { id: number; name: string }[]
  initialProject: number | undefined
  off: string | undefined
  onCreate: (project: number, title: string) => Promise<unknown>
  onClose: () => void
}

/** Opens when the canvas tip's "New canvas…" button is pressed. */
export function TipNewCanvas({ isOpen, projects, initialProject, off, onCreate, onClose }: TipNewCanvasProps) {
  const [title, setTitle] = useState('')
  const [picked, setPicked] = useState<number | undefined>(initialProject ?? projects[0]?.id)
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('new-canvas')
  if (!isOpen) return null
  const project = initialProject ?? picked ?? projects[0]?.id
  const isEmpty = title.trim() === '' || project === undefined
  const close = () => { if (!isSending) { setTitle(''); onClose() } }
  const submit = () => {
    if (isEmpty || off !== undefined) return
    send('new-canvas', async () => { await onCreate(project, title.trim()) }, () => { setTitle(''); onClose() })
  }
  return (
    <Dialog
      title="New canvas"
      isOpen
      width={440}
      onClose={close}
      stays={isSending}
      actions={
        <>
          <Button isDisabled={isSending} onPress={close}>Cancel</Button>
          <Button look="primary" isDisabled={isEmpty} isPending={isSending} off={off} onPress={submit}>Create canvas</Button>
        </>
      }
    >
      <form onSubmit={(event) => { event.preventDefault(); submit() }}>
        {initialProject === undefined && projects.length > 1 && (
          <Picker
            label="Project"
            none="Choose project"
            caret
            value={project ?? null}
            choices={projects.map(({ id, name }) => ({ id, name }))}
            onChange={(to) => { setPicked(to) }}
          />
        )}
        <Field label="Title" autoFocus value={title} onChange={setTitle} placeholder="What do you want to sketch?" />
      </form>
      <Problem>{problem}</Problem>
    </Dialog>
  )
}
