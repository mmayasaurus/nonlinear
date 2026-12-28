import type { ReactNode } from 'react'
import { Icon } from '../icons/icon.tsx'
import type { IconName } from '../icons/icons.ts'
import { AnyWords } from './any-words.tsx'
import { Words } from './long-words.tsx'
import './empty.css'

interface EmptyProps {
  /** Such as "Sign in to GitHub first" or "agent-a has nothing now". */
  title: string
  /** Why, and what comes next. */
  children?: ReactNode
  /** With an icon it stands alone on the page. Without one it is a small piece of it. */
  icon?: IconName
  /** The color of the icon, by its job: `done` for "Nothing waits for you". */
  color?: 'acc' | 'done' | 'mut'
  /** What can be done about it, as `Button`s. */
  actions?: ReactNode
  /** Smaller, at the very end. */
  note?: ReactNode
}

/** What a place says while it has nothing to show. */
export function Empty({ title, children, icon, color = 'acc', actions, note }: EmptyProps) {
  if (!icon) {
    return (
      <div className="nothing">
        <strong><Words>{title}</Words></strong>
        {children && <div><AnyWords>{children}</AnyWords></div>}
        {actions && <div className="empty-actions"><AnyWords inRow>{actions}</AnyWords></div>}
      </div>
    )
  }
  return (
    <div className="empty">
      <Icon name={icon} size={34} color={color} />
      <h2><Words>{title}</Words></h2>
      {children && <div className="empty-words"><AnyWords>{children}</AnyWords></div>}
      {actions && <div className="empty-actions"><AnyWords inRow>{actions}</AnyWords></div>}
      {note && <div className="empty-note"><AnyWords>{note}</AnyWords></div>}
    </div>
  )
}
