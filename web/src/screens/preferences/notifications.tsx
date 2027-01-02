import { Button } from '../../parts/button.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { MacShows } from '../../wire/MacShows.ts'
import { About } from '../said/about.tsx'
import { More, Section, Setting } from '../settings/section.tsx'
import { PreferencesColumn, PreferencesHead, type Saving, type Written } from './head.tsx'
import { groupsOfTellings, tellings, type Telling } from './telling.ts'

export interface NotificationsProps {
  saving: Saving | undefined
  written?: Written | undefined
  /** What the Mac says about them. Nothing until it has said it. */
  mac: MacShows | undefined
  /** With `unasked` it opens `TellMe`, else the Mac's settings. */
  onMac: () => void
  /** What the Mac tells the owner. */
  tells: readonly Telling[]
  onTell: (what: Telling, on: boolean) => void
  off?: string | undefined
}

const macSays: Readonly<Record<MacShows, { name: string; hint: string; go?: string }>> = {
  allowed: { name: 'Allowed on this Mac', hint: 'Your Mac shows these when Nonlinear is in the background.', go: 'Open System Settings…' },
  off: { name: 'Notifications are off', hint: 'Notifications for Nonlinear are off in macOS System Settings.', go: 'Open System Settings…' },
  unasked: { name: 'Notifications aren’t enabled yet', hint: 'Your Mac hasn’t asked for permission.', go: 'Request permission…' },
  unable: { name: 'No notifications in this copy', hint: 'Your Mac only shows them from the Nonlinear you use every day.' },
}

/** Settings, Notifications: what the Mac says when nobody looks at the window. The Inbox and
    "Waiting on you" have everything all the same. */
export function Notifications({ saving, written, mac, onMac, tells, onTell, off }: NotificationsProps) {
  const now = mac && macSays[mac]
  const row = (id: Telling) => {
    const telling = tellings.find((one) => one.id === id)
    if (!telling) return null
    return (
      <Setting key={id} id={`tell-me.${id}`} name={telling.name} about={<About what={`About ${telling.name}`}>{telling.about}</About>}>
        <Switch label={telling.name} isSelected={tells.includes(id)} onChange={(on) => { onTell(id, on) }} off={off}>{' '}</Switch>
      </Setting>
    )
  }
  return (
    <div className="prefs">
      <PreferencesHead on="notifications" saving={saving} written={written} />
      <PreferencesColumn label="Settings, Notifications" place="preferences-notifications">
        <Section name="Mac notifications" setting="tell-me">
          <div role="status">
            <Setting name={now?.name ?? 'Checking your Mac…'} {...(now && { hint: now.hint })}>
              {now?.go !== undefined && <Button onPress={onMac} off={off}>{now.go}</Button>}
            </Setting>
          </div>
        </Section>
        {groupsOfTellings.map(({ name, about, first, more }) => {
          const isOff = ![...first, ...more].some((id) => tells.includes(id))
          return (
            <Section key={name} name={name} {...(isOff && { end: 'Off for this group' })}>
              {first.map(row)}
              <More count={more.length} about={about} holds={more.map((id) => `tell-me.${id}`)}>{more.map(row)}</More>
            </Section>
          )
        })}
      </PreferencesColumn>
    </div>
  )
}
