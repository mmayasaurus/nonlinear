import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { CheckboxButton, CheckboxField } from 'react-aria-components/Checkbox'
import { faceName, Portrait, type FaceName } from '../../icons/portraits.tsx'
import { offToWrite } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { Choices, Swatches } from '../../parts/choices.tsx'
import { Field } from '../../parts/field.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { useOff } from '../../parts/off.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { TickBox } from '../../parts/tick.tsx'
import type { AccountView } from '../../wire/AccountView.ts'
import { AccountLines, type AccountsPageProps } from '../crew/accounts-page.tsx'
import { programIds, programs } from '../crew/words.ts'
import type { AiProgram } from '../../wire/AiProgram.ts'
import { accountChoice, accountChoices, isListed, stateOf } from '../crew/account-state.tsx'
import { firstAccount } from '../crew/agent-draft.ts'
import { About } from '../said/about.tsx'
import { isPrefix, prefixFrom } from './prefix.ts'
import { SAVING, Step, type StepProps } from './step.tsx'

// The first start, one component for each step. What is written is given from outside, where it
// is kept as a draft: it is still there when somebody closes the window in the middle. Every
// step but the first can be left for later.

export interface StartYouProps extends StepProps {
  /** What stands in the field, and each letter. */
  name: string
  onName: (text: string) => void
  onGo: (name: string) => void
}

export function StartYou({ name, onName, onGo, ...rest }: StartYouProps) {
  return (
    <Step
      {...rest}
      at={0}
      title="Welcome to Nonlinear"
      text="Nonlinear tracks work so you and your agents can avoid doing the same task twice. It’s free. Everything stays on this Mac unless you choose otherwise."
      go="Continue"
      isWaiting={name.trim() === ''}
      onGo={() => {
        onGo(name.trim())
      }}
    >
      <Field
        label="What should your agents call you?"
        width={300}
        value={name}
        onChange={onName}
        off={rest.isGoing ? SAVING : undefined}
      />
    </Step>
  )
}

export interface StartTeamProps extends StepProps {
  name: string
  onName: (text: string) => void
  /** What its issues begin with. `null` until the owner writes that: then it goes by the name. */
  prefix: string | null
  onPrefix: (text: string) => void
  onGo: (team: { name: string; prefix: string }) => void
  onLater: () => void
}

export function StartTeam({ name, onName, prefix: own, onPrefix, onGo, ...rest }: StartTeamProps) {
  const begins = useRef<HTMLInputElement>(null)
  const prefix = own ?? prefixFrom(name)
  const isOdd = prefix !== '' && !isPrefix(prefix)
  // A name without Latin letters gives nothing to begin with, and "Continue" would be off
  // without a word about why.
  const isMissing = prefix === '' && name.trim() !== ''
  const saving = rest.isGoing ? SAVING : undefined
  const rule = 'Use 1 to 7 letters (A–Z) or digits (0–9), starting with a letter. You can’t change the prefix after creating the team.'
  return (
    <Step
      {...rest}
      at={1}
      title="Your first team"
      text="You only need one team to get started."
      about={<About what="What a team is">A team groups related projects and issues.</About>}
      go="Continue"
      isWaiting={name.trim() === '' || !isPrefix(prefix)}
      onGo={() => {
        onGo({ name: name.trim(), prefix: prefix.toUpperCase() })
      }}
    >
      <div className="start-fields">
        <Field label="Team name" width={300} value={name} onChange={onName} off={saving} />
        <Field
          label="Issue ID prefix"
          width={300}
          value={prefix}
          inputRef={begins}
          onChange={(typed) => {
            const large = (text: string) => text.trimStart().toUpperCase()
            const cursor = large(typed.slice(0, begins.current?.selectionStart ?? typed.length)).length
            const to = large(typed).trimEnd()
            flushSync(() => {
              onPrefix(to)
            })
            // Another text than the one that was typed puts the cursor at its end.
            if (to !== typed) begins.current?.setSelectionRange(cursor, cursor)
          }}
          autoComplete="off"
          spellCheck="false"
          hint={isPrefix(prefix) ? `Your first issue will be ${prefix}-1. ${rule}` : rule}
          error={isOdd ? `That can’t be used. ${rule}` : isMissing ? `Enter an issue ID prefix. ${rule}` : undefined}
          off={saving}
        />
      </div>
    </Step>
  )
}

