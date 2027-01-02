import type { ReactElement, ReactNode, Ref } from 'react'
import { AnyWords } from './any-words.tsx'
import { Words } from './long-words.tsx'
import './settings.css'

interface SettingsProps {
  /** What this page is for, in a sentence or two. */
  intro?: ReactNode
  /** What the list has in it, for VoiceOver. */
  label: string
  /** `SettingsLine`s. */
  children: ReactNode
  /** Smaller, below the list. */
  foot?: ReactNode
  /** The name by which the window keeps how far it was scrolled, for whoever comes back. */
  place?: string | undefined
  /** `useNextLine()`, if its lines can go away. Each of them has an `id` then. */
  lines?: Ref<HTMLUListElement>
}

/** A page of settings: one narrow column, one line for each thing. It scrolls by itself. */
export function Settings({ intro, label, children, foot, place, lines }: SettingsProps) {
  return (
    <div className="settings" data-place={place}>
      <div>
        {intro && (
          <p className="settings-intro">
            <AnyWords>{intro}</AnyWords>
          </p>
        )}
        <ul className="settings-list" aria-label={label} ref={lines}>
          {children}
        </ul>
        {foot && (
          <div className="settings-foot">
            <AnyWords>{foot}</AnyWords>
          </div>
        )}
      </div>
    </div>
  )
}

interface SettingsLineProps {
  /** How it is, as a mark. The words beside it say it too. */
  mark?: ReactNode
  name: string | ReactElement
  /** For a line that can go away: `useNextLine` around the list gives the focus to the next one by
      this. */
  id?: string
  /** Its name for the window, if Settings lists it: see ../screens/settings/table.ts. */
  setting?: string
  /** Right behind the name: what the word means, behind a little "i". */
  beside?: ReactNode
  /** How it is, in a few words. */
  state?: ReactNode
  /** Loud only if something has to be done. */
  tone?: 'mut' | 'prog' | 'stuck' | 'ink'
  /** Why, and what comes next. */
  children?: ReactNode
  /** Who has to do with it: `Portrait`s. */
  faces?: ReactNode
  /** The one thing to do about it, or what it is set to. */
  action?: ReactNode
  /** Something is going on here right now. */
  isNow?: boolean
}

/** One line of `Settings`: what it is, how it is, and the one thing to do about it. */
export function SettingsLine({ mark, name, id, setting, beside, state, tone = 'mut', children, faces, action, isNow = false }: SettingsLineProps) {
  return (
    <li className="settings-line" data-key={id} data-setting={setting} data-now={isNow || undefined}>
      {mark !== undefined && <span className="settings-mark">{mark}</span>}
      <div className="settings-words">
        <h2>
          {typeof name === 'string' ? <Words>{name}</Words> : name}
          {beside !== undefined && <> <AnyWords inRow>{beside}</AnyWords></>}
        </h2>
        {state !== undefined && (
          <p className="settings-state" data-tone={tone}>
            <AnyWords>{state}</AnyWords>
          </p>
        )}
        <AnyWords>{children}</AnyWords>
      </div>
      {faces !== undefined && <div className="settings-faces">{faces}</div>}
      {action !== undefined && (
        <div className="settings-action">
          <AnyWords inRow>{action}</AnyWords>
        </div>
      )}
    </li>
  )
}
