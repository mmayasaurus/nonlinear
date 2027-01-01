import { StatusMark } from '../../icons/marks.tsx'
import { useRef, useState, type ReactNode } from 'react'
import type { SendWith } from '../../keys.ts'
import { Button } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import type { DraftState } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { NonLink } from '../../wire/NonLink.ts'
import { About } from '../said/about.tsx'
import { PreferencesColumn, PreferencesHead, Setting, type Saving } from './head.tsx'
import { tellings, type Telling } from './telling.ts'

/** What the Mac says about notices of Nonlinear. `unasked`: it hasn't asked the owner yet. */
export type MacNotices = 'allowed' | 'unasked' | 'off'

/** A field of something that is there, as `useField` of the store gives it: hand that on as it
    is. What is written is a draft until the server has it, and the store keeps the draft. So
    it is still there after a no, after the page was left, and while Nonlinear doesn't answer. */
export interface Writing {
  /** What the field shows: what somebody is writing, or else what is there. */
  value: string
  /** Each letter. */
  onChange: (text: string) => void
  /** For a field that is left: sends what was typed in this window. */
  saveTyped: () => void
  /** For Enter: sends what the field shows, whenever it was written. */
  saveShown: () => void
  /** Throws away what was written, and shows what is there: for Esc. */
  reset: () => void
  /** Somebody has written something here that the server doesn't have as the field's value. */
  isWritten: boolean
  /** Whether the server has what is being written, as a draft. */
  state?: DraftState | undefined
}

export interface PreferencesProps {
  /** Whether the switches of this page have arrived. The name says for itself whether it has.
      Nothing if something else in the window waits: then nobody may say that all is saved. */
  saving: Saving | undefined
  /** What the agents call the owner: `useField` of the store for it. An empty name is never
      sent from here. */
  name: Writing
  /** The name that the server didn't take, and why, in its words. It is said only as long as
      that name stands in the field, with or without spaces at its ends. */
  nameRefused?: { name: string; why: string } | null
  /** The name is on its way. Then the head says that, and not that it isn't saved. */
  isNameSaving?: boolean
  /** `null`: the Mac hasn't said yet. */
  atLogin: boolean | null
  onAtLogin: (on: boolean) => void
  /** The keys that open the small window: a `QuickShortcut`. */
  quick?: ReactNode
  /** Which key sends comments, replies, answers and messages. */
  sendWith?: SendWith
  onSendWith?: (to: SendWith) => void
  setup?: ReactNode
  practice?: ReactNode
  /** The fixed place for the link, or why it can't be checked. */
  non: NonLink | string
  nonFailure?: string | undefined
  onLinkNon?: () => void
  isLinking?: boolean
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
  saving, name, nameRefused = null, isNameSaving = false, atLogin, onAtLogin, quick, sendWith = 'usual', onSendWith, setup, practice, non, nonFailure, onLinkNon, isLinking, tells, onTell, mac, onMac, off,
}: PreferencesProps) {
  const command = useRef<HTMLDivElement>(null)
  const trouble = typeof non === 'string' ? undefined : non.problem ?? nonFailure
  const switches = useRef<HTMLDivElement>(null)
  const [allNotices, setAllNotices] = useState(false)
  // Keep every switch that's on or has changed from its default in sight.
  const first = tellings.filter(({ usual, id }) => usual || tells.includes(id))
  const others = tellings.filter(({ usual, id }) => !usual && !tells.includes(id))
  const shown = Math.max(9, first.length)
  const more = tellings.length - shown
  const notices = [...first, ...others].slice(0, allNotices ? undefined : shown)
  const refused = name.isWritten && nameRefused?.name.trim() === name.value.trim() ? nameRefused.why : null
  return (
    <div className="prefs">
      <PreferencesHead
        on="general"
        saving={saving}
        written={name.isWritten && !isNameSaving ? { what: 'Your name', wasRefused: refused !== null } : undefined}
      />
      <PreferencesColumn label="Preferences, General" place="preferences-general">
        <Setting name="Your name" hint="This is how your agents address you.">
          <Name name={name} refused={refused} off={off} />
        </Setting>
        <Setting name="Open at login" hint="Your agents can use Nonlinear as soon as you log in.">
          <div className="prefs-switches">
            <Switch
              label="When you log in to this Mac"
              isSelected={atLogin ?? false}
              onChange={onAtLogin}
              off={off ?? (atLogin === null ? 'Waiting for your Mac to confirm this setting' : undefined)}
            />
          </div>
        </Setting>
        {quick}
        <Setting name="Send with" hint="Always use ⌘Enter for new issues and inline edits.">
          <Choices
            label="Send with"
            hideLabel
            look="lines"
            value={sendWith}
            onChange={(to) => {
              onSendWith?.(to)
            }}
            choices={[
              { id: 'usual', name: '⌘Enter in comments, Enter in chats' },
              { id: 'command', name: '⌘Enter everywhere' },
              { id: 'enter', name: 'Enter everywhere' },
            ]}
            off={off}
          />
        </Setting>
        <Setting
          name="The non command"
          about={<About what="What the command non is">Agents use this command to connect to Nonlinear.</About>}
        >
          <div className="prefs-non" data-setting="the-command-non" ref={command} tabIndex={-1} role="group" aria-label="The non command">
            {typeof non !== 'string' && <code>{non.path}</code>}
            <span role="status" className={typeof non === 'string' || non.linked ? 'prefs-works' : 'prefs-works prefs-works-not'}>
              {typeof non === 'string' ? non : (
                <>
                  <StatusMark kind={non.linked ? 'done' : trouble ? 'stuck' : 'todo'} size={16} silent />
                  {trouble ?? (non.linked ? 'Linked to this app' : 'Not linked yet')}
                </>
              )}
            </span>
            {typeof non !== 'string' && !non.linked && !non.problem && onLinkNon && (
              <LinkButton onPress={onLinkNon} pending={isLinking ?? false} off={off} returnTo={() => command.current} />
            )}
          </div>
        </Setting>
        <Setting name="Mac notifications" hint="You’ll still see everything in Inbox and Waiting on you.">
          {mac !== 'allowed' && (
            <MacShowsNone mac={mac} onMac={onMac} returnTo={() => switches.current} off={off} />
          )}
          {/* It can have the focus, for the moment after the box above it went. */}
          <div className="prefs-switches prefs-switches-two" ref={switches} tabIndex={-1} role="group" aria-label="Mac notifications">
            {notices.map(({ id, name: what, about }) => (
              <div key={id} className="prefs-notice">
                <Switch
                  label={what}
                  isSelected={tells.includes(id)}
                  onChange={(on) => {
                    onTell(id, on)
                  }}
                  off={off}
                />
                <About what={`About ${what}`}>{about}</About>
              </div>
            ))}
          </div>
          {more > 0 && <Button size="small" again onPress={() => { setAllNotices(!allNotices) }}>
            {allNotices ? 'Show fewer' : `Show ${String(more)} more`}
          </Button>}
        </Setting>
        {setup}
        {practice}
      </PreferencesColumn>
    </div>
  )
}

