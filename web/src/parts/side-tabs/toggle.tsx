import { Tooltip, TooltipTrigger } from 'react-aria-components/Tooltip'
import { Icon } from '../../icons/icon.tsx'
import { capsFor } from '../../keys.ts'
import { MayBeOff } from '../button.tsx'
import { Words } from '../long-words.tsx'

export interface SidebarToggleProps {
  isOpen: boolean
  /** Count of running helpers/commands shown as a small badge while anything runs (WatchSide.png). */
  runningCount?: number | undefined
  onToggle: () => void
}

/** Button in the chat or room header that shows and hides the sidebar (⌥⌘B). */
export function SidebarToggle({ isOpen, runningCount = 0, onToggle }: SidebarToggleProps) {
  const action = isOpen ? 'Hide sidebar' : 'Show sidebar'
  const shortcut = capsFor('sidebar').join('')
  const tip = shortcut ? `${action} (${shortcut})` : action
  const aria =
    runningCount > 0
      ? `${action}, ${String(runningCount)} running`
      : action

  return (
    <TooltipTrigger delay={250} closeDelay={0}>
      <MayBeOff
        className="stabs-toggle"
        again
        aria-label={aria}
        aria-pressed={isOpen}
        data-open={isOpen || undefined}
        onPress={onToggle}
      >
        <Icon name="sidepanel" size={16} />
        {runningCount > 0 && <span className="stabs-toggle-count" aria-hidden="true">{runningCount}</span>}
      </MayBeOff>
      <Tooltip className="off-why" placement="bottom" offset={7}>
        <Words>{tip}</Words>
      </Tooltip>
    </TooltipTrigger>
  )
}
