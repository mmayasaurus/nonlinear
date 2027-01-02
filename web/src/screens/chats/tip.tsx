import { useEffect, useState } from 'react'
import { Actions } from '../../parts/actions/actions.tsx'
import { MenuItem, MenuRule } from '../../parts/actions/offer.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Picker } from '../../parts/picker.tsx'
import { NewCanvasDialog } from '../canvas/new-canvas.tsx'
import type { ChatTip, TipAction } from './tips.ts'

export interface ShownTip {
  tip: ChatTip
  /** Another one for each time that a tip comes, in whichever chat. */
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

/** The tips that came in this window and still stand where they came. Only those are said. One that
    stood there already, as in a chat that is opened again, after a reload or in a second window,
    isn't news. Nor is one that only waited while an agent asked something. */
const news = new Set<string>()
export const tipCame = (stamp: string) => { news.add(stamp) }

/** For VoiceOver: a tip that has just come, once and when there is a pause. The focus stays where it is. */
export function TipAnnouncement({ shown }: { shown: ShownTip | undefined }) {
  const stamp = shown?.stamp
  useEffect(() => stamp === undefined ? undefined : () => { news.delete(stamp) }, [stamp])
  return (
    <p className="unseen" role="status" aria-live="polite" aria-atomic="true">
      {shown && news.has(shown.stamp) ? `${shown.tip.says} ${shown.actionLabel}.` : ''}
    </p>
  )
}

export function actionLabelFor(tip: ChatTip): string {
  const action: TipAction | undefined = tip.action
  if (action === 'opinions') return 'Ask for opinions…'
  if (action === 'canvas') return 'New canvas…'
  // The name that it has in the menu of the message.
  if (action === 'issue') return 'Create issue…'
  return 'Show setting'
}

export interface TipNewCanvasProps {
  projects: readonly { id: number; name: string }[]
  /** The project of this chat. Without one somebody has to choose, as soon as there are several. */
  project: number | undefined
  off: string | undefined
  onCreate: (project: number, title: string) => Promise<unknown>
  onClose: () => void
  returnTo: ReturnTo
}

/** "New canvas…" of the tip: the same small window as at the canvases, with the project if the chat has none. */
export function TipNewCanvas({ projects, project: own, off, onCreate, onClose, returnTo }: TipNewCanvasProps) {
  const [picked, setPicked] = useState<number | undefined>(projects.length === 1 ? projects[0]?.id : undefined)
  const project = own ?? picked
  return (
    <NewCanvasDialog
      onAdd={async (title) => { if (project !== undefined) await onCreate(project, title) }}
      {...{ off, onClose, returnTo }}
      isIncomplete={project === undefined}
    >
      {own === undefined && projects.length > 1 && (
        <Picker label="Project" none="Choose project" caret value={picked ?? null} choices={projects.map(({ id, name }) => ({ id, name }))} onChange={setPicked} />
      )}
    </NewCanvasDialog>
  )
}