function LinkButton({ onPress, pending, off, returnTo }: {
  onPress: () => void; pending: boolean; off: string | undefined; returnTo: ReturnTo
}) {
  const button = useGoesAway<HTMLButtonElement>(returnTo)
  return <Button ref={button} isPending={pending} onPress={onPress} off={off}>Link non</Button>
}

/** Key handling for "Your name": plain Enter saves a non-empty name, Esc resets when something
    was written, and every other key (including ⌘[ and Esc when nothing was written) passes on. */
export function onNameKeyDown(
  event: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; continuePropagation: () => void },
  name: Pick<Writing, 'value' | 'isWritten' | 'saveShown' | 'reset'>,
) {
  if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey && !event.altKey && name.value.trim() !== '') {
    name.saveShown()
  } else if (event.key === 'Escape' && name.isWritten) {
    name.reset()
  } else {
    event.continuePropagation()
  }
}

function Name({ name, refused, off }: { name: Writing; refused: string | null; off: string | undefined }) {
  // The draft is the store's, so nothing of it is kept here.
  const isEmpty = name.value.trim() === ''
  return (
    <Field
      label="Your name"
      hideLabel
      look="medium"
      width={300}
      value={name.value}
      onChange={name.onChange}
      onBlur={() => {
        if (!isEmpty) name.saveTyped()
      }}
      // A key that an input method takes never gets here.
      onKeyDown={(event) => {
        // While nothing can be saved, what is written stays, whatever is pressed. While Nonlinear is
        // away the field takes letters all the same, and they are only in this window.
        if (off !== undefined || (event.target as HTMLInputElement).readOnly) event.continuePropagation()
        else onNameKeyDown(event, name)
      }}
      error={
        isEmpty && name.isWritten ? (
          'Enter a name for your agents to use.'
        ) : refused !== null ? (
          <>
            It wasn’t saved. <Words>{refused}</Words>
          </>
        ) : undefined
      }
      off={off}
    />
  )
}

const macSays = {
  off: {
    mark: 'stuck',
    said: 'Notifications are off.',
    more: 'Notifications from Nonlinear are turned off in its settings.',
    go: 'Open System Settings',
  },
  unasked: {
    mark: 'todo',
    said: 'Notifications aren’t enabled yet.',
    more: 'Your Mac hasn’t asked for permission.',
    go: 'Request permission…',
  },
} as const

interface MacShowsNoneProps {
  mac: 'unasked' | 'off'
  onMac: () => void
  returnTo: ReturnTo
  off: string | undefined
}

/** That the Mac shows none of it, and the way to change that. Once the Mac allows notices this
    goes, maybe with the focus on its button: the switches below have it then. */
function MacShowsNone({ mac, onMac, returnTo, off }: MacShowsNoneProps) {
  const { mark, said, more, go } = macSays[mac]
  const box = useGoesAway<HTMLDivElement>(returnTo)
  return (
    <div className="prefs-mac" role="status" ref={box}>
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