/** A folder that the owner has chosen in the Mac's window. */
export interface ChosenFolder {
  path: string
  isChecking?: boolean
  problem?: string | undefined
  /** It is on the disk where Nonlinear's own backups are. */
  isSameDisk: boolean
}

export interface StartBackupProps extends StepProps {
  /** Whether iCloud Drive is on. If nobody can tell, "Another folder" is picked beforehand.
      `null`: Nonlinear doesn't know where it is, so it isn't offered by itself. The Mac's window
      for a folder has it. */
  cloud: 'on' | 'off' | 'unknown' | null
  folder: ChosenFolder | null
  onChange?: () => void
  /** Opens the Mac's window to choose a folder. It comes back as `folder`. */
  onChooseFolder: () => void
  onGo: (where: { cloud: true } | { folder: string }) => void
  onLater: () => void
}

export function StartBackup({ cloud, folder, onChange, onChooseFolder, onGo, ...rest }: StartBackupProps) {
  // The first answer can come after the step opens. A folder picked here or kept as a draft wins.
  const [place, setPlace] = useState<'cloud' | 'folder' | null>(null)
  // If iCloud Drive goes away, don't pick it again behind someone's back.
  if (place === 'cloud' && (cloud === 'off' || cloud === null)) setPlace('folder')
  const isCloud = place === null ? cloud === 'on' && folder === null : place === 'cloud' && cloud !== 'off' && cloud !== null
  const checking = !isCloud && folder?.isChecking === true
  const problem = isCloud ? undefined : folder?.problem
  return (
    <Step
      {...rest}
      at={2}
      title="Second backup folder"
      text="Nonlinear makes a backup on this Mac every hour. With a second folder somewhere else, your work is safe even if this Mac is lost."
      go={isCloud ? 'Use iCloud Drive' : checking ? 'Checking the folder…' : folder ? 'Use this folder' : 'Choose a folder…'}
      isChecking={checking}
      goOff={problem}
      error={problem ?? rest.error}
      onFocus={() => {
        // Once someone reaches the choices or buttons, a late answer mustn't turn Enter into
        // permission to put copies on the internet.
        if (place === null) setPlace(isCloud ? 'cloud' : 'folder')
      }}
      onGo={() => {
        if (isCloud) onGo({ cloud: true })
        else if (folder) onGo({ folder: folder.path })
        else {
          setPlace('folder')
          onChooseFolder()
        }
      }}
    >
      <Choices
        label="Second backup folder"
        hideLabel
        value={isCloud ? 'cloud' : 'folder'}
        onChange={(value) => {
          setPlace(value)
          onChange?.()
        }}
        off={rest.isGoing ? SAVING : undefined}
        choices={[
          ...(cloud === null
            ? []
            : [
                {
                  id: 'cloud' as const,
                  name: 'iCloud Drive',
                  note: cloud === 'off' ? 'It is turned off on this Mac' : 'Automatically uploads backups to iCloud over the internet',
                  icon: 'cloud' as const,
                  isDisabled: cloud === 'off',
                },
              ]),
          {
            id: 'folder',
            name: 'Another folder',
            note: folder ? <Words>{folder.path}</Words> : 'Choose a folder, preferably on another disk.',
            icon: 'folder',
          },
        ]}
      />
      {!isCloud && folder?.isSameDisk && (
        <p className="start-note start-note-soon" role="status">
          Both backup folders are on the same disk. If it fails, you’ll lose both copies.
        </p>
      )}
      <p className="start-note">
        Nonlinear creates its own folder here and leaves everything else alone. The copies are unlocked. Anyone who
        can open the folder can read them.
      </p>
      {!isCloud && folder && (
        <Button look="text" onPress={onChooseFolder} off={rest.isGoing ? SAVING : rest.off}>
          Choose another folder…
        </Button>
      )}
    </Step>
  )
}

interface StartAccountsProps extends StepProps, Pick<AccountsPageProps, 'signingIn' | 'onSignIn' | 'onNeverMind' | 'onAdd' | 'onAskAgain' | 'isAsking'> {
  accounts: readonly AccountView[] | undefined
  found?: readonly AiProgram[] | undefined
  onChoose?: (program: AiProgram) => void
  addOff?: string | undefined
  isWriting?: boolean
  hasKey?: boolean
  /** An API key was begun and never entered. */
  isKeyWaiting?: boolean
  onUseKey?: (() => void) | undefined
  onGo: () => void
  onLater: () => void
}

