import type { ReactNode } from 'react'
import { IconsProvider } from '../../icons/ink.tsx'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { PriorityMark, StatusMark, statusName, type Priority, type StatusKind } from '../../icons/marks.tsx'
import type { Wearing } from './wear.ts'

/** A part of the page that wears a look of its own: its ground, its words and its fonts. */
export function Wears({ wears: { theme, font, icons, style }, className, children }: { wears: Wearing; className?: string; children: ReactNode }) {
  return (
    <div className={className === undefined ? 'wears' : `wears ${className}`} data-theme={theme} data-font={font} style={style}>
      <IconsProvider set={icons}>{children}</IconsProvider>
    </div>
  )
}

const places: readonly { icon: IconName; name: string }[] = [
  { icon: 'waiting', name: 'Waiting' }, { icon: 'board', name: 'Board' }, { icon: 'docs', name: 'Docs' }, { icon: 'comment', name: 'Chats' },
]
const rows: readonly { number: number; kind: StatusKind; priority: Priority; words: string }[] = [
  { number: 14, kind: 'progress', priority: 1, words: 'Two agents can’t claim the same issue' },
  { number: 21, kind: 'stuck', priority: 2, words: 'Bring issues over from the old tracker' },
  { number: 12, kind: 'review', priority: 3, words: 'Drag a card between columns' },
  { number: 6, kind: 'needs_check', priority: 2, words: 'Undo anything an agent did' },
  { number: 32, kind: 'done', priority: 4, words: 'Save a full copy first' },
]
const states: readonly { kind: StatusKind; color: string }[] = [
  { kind: 'progress', color: 'prog' }, { kind: 'review', color: 'rev' }, { kind: 'needs_check', color: 'check' }, { kind: 'done', color: 'done' }, { kind: 'stuck', color: 'stuck' },
]

/** A small piece of the app, so that a change shows at once. It is only a picture. */
export function Preview({ wears, label, isTight }: { wears: Wearing; label: string; isTight: boolean }) {
  return (
    <div role="img" aria-label={label} className="looks-preview" data-tight={isTight || undefined}>
      <Wears wears={wears}>
        <div className="looks-preview-places">
          {places.map(({ icon, name }, i) => (
            <span key={name} data-on={i === 0 || undefined}><Icon name={icon} size={17} />{name}</span>
          ))}
        </div>
        {rows.map(({ number, kind, priority, words }) => (
          <div key={number} className="looks-preview-row">
            <PriorityMark level={priority} size={15} silent />
            <span className="looks-preview-number">{number}</span>
            <StatusMark kind={kind} size={17} silent />
            <span className="looks-preview-words">{words}</span>
          </div>
        ))}
        <div className="looks-preview-foot">
          <div className="looks-preview-states">
            {states.map(({ kind, color }) => (
              <span key={kind} style={{ color: `var(--${color})` }}><StatusMark kind={kind} size={16} silent />{statusName(kind)}</span>
            ))}
          </div>
          <div className="looks-preview-card">
            <strong>Drag a card between columns</strong>
            <span><Icon name="pr" size={16} />Pull request 31</span>
          </div>
          <div className="looks-preview-ask"><strong>An agent asks:</strong> keep closed issues for a day, or for a week?</div>
          <div className="looks-preview-buttons">
            <span className="button button-primary button-medium"><Icon name="send" size={16} />Answer</span>
            <span className="button button-secondary button-medium">Later</span>
            <span className="looks-preview-link">Open the issue</span>
          </div>
        </div>
      </Wears>
    </div>
  )
}

const entries: readonly { icon: IconName; name: string }[] = [
  { icon: 'waiting', name: 'Waiting on you' }, { icon: 'inbox', name: 'Inbox' }, { icon: 'person', name: 'My issues' }, { icon: 'mine', name: 'All issues' },
  { icon: 'board', name: 'Board' }, { icon: 'docs', name: 'Docs' }, { icon: 'rooms', name: 'Rooms' }, { icon: 'calendar', name: 'Calendar' },
]
const foot: readonly { icon: IconName; name: string }[] = [
  { icon: 'stats', name: 'Usage and stats' }, { icon: 'crew', name: 'Crew and accounts' }, { icon: 'trash', name: 'Trash' }, { icon: 'display', name: 'Preferences' },
]

/** The sidebar, as a picture, with the icons of one set. */
export function SidePicture() {
  const line = ({ icon, name }: { icon: IconName; name: string }, i: number) => (
    <span key={name} data-on={i === 4 || undefined}><Icon name={icon} />{name}</span>
  )
  return (
    <div className="looks-side" aria-hidden="true">
      <div>{entries.map(line)}</div>
      <div>{foot.map((one) => line(one, -1))}</div>
    </div>
  )
}
