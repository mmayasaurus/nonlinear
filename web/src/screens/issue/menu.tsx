import { use, useRef, useState, type ReactNode } from 'react'
import type { Anchor, ReturnTo } from '../../parts/hanging.ts'
import { issueCopies } from '../copying.ts'
import { Around } from '../shell/around.ts'
import { addressOf } from '../shell/screen.ts'
import { useSendingTold } from '../panes/sending.tsx'
import { NameAsk } from '../templates/templates.tsx'
import { IconButton } from '../../parts/button.tsx'
import { Keys } from '../../parts/keys.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { AllOff } from '../../parts/off.tsx'
import type { IssuePageProps } from './props.ts'

type IssueMenuProps = Pick<IssuePageProps, 'off' | 'onSaveTemplate' | 'onMoveTeam'> & {
  id: string
  onCopyBrief?: IssuePageProps['onCopyBrief']
  onCopyMarkdown?: (() => void) | undefined
  onCopyBranch?: (() => void) | undefined
  onTrash?: (() => void) | undefined
  onWake?: (() => void) | undefined
  /** On a row, the same menu hangs on the line instead of the page's button. */
  row?: { anchor: Anchor; returnTo: ReturnTo; onClose: () => void; crossOffset: number; ids: string[]; snoozeKey: boolean }
  children?: ReactNode
  history: string | null
  isFlagged: boolean
  onFlag: (isOn: boolean) => void
  /** Opens the question until when. Without it the issue can't be snoozed here. */
  onSnooze?: (() => void) | undefined
  /** Somebody has it, so it is asked first. */
  asksTrash: boolean
}

/** The menu of the whole issue. What only reads works while nothing can be changed. */
export function IssueMenu({ id, history, isFlagged, onFlag, onSnooze, onWake, off, onSaveTemplate, onMoveTeam, onCopyMarkdown, onCopyBrief, onCopyBranch, asksTrash, onTrash, row, children }: IssueMenuProps) {
  const more = useRef<HTMLButtonElement>(null)
  const [isOpen, setOpen] = useState(false)
  const [name, setName] = useState('')
  const { send, stateOf } = useSendingTold()
  const [showProblem, setShowProblem] = useState(false)
  const { isSending, problem } = stateOf('save')
  const ids = row?.ids ?? [id]
  const several = ids.length > 1
  const favorite = use(Around)?.favoriteFor?.(addressOf('/issue/:issue', { issue: id }))
  const trigger = row ? {
    anchor: row.anchor, returnTo: row.returnTo, side: 'bottom start' as const, crossOffset: row.crossOffset, isOpen: true,
    onOpenChange: (now: boolean) => { if (!now) row.onClose() },
  } : { button: <IconButton ref={more} icon="more" iconSize={18} size={32} label={`More about ${id}`} /> }
  return (
    <AllOff value={undefined}>
      <Menu label={several ? `${String(ids.length)} issues selected` : id} width={262} {...trigger}>
        {children}
        <MenuItem icon="flag" off={off} onAction={() => { onFlag(!isFlagged) }}>
          {isFlagged ? 'Remove flag' : several ? 'Flag them' : 'Flag issue'}
        </MenuItem>
        {onWake ? (
          <MenuItem icon="moon" off={off} onAction={onWake}>Unsnooze</MenuItem>
        ) : onSnooze && (
          <MenuItem icon="moon" off={off} right={(!row || row.snoozeKey) && <Keys press={['H']} />} onAction={onSnooze}>Snooze…</MenuItem>
        )}
        {!several && favorite && (
          <MenuItem icon="star" off={off ?? favorite.off} onAction={favorite.toggle}>
            {favorite.isOn ? 'Remove from Favorites' : 'Add to Favorites'}
          </MenuItem>
        )}
        {history !== null && <MenuItem icon="away" href={history}>Show history</MenuItem>}
        {onSaveTemplate && <MenuItem icon="mine" off={off} onAction={() => { setOpen(true) }}>Save as a template…</MenuItem>}
        <MenuRule />
        {issueCopies(ids).map(({ id, words, icon, onDo }) => <MenuItem key={id} icon={icon} onAction={onDo}>{words}</MenuItem>)}
        {onCopyMarkdown && <MenuItem icon="docs" onAction={onCopyMarkdown}>Copy as Markdown</MenuItem>}
        {onCopyBrief && <MenuItem icon="docs" onAction={onCopyBrief}>Copy brief</MenuItem>}
        {onCopyBranch && <MenuItem icon="pr" onAction={onCopyBranch}>Copy branch name</MenuItem>}
        {(onMoveTeam || onTrash) && <MenuRule />}
        {onMoveTeam && <MenuItem icon="folder" off={off} onAction={onMoveTeam}>
          {several ? 'Move them to another team…' : 'Move to another team…'}
        </MenuItem>}
        {onTrash && <MenuItem icon="trash" off={off} onAction={onTrash}>
          {several ? 'Move them to Trash…' : asksTrash ? 'Move to Trash…' : 'Move to Trash'}
        </MenuItem>}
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
