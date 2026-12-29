import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { PageHead, type PageTab } from '../../parts/page-head.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import './preferences.css'

export type PreferencesPage = 'general' | 'look' | 'backups'
/** Where each page of Preferences is, such as `/preferences/look`. One that isn't built yet has
    no address, and no tab. */
export type PreferencesPages = Partial<Record<PreferencesPage, string>>

const names: Record<PreferencesPage, string> = { general: 'General', look: 'Appearance', backups: 'Backups' }

/** Whether what was changed here has arrived. */
export type Saving = 'saved' | 'saving' | 'failed'

/** Something that is written and that the server doesn't have, by its name: "Your name". */
export interface Written {
  what: string
  wasRefused: boolean
}

interface PreferencesHeadProps {
  on: PreferencesPage
  pages: PreferencesPages
  saving?: Saving | undefined
  /** What is written on any page of Preferences. "Everything is saved" isn't true beside it. */
  written?: Written | undefined
}

/** The head of Preferences, with its three pages. */
export function PreferencesHead({ on, pages, saving, written }: PreferencesHeadProps) {
  const tabs: PageTab<PreferencesPage>[] = (Object.keys(names) as PreferencesPage[]).flatMap((id) => {
    const href = pages[id]
    return href === undefined ? [] : [{ id, name: names[id], href }]
  })
  const failed = (words: string) => (
    <strong>
      <StatusMark kind="stuck" size={15} silent />
      {words}
    </strong>
  )
  return (
    <PageHead title="Preferences" tabs={tabs} page={on}>
      {(saving ?? written) && (
        <span className="prefs-saved" role="status">
          {/* A change that failed goes first: nothing else says so, and a field shows by itself
              what is written in it. */}
          {saving === 'failed' ? (
            failed('The last change wasn’t saved')
          ) : written ? (
            written.wasRefused ? failed(`${written.what} wasn’t saved`) : `${written.what} isn’t saved yet`
          ) : (
            <>
              {saving === 'saved' && (
                <>
                  <Icon name="check" size={15} />
                  Everything is saved
                </>
              )}
              {saving === 'saving' && 'Saving…'}
            </>
          )}
        </span>
      )}
    </PageHead>
  )
}

/** One narrow column, which scrolls. */
export function PreferencesColumn({ label, place, children }: { label: string; place: string; children: ReactNode }) {
  return (
    <Scroller label={label} className="prefs-scroll" place={place}>
      <div className="prefs-column">{children}</div>
    </Scroller>
  )
}

interface SettingProps {
  name: string
  children: ReactNode
  /** What to know about it, below. */
  hint?: string
  /** What a word of it means: an `About`. It stands behind the name. */
  about?: ReactNode
}

/** One line: what it is at the left, what it is set to at the right. */
export function Setting({ name, children, hint, about }: SettingProps) {
  return (
    <section className="prefs-line" aria-label={name}>
      <h2>
        {name}
        {about}
      </h2>
      <div className="prefs-value">
        {children}
        {hint && <p className="prefs-hint">{hint}</p>}
      </div>
    </section>
  )
}
