import { IconButton } from '../../parts/button.tsx'
import { Keys } from '../../parts/keys.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { AllOff } from '../../parts/off.tsx'
import type { IssuePageProps } from './props.ts'

type IssueMenuProps = Pick<IssuePageProps, 'off' | 'onMoveTeam' | 'onCopyMarkdown' | 'onCopyBranch' | 'onTrash'> & {
  id: string
  history: string | null
  isFlagged: boolean
  onFlag: (isOn: boolean) => void
  /** Opens the question until when. Without it the issue can't be snoozed here. */
  onSnooze?: (() => void) | undefined
  /** Somebody has it, so it is asked first. */
  asksTrash: boolean
}

/** The menu of the whole issue. What only reads works while nothing can be changed. */
export function IssueMenu({ id, history, isFlagged, onFlag, onSnooze, off, onMoveTeam, onCopyMarkdown, onCopyBranch, asksTrash, onTrash }: IssueMenuProps) {
  return (
    <AllOff value={undefined}>
      <Menu label={id} width={262} button={<IconButton icon="more" iconSize={18} size={32} label={`More about ${id}`} />}>
        <MenuItem
          icon="flag"
          off={off}
          onAction={() => {
            onFlag(!isFlagged)
          }}
        >
          {isFlagged ? 'Take your flag off' : 'Put your flag on it'}
        </MenuItem>
        {onSnooze && (
          <MenuItem icon="moon" off={off} right={<Keys press={['H']} />} onAction={onSnooze}>
            Snooze…
          </MenuItem>
        )}
        {history !== null && (
          <MenuItem icon="away" href={history}>
            Show the history
          </MenuItem>
        )}
        {onMoveTeam && (
          <MenuItem icon="folder" off={off} onAction={onMoveTeam}>
            Move it to another team…
          </MenuItem>
        )}
        <MenuRule />
        <MenuItem icon="docs" onAction={onCopyMarkdown}>
          Copy as Markdown
        </MenuItem>
        <MenuItem icon="pr" onAction={onCopyBranch}>
          Copy a name for its branch
        </MenuItem>
        <MenuRule />
        <MenuItem icon="trash" off={off} onAction={onTrash}>
          {asksTrash ? 'Put it in the trash…' : 'Put it in the trash'}
        </MenuItem>
      </Menu>
    </AllOff>
  )
}
