import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import type { Does } from './made-of.ts'

const marks: Readonly<Record<Exclude<Does, 'stopped'>, IconName>> = {
  read: 'docs', started: 'start', sent_back: 'undo', asked: 'rooms', checked: 'check', merged: 'pr', held: 'blocked', paused: 'pause', said_yes: 'check', wrote_plan: 'list',
}

/** The mark of something that happened. The words beside it say the same. */
export function DoesMark({ does, size }: { does: Does; size: number }) {
  return does === 'stopped' ? <Stop isQuiet size={Math.round(size * 0.62)} /> : <Icon name={marks[does]} size={size} />
}

/** The square of "Stop everything". `isQuiet`: what was stopped, not the button. */
export function Stop({ size = 10, isQuiet = false }: { size?: number; isQuiet?: boolean }) {
  return <span className="lead-stop" data-quiet={isQuiet || undefined} style={{ width: size, height: size }} />
}
