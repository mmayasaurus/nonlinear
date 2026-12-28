import type { ReactNode } from 'react'
import { Words } from '../../parts/long-words.tsx'
import './settings.css'

interface SettingsProps {
  /** What this page is for, in a sentence or two. */
  intro: string
  /** What the list has in it, for VoiceOver. */
  label: string
  /** `SettingsLine`s. */
  children: ReactNode
  /** Smaller, below the list. */
  foot?: ReactNode
}

/** A page of settings: one narrow column, one line for each thing. */
export function Settings({ intro, label, children, foot }: SettingsProps) {
  return (
    <div className="settings">
      <div>
        <p className="settings-intro">{intro}</p>
        <ul className="settings-list" aria-label={label}>{children}</ul>
        {foot && <div className="settings-foot">{foot}</div>}
      </div>
    </div>
  )
}

interface SettingsLineProps {
  /** How it is, as a mark. The words beside it say it too. */
  mark: ReactNode
  name: string
  /** How it is, in a few words. */
  state: ReactNode
  /** Loud only if something has to be done. */
  tone?: 'mut' | 'prog' | 'stuck' | 'ink'
  /** Why, and what comes next. */
  children?: ReactNode
  /** Who has to do with it. */
  faces?: ReactNode
  /** The one thing to do about it. */
  action?: ReactNode
  /** Something is going on here right now. */
  isNow?: boolean
}

export function SettingsLine({ mark, name, state, tone = 'mut', children, faces, action, isNow = false }: SettingsLineProps) {
  return (
    <li className="settings-line" data-now={isNow || undefined}>
      <span className="settings-mark">{mark}</span>
      <div className="settings-words">
        <h2><Words>{name}</Words></h2>
        <p className="settings-state" data-tone={tone}>{state}</p>
        {children}
      </div>
      {faces && <div className="settings-faces">{faces}</div>}
      <div className="settings-action">{action}</div>
    </li>
  )
}
