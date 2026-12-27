import type { ReactNode } from 'react'
import { Link } from 'react-aria-components/Link'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import './preferences.css'

export type PreferencesPage = 'general' | 'look' | 'backups'
/** Where each page of Preferences is, such as `/preferences/backups`. */
export type PreferencesPages = Record<PreferencesPage, string>

const names: Record<PreferencesPage, string> = { general: 'General', look: 'Appearance', backups: 'Backups' }

/** Whether what was changed here has arrived. */
export type Saving = 'saved' | 'saving' | 'failed'

interface PreferencesHeadProps {
  on: PreferencesPage
  pages: PreferencesPages
  saving?: Saving | undefined
}

/** The head of Preferences, with its three pages. */
export function PreferencesHead({ on, pages, saving }: PreferencesHeadProps) {
  return (
    <header className="prefs-head">
      <h1>Preferences</h1>
      <nav aria-label="Pages of Preferences">
        {(Object.keys(names) as PreferencesPage[]).map((page) => (
          <Link
            key={page}
            className="prefs-page"
            href={pages[page]}
            aria-current={page === on ? 'page' : undefined}
          >
            {names[page]}
          </Link>
        ))}
      </nav>
      {saving && (
        <span className="prefs-saved" role="status">
          {saving === 'saved' && (
            <>
              <Icon name="check" size={15} />
              Everything is saved
            </>
          )}
          {saving === 'saving' && 'Saving…'}
          {saving === 'failed' && (
            <strong>
              <StatusMark kind="stuck" size={15} silent />
              The last change wasn’t saved
            </strong>
          )}
        </span>
      )}
    </header>
  )
}

/** One narrow column, which scrolls. */
export function PreferencesColumn({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Scroller label={label} className="prefs-scroll">
      <div className="prefs-column">{children}</div>
    </Scroller>
  )
}

interface SettingProps {
  name: string
  children: ReactNode
  /** What to know about it, below. */
  hint?: string
}

/** One line: what it is at the left, what it is set to at the right. */
export function Setting({ name, children, hint }: SettingProps) {
  return (
    <section className="prefs-line" aria-label={name}>
      <h2>{name}</h2>
      <div className="prefs-value">
        {children}
        {hint && <p className="prefs-hint">{hint}</p>}
      </div>
    </section>
  )
}
