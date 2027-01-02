import { StatusMark } from '../../icons/marks.tsx'
import { useRef, useState, type ReactNode } from 'react'
import type { SendWith } from '../../keys.ts'
import { Button } from '../../parts/button.tsx'
import type { DraftState } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { NonLink } from '../../wire/NonLink.ts'
import { About } from '../said/about.tsx'
import { foldedIn } from '../settings/table.ts'
import { More, Section, Setting } from '../settings/section.tsx'
import { PreferencesColumn, PreferencesHead, type Saving } from './head.tsx'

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
  /** The link couldn't be checked. */
  isNonUnchecked?: boolean
  wordCount?: ReactNode
  off?: string | undefined
}

/** Settings, General. */
export function Preferences({
  saving, name, nameRefused = null, isNameSaving = false, atLogin, onAtLogin, quick, sendWith = 'usual', onSendWith, wordCount, setup, practice, non, nonFailure, isNonUnchecked = false, onLinkNon, isLinking, off,
}: PreferencesProps) {
  const command = useRef<HTMLDivElement>(null)
  const trouble = typeof non === 'string' ? undefined : non.problem ?? nonFailure
  const isWrong = typeof non === 'string' ? isNonUnchecked : !non.linked || trouble !== undefined
  // Once it was in sight it stays there, or it would go from under whoever just linked it.
  const [wasWrong, setWrong] = useState(isWrong)
  if (isWrong && !wasWrong) setWrong(true)
  const refused = name.isWritten && nameRefused?.name.trim() === name.value.trim() ? nameRefused.why : null
  const tool = (
    <Setting
      id="the-command-non"
      name="Terminal tool (non)"
      about={<About what="What the terminal tool is">Agents use this command to connect to Nonlinear.</About>}
      wide
    >
      <div className="prefs-non" ref={command} tabIndex={-1} role="group" aria-label="Terminal tool (non)">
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
  )
  return (
    <div className="prefs">
      <PreferencesHead
        on="general"
        saving={saving}
        written={name.isWritten && !isNameSaving ? { what: 'Your name', wasRefused: refused !== null } : undefined}
      />
      <PreferencesColumn label="Settings, General" place="preferences-general">
        <Section label="You">
          <Setting id="your-name" name="Your name" hint="How your agents address you.">
            <Name name={name} refused={refused} off={off} />
          </Setting>
        </Section>
        <Section name="When Nonlinear opens">
          <Setting id="start-by-itself" name="Open at login" hint="Your agents can use Nonlinear as soon as you log in.">
            <Switch
              label="Open at login"
              isSelected={atLogin ?? false}
              onChange={onAtLogin}
              off={off ?? (atLogin === null ? 'Waiting for your Mac to confirm this setting' : undefined)}
            >{' '}</Switch>
          </Setting>
        </Section>
        <Section name="Keyboard">
          {quick}
          <Setting id="send-with" name="Send with" hint="New issues and inline edits always use ⌘Enter.">
            <Picker
              label="Send with"
              look="plain"
              caret
              none="Choose"
              width={320}
              value={sendWith}
              onChange={(to) => { onSendWith?.(to) }}
              choices={[
                { id: 'usual', name: '⌘Enter in comments, Enter in chats' },
                { id: 'command', name: '⌘Enter everywhere' },
                { id: 'enter', name: 'Enter everywhere' },
              ]}
              off={off}
            />
          </Setting>
        </Section>
        {wordCount && <Section name="Writing">{wordCount}</Section>}
        <Section name="Setup">
          {setup}
          {practice}
          {wasWrong ? tool : <More about="Terminal tool (non)" holds={foldedIn('general', 'Setup')}>{tool}</More>}
        </Section>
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
