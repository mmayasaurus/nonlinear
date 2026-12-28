import type { ReactNode } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Settings, SettingsLine } from '../../parts/settings.tsx'
import { CrewScreen } from './head.tsx'
import { HeardAt } from './heard.tsx'
import { useRestsWhenItChanges } from './rests.ts'
import type { HookPlace } from '../../wire/HookPlace.ts'
import type { CrewLinks } from './types.ts'
import { programs } from './words.ts'
import './settings.css'

export interface HooksPageProps {
  places: readonly HookPlace[]
  links: Pick<CrewLinks, 'crew' | 'accounts' | 'hooks'>
  /** Shows the lines first and asks: it opens `HooksChange`. */
  onAdd: (place: HookPlace) => void
  /** The same for taking them away. */
  onTakeAway: (place: HookPlace) => void
  /** Reads the file again that couldn't be read. */
  onLookAgain: (place: HookPlace) => void
  off?: string | undefined
}

/** Where hooks are, and whether signs of them arrive. */
export function HooksPage({ places, links, onAdd, onTakeAway, onLookAgain, off }: HooksPageProps) {
  return (
    <CrewScreen page="hooks" links={links}>
      <Settings
        label="Hooks"
        place="hooks"
        intro="With hooks, a program tells Nonlinear by itself that an agent is busy, so that nobody else is given its issue."
        foot="Antigravity has no hooks here. Nonlinear notices it by its commands and by the files it saves."
      >
        {places.length === 0 && (
          <li className="hooks-none">
            <Empty title="Neither Claude nor Codex was found">Once one of them is on this Mac, it stands here.</Empty>
          </li>
        )}
        {places.map((place) => {
          const button = (words: string, look: 'quiet' | 'secondary', onPress: (place: HookPlace) => void) => (
            <Button look={look} off={off} label={`${words} ${place.name}`} onPress={() => { onPress(place) }}>{words}</Button>
          )
          return (
            <Place key={place.id} place={place} isApart={places.some((one) => one.program === 'codex' && one.in !== place.in)} takeAway={button('Take away', 'quiet', onTakeAway)} add={button('Add hooks…', 'secondary', onAdd)} again={button('Look again', 'secondary', onLookAgain)} />
          )
        })}
      </Settings>
    </CrewScreen>
  )
}

const DAY = 24 * 3_600_000

interface PlaceProps {
  place: HookPlace
  /** The Codex app and Codex in Terminal each have settings of their own. */
  isApart: boolean
  takeAway: ReactNode
  add: ReactNode
  again: ReactNode
}

function Place({ place, isApart, takeAway, add, again }: PlaceProps) {
  const { id, name, program, added, outdated, last_sign, trouble, file } = place
  const by = programs[program].name
  useRestsWhenItChanges(`${String(trouble !== null)} ${String(outdated)} ${String(added)}`)
  // A sign from yesterday doesn't say that it works today.
  const isOld = useClock((now) => last_sign !== null && now - last_sign > DAY)
  if (trouble !== null) {
    return (
      <SettingsLine mark={<StatusMark kind="stuck" silent />} name={name} state="Its settings can’t be read" tone="stuck" action={again}>
        <p><Words>{trouble}</Words></p>
        <p>The file is <code><Words>{file}</Words></code>. Nonlinear has changed nothing in it.</p>
      </SettingsLine>
    )
  }
  if (outdated) {
    return (
      <SettingsLine
        mark={<StatusMark kind="todo" silent />}
        name={name}
        state="Old hooks are in its settings"
        tone="prog"
        action={added ? takeAway : <span className="hooks-both">{takeAway}{add}</span>}
      >
        <p>
          They are of another Nonlinear, or of this one from before it was moved.{' '}
          {added ? 'The right ones are there as well. Take all of them away, and then add them again.' : 'Adding the right ones writes over them.'}
        </p>
      </SettingsLine>
    )
  }
  if (!added) {
    return (
      <SettingsLine mark={<StatusMark kind="todo" silent />} name={name} state="No hooks yet" action={add}>
        {program === 'codex' && isApart && (
          <p className="settings-spare">It has settings of its own, apart from {place.in === 'app' ? 'the ones in Terminal' : 'the app’s'}.</p>
        )}
      </SettingsLine>
    )
  }
  if (last_sign !== null && isOld) {
    return (
      <SettingsLine mark={<StatusMark kind="todo" silent />} name={name} state={<>No sign since <When at={last_sign} form="at" /></>} action={takeAway}>
        <p>Start a new session of {by} for one of your agents, and this line changes by itself.</p>
        <WhyNone id={id} file={file} />
      </SettingsLine>
    )
  }
  if (last_sign !== null) {
    return <SettingsLine mark={<StatusMark kind="done" silent />} name={name} state={<>Works. Last sign <HeardAt at={last_sign} /></>} action={takeAway} />
  }
  return (
    <SettingsLine mark={<StatusMark kind="progress" silent />} name={name} state={`No sign from ${by} yet`} tone="prog" action={takeAway}>
      {program === 'codex' ? (
        <>
          <p>Codex waits until you approve a hook, and doesn’t tell you that it waits.</p>
          <ol className="settings-steps">
            <li>
              {place.in === 'app'
                ? <span>In the Codex app, open <strong>Settings</strong>, then <strong>Hooks</strong>.</span>
                : <span>In Codex, type <code>/hooks</code>.</span>}
            </li>
            <li><span>Approve the lines from Nonlinear.</span></li>
            <li><span>Start a new session for one of your agents. This line then changes by itself.</span></li>
          </ol>
        </>
      ) : (
        <p>{by} reads new hooks when a session starts. Start a new session for one of your agents, and this line changes by itself.</p>
      )}
      <WhyNone id={id} file={file} />
    </SettingsLine>
  )
}

/** A variable of the owner's shell can keep a sign from coming. */
function WhyNone({ id, file }: Pick<HookPlace, 'id' | 'file'>) {
  if (id === 'claude') {
    return (
      <p className="settings-spare">
        None comes from here if <code>CLAUDE_CODE_SUBPROCESS_ENV_SCRUB</code> is set in your Terminal. The hooks do their work all the same.
      </p>
    )
  }
  // If the app knows of such a folder itself, that one is shown here.
  if (id !== 'codex' || file !== '~/.codex/hooks.json') return null
  return (
    <p className="settings-spare">
      If <code>CODEX_HOME</code> is set in your Terminal, Codex reads its settings there, and not these.
    </p>
  )
}
