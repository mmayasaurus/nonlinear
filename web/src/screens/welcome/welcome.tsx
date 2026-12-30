import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { CheckboxButton, CheckboxField } from 'react-aria-components/Checkbox'
import { faceName, Portrait, type FaceName } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import { Choices, Swatches } from '../../parts/choices.tsx'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { useOff } from '../../parts/off.tsx'
import { Picker } from '../../parts/picker.tsx'
import { TickBox } from '../../parts/tick.tsx'
import type { AiProgram } from '../../wire/AiProgram.ts'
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
      text="It keeps track of what you and your agents are working on, so that no two of them do the same work. It costs nothing, and everything stays on this Mac unless you say otherwise."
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
  const rule = 'It takes 1 to 7 letters or digits, and starts with a letter.'
  return (
    <Step
      {...rest}
      at={1}
      title="Your first team"
      text="One is enough to start with."
      about={<About what="What a team is">A team holds projects and issues that belong together.</About>}
      go="Continue"
      isWaiting={name.trim() === '' || !isPrefix(prefix)}
      onGo={() => {
        onGo({ name: name.trim(), prefix: prefix.toUpperCase() })
      }}
    >
      <div className="start-fields">
        <Field label="What is it called?" width={300} value={name} onChange={onName} off={saving} />
        <Field
          label="What do its issues begin with?"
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
          hint={isPrefix(prefix) ? `The first one will be called ${prefix}-1. ${rule}` : rule}
          error={isOdd ? `That can’t be used. ${rule}` : isMissing ? `Write what its issues begin with. ${rule}` : undefined}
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
      title="A second backup folder"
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
        label="A second backup folder"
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
                  note: cloud === 'off' ? 'It is turned off on this Mac' : 'Copied to the internet by itself',
                  icon: 'cloud' as const,
                  isDisabled: cloud === 'off',
                },
              ]),
          {
            id: 'folder',
            name: 'Another folder',
            note: folder ? <Words>{folder.path}</Words> : 'Best on another disk. You choose it.',
            icon: 'folder',
          },
        ]}
      />
      {!isCloud && folder?.isSameDisk && (
        <p className="start-note start-note-soon" role="status">
          This folder is on the same disk as the first one. If that disk breaks, both are gone.
        </p>
      )}
      <p className="start-note">
        Nonlinear makes a folder of its own there and touches nothing else. The copies aren’t locked: whoever can open
        that folder can read them.
      </p>
      {!isCloud && folder && (
        <Button look="text" onPress={onChooseFolder} off={rest.isGoing ? SAVING : rest.off}>
          Choose another folder…
        </Button>
      )}
    </Step>
  )
}

/** An AI program, as it was found on this Mac. */
export interface FoundProgram {
  id: AiProgram
  name: string
  state: 'plan' | 'signed_out' | 'paid_key' | 'missing' | 'unknown'
  /** For `unknown`: why nobody can tell how it is signed in, in the server's words. */
  why?: string
}

const states: Record<Exclude<FoundProgram['state'], 'unknown'>, string> = {
  plan: 'Found on this Mac, signed in with a plan.',
  signed_out: 'Found on this Mac, but not signed in. You can do that later, under Crew and accounts.',
  paid_key: 'Found on this Mac, on a paid key. Each request costs money. You can change that under Crew and accounts.',
  missing: 'Not found on this Mac. You can add the agent now, and put the program on later.',
}

export interface NewAgent {
  name: string
  face: FaceName
  program: AiProgram
  /** Puts the link to the command `non` where agents find it. */
  linkNon: boolean
}

/** What stands below the picked program. */
const saysOf = ({ state, why }: FoundProgram) => (state === 'unknown' ? <Words>{why ?? 'Nobody can tell yet how it is signed in.'}</Words> : states[state])

export interface StartAgentProps extends StepProps {
  name: string
  onName: (text: string) => void
  /** The best first: found, and signed in with a plan. */
  programs: readonly FoundProgram[]
  /** What stands there while there are none: that they are looked for, or why they can't be. */
  whyNone?: string
  /** Where the link would go. Only offered when the Mac can make it. */
  nonAt: string | null
  nonProblem?: string | null
  onGo: (agent: NewAgent) => void
  onLater: () => void
}

/** Some of each kind. All of them are where an agent is added later. */
const offered: readonly FaceName[] = [
  'sheep-white', 'sheep-brown', 'sheep-tan-face', 'sheep-four-horns', 'skein-red', 'skein-yellow', 'spindle-blue', 'spool-green',
]

/** The last step. With `nonAt` it is `StartNon`: it offers the link for the command too. */
export function StartAgent({ name, onName, programs, whyNone, nonAt, nonProblem, onGo, ...rest }: StartAgentProps) {
  const [face, setFace] = useState<FaceName>('sheep-white')
  // A program can leave the list while this step is open.
  const [picked, setPicked] = useState<AiProgram | null>(null)
  const found = programs.find(({ id }) => id === picked) ?? programs[0]
  const program = found?.id ?? null
  const saving = rest.isGoing ? SAVING : undefined
  const [linksNon, setLinksNon] = useState(true)
  const called = name.trim()
  return (
    <Step
      {...rest}
      at={3}
      title="Your first agent"
      text="Give it a name, and you always see who did what."
      about={<About what="What an agent is">An agent is an AI that works for you, such as Claude or Codex.</About>}
      go={called === '' || called.length > 24 ? 'Add this agent' : `Add ${called}`}
      isWaiting={called === '' || program === null}
      onGo={() => {
        if (program !== null) onGo({ name: called, face, program, linkNon: nonAt !== null && linksNon })
      }}
    >
      <div className="start-fields">
        <Swatches
          label="Pick a face"
          value={face}
          onChange={setFace}
          off={saving}
          choices={offered.map((id) => ({
            id,
            name: faceName(id),
            show: <Portrait name={faceName(id)} face={id} size={44} silent />,
          }))}
        />
        <Field
          label="And a name"
          width={300}
          value={name}
          onChange={onName}
          autoComplete="off"
          spellCheck="false"
          off={saving}
        />
        <div className="start-program">
          <Picker
            label="Which AI is it?"
            showLabel
            look="field"
            none="Choose one"
            value={program}
            onChange={setPicked}
            off={saving}
            choices={programs.map(({ id, name: its }) => ({ id, name: its }))}
            hint={found ? saysOf(found) : whyNone && <Words>{whyNone}</Words>}
          />
        </div>
      </div>
      {/* It is there before its words are, or VoiceOver may not read them. */}
      <div role="status">{nonProblem && <p className="start-note"><Words>{nonProblem}</Words></p>}</div>
      {nonAt !== null && <LinkNon at={nonAt} isOn={linksNon} onChange={setLinksNon} off={saving} />}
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
              <strong>Let your agents find Nonlinear</strong>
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
