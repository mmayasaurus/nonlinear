import { useState } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { Switch } from '../../parts/tick.tsx'
import { About } from '../said/about.tsx'
import { PreferencesColumn, PreferencesHead, Setting, type PreferencesPages, type Saving } from './head.tsx'
import { tellings, type Telling } from './telling.ts'

/** What the Mac says about notices of Nonlinear. `unasked`: it hasn't asked the owner yet. */
export type MacNotices = 'allowed' | 'unasked' | 'off'

export interface PreferencesProps {
  pages: PreferencesPages
  saving: Saving
  /** What the agents call the owner. */
  name: string
  /** When the field is left, or Enter is pressed. Give the new name back at once. It is
      never empty, and never the one that is there. */
  onName: (name: string) => void
  /** `null`: the Mac hasn't said yet. */
  atLogin: boolean | null
  onAtLogin: (on: boolean) => void
  /** Where the command `non` is. `null`: nowhere yet that agents look. */
  non: { path: string; works: boolean } | null
  /** Opens the Mac's window to choose a folder. */
  onMoveNon: () => void
  /** What the Mac tells the owner. */
  tells: readonly Telling[]
  onTell: (what: Telling, on: boolean) => void
  mac: MacNotices
  /** With `unasked` it opens `TellMe`, and with `off` the Mac's settings. */
  onMac: () => void
  off?: string | undefined
}

/** Preferences, the first page. */
export function Preferences({
  pages, saving, name, onName, atLogin, onAtLogin, non, onMoveNon, tells, onTell, mac, onMac, off,
}: PreferencesProps) {
  return (
    <div className="prefs">
      <PreferencesHead on="general" pages={pages} saving={saving} />
      <PreferencesColumn label="Preferences, General">
        <Setting name="Your name" hint="Your agents call you this.">
          <Name name={name} onName={onName} off={off} />
        </Setting>
        <Setting name="Start by itself" hint="Then your agents can use it before you open it.">
          <div className="prefs-switches">
            <Switch
              label="When you log in to this Mac"
              isSelected={atLogin ?? false}
              onChange={onAtLogin}
              off={off ?? (atLogin === null ? 'Your Mac hasn’t said yet whether it does' : undefined)}
            />
          </div>
        </Setting>
        <Setting
          name="The command non"
          about={<About what="What the command non is">Your agents talk to Nonlinear with it.</About>}
        >
          <div className="prefs-non">
            {non && <code>{non.path}</code>}
            <span className={non?.works ? 'prefs-works' : 'prefs-works prefs-works-not'}>
              <StatusMark kind={non?.works ? 'done' : non ? 'stuck' : 'todo'} size={16} silent />
              {non === null
                ? 'It isn’t where your agents look for it yet'
                : non.works
                  ? 'It works'
                  : 'It isn’t there any more'}
            </span>
            <Button onPress={onMoveNon} off={off}>
              {non ? 'Put it somewhere else…' : 'Choose a place…'}
            </Button>
          </div>
        </Setting>
        <Setting name="Tell me on the Mac" hint="Inbox and Waiting on you show all of it in any case.">
          {mac !== 'allowed' && <MacShowsNone mac={mac} onMac={onMac} off={off} />}
          <div className="prefs-switches prefs-switches-two">
            {tellings.map(({ id, name: what }) => (
              <Switch
                key={id}
                label={what}
                isSelected={tells.includes(id)}
                onChange={(on) => {
                  onTell(id, on)
                }}
                off={off}
              />
            ))}
          </div>
        </Setting>
      </PreferencesColumn>
    </div>
  )
}

function Name({ name, onName, off }: { name: string; onName: (name: string) => void; off: string | undefined }) {
  // Nothing while nobody writes: then it is the name that is saved.
  const [draft, setDraft] = useState<string | null>(null)
  const written = draft?.trim()
  const save = () => {
    if (written === '') return
    if (written !== undefined && written !== name) onName(written)
    setDraft(null)
  }
  return (
    <Field
      label="Your name"
      hideLabel
      look="medium"
      width={300}
      value={draft ?? name}
      onChange={setDraft}
      onBlur={save}
      onKeyDown={({ key }) => {
        if (key === 'Enter') save()
        if (key === 'Escape') setDraft(null)
      }}
      error={written === '' ? 'Your agents have to call you something. Write a name.' : undefined}
      off={off}
    />
  )
}

const macSays = {
  off: {
    mark: 'stuck',
    said: 'Your Mac shows none of these.',
    more: 'Notifications from Nonlinear are turned off in its settings.',
    go: 'Open the Mac’s settings',
  },
  unasked: {
    mark: 'todo',
    said: 'Your Mac doesn’t show these yet.',
    more: 'It hasn’t asked you yet.',
    go: 'Let my Mac ask…',
  },
} as const

function MacShowsNone({ mac, onMac, off }: { mac: 'unasked' | 'off'; onMac: () => void; off: string | undefined }) {
  const { mark, said, more, go } = macSays[mac]
  return (
    <div className="prefs-mac" role="status">
      <StatusMark kind={mark} silent />
      <p>
        <strong>{said}</strong> {more}
      </p>
      <Button onPress={onMac} off={off}>
        {go}
      </Button>
    </div>
  )
}