const looking = 'Looking for the programs…'

/** Some programs never confirm a plan. Try those only after a known plan. */
export function firstToTry(accounts: readonly AccountView[]) {
  return firstAccount(accounts) ?? accounts.find((one) => stateOf(one).is === 'unknown')
}

export function StartAccounts({ accounts, found = [], onChoose, signingIn = [], onSignIn, onNeverMind, onAskAgain, isAsking = false, onAdd, addOff, isWriting, hasKey = false, isKeyWaiting = false, onUseKey, ...rest }: StartAccountsProps) {
  const list = useNextLine()
  const installed = accounts?.filter(isListed)
  const more = found.filter((one) => !installed?.some((account) => account.program === one))
  const others = programIds.filter((one) => one !== 'other' && !found.includes(one) && !installed?.some((account) => account.program === one))
  const text = 'Choose a program for your agents or add an API key for chats. You can do both later.'
  return (
    <Step
      {...rest}
      at={3}
      title="Your AI accounts"
      text={text}
      go={(accounts && firstToTry(accounts)) || hasKey ? 'Continue' : undefined}
    >
      {accounts === undefined && !rest.error && <p role="status">{looking}</p>}
      {installed?.length === 0 && more.length === 0 && (
        <p role="status">Nonlinear couldn’t find an AI program on this Mac. Install one and choose “Check again”, or choose “Do this later”.</p>
      )}
      {installed && installed.length > 0 && (
        <Scroller className="start-accounts" label="AI accounts">
          <ul className="settings-list" aria-label="AI accounts" ref={list}>
            <AccountLines
              accounts={installed}
              signingIn={signingIn}
              onSignIn={onSignIn}
              onNeverMind={onNeverMind}
              isAsking={isAsking}
              onAskAgain={onAskAgain}
              off={rest.off}
            />
          </ul>
        </Scroller>
      )}
      {accounts && (
        <div className="start-note">
          {more.length > 0 && (
            <div className="start-found">Also on this Mac · {more.map((one) => onChoose && !isWriting
              ? <Button key={one} look="text" size="small" off={offToWrite(addOff)} onPress={() => { onChoose(one) }}>Add {programs[one].name}…</Button>
              : <span key={one}>{programs[one].name} </span>)}</div>
          )}
          <div>Other options · {[...others.map((one) => programs[one].family), 'GLM', 'OpenRouter', 'another program or service'].join(', ')}</div>
        </div>
      )}
      <div className="start-add">
        <Button look="quiet" onPress={onAdd} off={offToWrite(addOff)}>{isWriting ? 'Resume draft' : installed?.length === 0 ? 'Add an account…' : 'Add another account…'}</Button>
        {onUseKey && (
          <Button look="text" onPress={onUseKey} off={offToWrite(rest.off)}>{isKeyWaiting ? 'Finish adding your API key…' : 'Use an API key instead'}</Button>
        )}
        <Button look="text" onPress={onAskAgain} isPending={isAsking} off={rest.off}>Check again</Button>
      </div>
    </Step>
  )
}

export interface NewAgent {
  name: string
  face: FaceName
  account: string
  /** Puts the link to the command `non` where agents find it. */
  linkNon: boolean
}

export interface StartAgentProps extends StepProps {
  name: string
  onName: (text: string) => void
  /** What was picked. It is kept outside, so it is still there after a restart. */
  face: string
  onFace: (face: FaceName) => void
  /** `''`: nobody has picked one. */
  picked: string
  onPicked: (account: string) => void
  accounts: readonly AccountView[] | undefined
  /** There is an API key. Chats can use it, and agents can't. */
  hasKey?: boolean
  problem?: string | undefined
  /** Where the link would go. Only offered when the Mac can make it. */
  nonAt: string | null
  nonProblem?: string | null
  /** Whether the link is ticked. It is kept outside, so a no is still one after a restart. */
  linksNon?: boolean
  onLinksNon?: (isOn: boolean) => void
  onGo: (agent: NewAgent) => void
  onLater: () => void
}

