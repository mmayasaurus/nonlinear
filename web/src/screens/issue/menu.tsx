import type { IssueRow } from '../../wire/IssueRow.ts'
import type { Known } from '../issues/view.ts'
import { IssueLines } from '../../parts/actions/issue.tsx'
import { useRef, useState } from 'react'
import type { Anchor, ReturnTo } from '../../parts/hanging.ts'
import { useSendingTold } from '../panes/sending.tsx'
import { NameAsk } from '../templates/templates.tsx'
import { IconButton } from '../../parts/button.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { AllOff } from '../../parts/off.tsx'
import type { IssuePageProps } from './props.ts'

export type IssueMenuProps = Pick<IssuePageProps, 'off' | 'onSaveTemplate' | 'onMoveTeam'> & {
  id: string
  projectLink?: { href: string; name: string } | undefined
  onCopyBrief?: IssuePageProps['onCopyBrief']
  onCopyMarkdown?: (() => void) | undefined
  onCopyBranch?: (() => void) | undefined
  onTrash?: (() => void) | undefined
  onWake?: (() => void) | undefined
  /** On a row, the same menu hangs on the line instead of the page's button. */
  row?: {
    anchor: Anchor; returnTo: ReturnTo; onClose: () => void; crossOffset: number; ids: string[]; snoozeKey: boolean
    rows: readonly IssueRow[]; known: Known; caps: boolean
    href?: string | undefined
    onOpen: ((id: string) => void) | undefined
    onPreview: ((id: string) => void) | undefined
    due: () => void
    estimate: () => void
  }
  history: string | null
  isFlagged: boolean
  onFlag: (isOn: boolean) => void
  /** Opens the question until when. Without it the issue can't be snoozed here. */
  onSnooze?: (() => void) | undefined
  /** Somebody has it, so it is asked first. */
  asksTrash: boolean
}

/** The menu of the whole issue. What only reads works while nothing can be changed. */
export function IssueMenu(props: IssueMenuProps) {
  const { id, off, onSaveTemplate, row } = props
  const more = useRef<HTMLButtonElement>(null)
  const [isOpen, setOpen] = useState(false)
  const [name, setName] = useState('')
  const { send, stateOf } = useSendingTold()
  const [showProblem, setShowProblem] = useState(false)
  const { isSending, problem } = stateOf('save')
  const ids = row?.ids ?? [id]
  const several = ids.length > 1
  const trigger = row ? {
    anchor: row.anchor, returnTo: row.returnTo, side: 'bottom start' as const, crossOffset: row.crossOffset, isOpen: true,
    onOpenChange: (now: boolean) => { if (!now) row.onClose() },
  } : { button: <IconButton ref={more} data-action-button icon="more" iconSize={18} size={32} label={`More about ${id}`} /> }
  return (
    <AllOff value={undefined}>
      <Menu label={several ? `${String(ids.length)} issues selected` : id} width={262} {...trigger}>
        {props.projectLink && <MenuItem href={props.projectLink.href}>{props.projectLink.name}</MenuItem>}
        <IssueLines {...props} save={() => { setOpen(true) }} />
      </Menu>
      {onSaveTemplate && <NameAsk anchor={more} returnTo={() => more.current} title="Save as a template" act="Save template"
        {...{ name, isOpen, isSending, off }} problem={showProblem ? problem : undefined}
        onName={(text) => { setName(text); setShowProblem(false) }}
        onOpenChange={(open) => { setOpen(open); setShowProblem(false) }}
        onDone={() => {
          if (name.trim() === '' || isSending || off) return
          setShowProblem(true)
          send('save', { no: 'The template wasn’t saved.' }, () => onSaveTemplate(name.trim()), () => {
            setOpen(false)
            setName('')
          })
        }} />}
    </AllOff>
  )
}