/** Some of each kind. All of them are where an agent is added later. */
const offered: readonly FaceName[] = [
  'sheep-white', 'sheep-brown', 'sheep-tan-face', 'sheep-four-horns', 'skein-red', 'skein-yellow', 'spindle-blue', 'spool-green',
]

/** The last step. With `nonAt` it is `StartNon`: it offers the link for the command too. */
export function StartAgent({ name, onName, face: kept, onFace, picked, onPicked, accounts: known, hasKey = false, problem, nonAt, nonProblem, linksNon = true, onLinksNon, onGo, ...rest }: StartAgentProps) {
  const face = offered.find((one) => one === kept) ?? 'sheep-white'
  const accounts = (known ?? []).filter(isListed)
  const first = firstToTry(accounts)
  const works = first !== undefined || accounts.some((one) => stateOf(one).is === 'paid')
  // A choice can go away. Never pick a key that costs money on somebody's behalf.
  const found = accounts.find((one) => one.label === picked) ?? first
    ?? (works ? undefined : accounts.find((one) => stateOf(one).is !== 'missing'))
  const account = found?.label ?? null
  const hint = found && found.program !== 'other' && stateOf(found).is === 'unknown' && typeof found.signed_in === 'object'
    ? found.signed_in.unknown
    : found && (accountChoice(found).note ?? stateOf(found).words)
  const saving = rest.isGoing ? SAVING : undefined
  const called = name.trim()
  return (
    <Step
      {...rest}
      at={4}
      title="Your first agent"
      text="Name your agent so you can see who did what."
      about={<About what="What an agent is">An agent uses the account you choose to work on your issues.</About>}
      go={called === '' || called.length > 24 ? 'Add this agent' : `Add ${called}`}
      isWaiting={called === '' || account === null}
      onGo={() => {
        if (account !== null) onGo({ name: called, face, account, linkNon: nonAt !== null && linksNon })
      }}
    >
      <div className="start-fields">
        <Swatches
          label="Pick a face"
          value={face}
          onChange={onFace}
          off={saving}
          choices={offered.map((id) => ({
            id,
            name: faceName(id),
            show: <Portrait name={faceName(id)} face={id} size={44} silent />,
          }))}
        />
        <Field
          label="Agent name"
          width={300}
          value={name}
          onChange={onName}
          autoComplete="off"
          spellCheck="false"
          off={saving}
        />
        <div className="start-program">
          <Picker
            label="Account"
            showLabel
            look="field"
            none="Choose an account"
            value={account}
            onChange={onPicked}
            off={saving}
            choices={accountChoices(accounts)}
            hint={known === undefined ? (problem ? <Words>{problem}</Words> : looking)
              : !works && hasKey ? 'The API key you added is for chats. To start an agent, sign in to an AI program. You can also choose “Do this later”.'
              : !works ? 'None of your accounts can run an agent yet. You can do this later.'
              : !found ? 'None of your accounts is signed in with a plan. Choose one, or do this later.'
              : hint && <Words>{hint}</Words>}
          />
        </div>
      </div>
      {/* It is there before its words are, or VoiceOver may not read them. */}
      <div role="status">{nonProblem && <p className="start-note"><Words>{nonProblem}</Words></p>}</div>
      {nonAt !== null && <LinkNon at={nonAt} isOn={linksNon} onChange={(isOn) => { onLinksNon?.(isOn) }} off={saving} />}
    </Step>
  )
}

interface LinkNonProps {
  at: string
  isOn: boolean
  onChange: (isOn: boolean) => void
  off: string | undefined
}

/** The offer of the link for the command, as one large thing to tick. */
function LinkNon({ at, isOn, onChange, off }: LinkNonProps) {
  const { isOff, whileOff, describedBy, why } = useOff(off)
  return (
    <CheckboxField
      {...whileOff}
      {...(isOff && { isReadOnly: true, 'aria-describedby': describedBy })}
      isSelected={isOn}
      onChange={onChange}
      className="start-offer-field"
    >
      <CheckboxButton className="start-offer">
        {({ isSelected }) => (
          <>
            <TickBox on={isSelected} />
            <span>
              <strong>Link non</strong>
              <span>
                This puts a link to the command <b>non</b> at <code>{at}</code>, and changes nothing else.
              </span>
            </span>
          </>
        )}
      </CheckboxButton>
      {why}
    </CheckboxField>
  )
}
