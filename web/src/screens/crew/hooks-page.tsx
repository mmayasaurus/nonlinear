import type { ReactNode } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Words } from '../../parts/long-words.tsx'
import { SettingsLine } from '../../parts/settings.tsx'
import { Section } from '../settings/section.tsx'
import { HeardAt } from './heard.tsx'
import { useRestsWhenItChanges } from './rests.ts'
import type { HookPlace } from '../../wire/HookPlace.ts'
import { programIds, programs, untried } from './words.ts'
import './settings.css'

export interface HooksPageProps {
  places: readonly HookPlace[]
  /** Shows the lines first and asks: it opens `HooksChange`. */
  onAdd: (place: HookPlace) => void
  /** The same for taking them away. */
  onTakeAway: (place: HookPlace) => void
  /** Reads the file again that couldn't be read. */
  onLookAgain: (place: HookPlace) => void
  off?: string | undefined
}

/** "Activity from each program": where hooks are, and whether signs of them arrive. */
export function HooksPage({ places, onAdd, onTakeAway, onLookAgain, off }: HooksPageProps) {
  return (
    <Section
      name="Activity from each program"
      setting="manage-hooks"
      note="Activity updates (hooks) let AI programs automatically report when agents are working so their issues stay claimed."
      bare
    >
        <ul className="settings-list" aria-label="Activity from each program">
        {places.length === 0 && (
          <li className="hooks-none">
            <Empty title="No hook settings found">Install a program with hooks to see its settings here.</Empty>
          </li>
        )}
        {places.map((place) => {
          const button = (words: string, look: 'quiet' | 'secondary', onPress: (place: HookPlace) => void, label = `${words} ${place.name}`) => (
            <Button look={look} off={off} label={label} onPress={() => { onPress(place) }}>{words}</Button>
          )
          return (
            <Place key={place.id} place={place} isApart={places.some((one) => one.program === 'codex' && one.in !== place.in)} takeAway={button('Remove activity updates…', 'quiet', onTakeAway, `Remove activity updates from ${place.name}`)} add={button('Enable activity updates…', 'secondary', onAdd, `Enable activity updates for ${place.name}`)} again={button('Refresh', 'secondary', onLookAgain)} />
          )
        })}
        {programIds.filter((id) => !programs[id].hooks || programs[id].hooks === 'kimi').map((id) => (
          <SettingsLine key={id} name={programs[id].title} mark={<StatusMark kind="todo" silent />} state={programs[id].hooks ? 'Set up hooks in Terminal' : 'No hooks here'}>
            <p>{programs[id].hooks
              ? <>Run <code>non hooks show --program {id}</code> to get the lines for {programs[id].hook_file}. {untried}</>
              : programs[id].mcp ? 'Use non or MCP to sign on.' : 'Use non to sign on.'}</p>
          </SettingsLine>
        ))}
        </ul>
        <div className="settings-foot">
          <span>GLM uses the hooks of the program you run it in. To sign on without hooks, paste <code>non sign-on --agent NAME</code> in the agent’s session. Replace NAME with the agent’s name. For MCP, use <code>non mcp</code> as the server command.</span>
        </div>
    </Section>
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
          They belong to another copy of Nonlinear or point to this app’s old location.{' '}
          {added ? 'The current hooks are also installed. Remove all Nonlinear hooks, then add them again.' : 'Adding the current hooks replaces them.'}
        </p>
      </SettingsLine>
    )
  }
  if (!added) {
    return (
      <SettingsLine mark={<StatusMark kind="todo" silent />} name={name} state={programs[program].tried ? 'No hooks yet' : `No hooks yet · ${untried}`} action={add}>
        {!programs[program].tried && <p>Settings file · <code><Words>{file}</Words></code></p>}
        {program === 'codex' && isApart && (
          <p className="settings-spare">It has settings of its own, apart from {place.in === 'app' ? 'the ones in Terminal' : 'the app’s'}.</p>
        )}
      </SettingsLine>
    )
  }
  if (last_sign !== null && isOld) {
    return (
      <SettingsLine mark={<StatusMark kind="todo" silent />} name={name} state={<>No activity since <When at={last_sign} form="at" /></>} action={takeAway}>
        <p>Start a new session of {by} for one of your agents, and this line changes by itself.</p>
        <WhyNone id={id} file={file} />
      </SettingsLine>
    )
  }
  if (last_sign !== null) {
    return <SettingsLine mark={<StatusMark kind="done" silent />} name={name} state={<>Working. Last activity <HeardAt at={last_sign} /></>} action={takeAway} />
  }
  return (
    <SettingsLine mark={<StatusMark kind="progress" silent />} name={name} state={`No activity from ${by} yet`} tone="prog" action={takeAway}>
      {program === 'codex' ? (
        <>
          <p>Codex won’t run a hook until you approve it. It doesn’t tell you when it’s waiting.</p>
          <ol className="settings-steps">
            <li>
              {place.in === 'app'
                ? <span>In the Codex app, open <strong>Settings</strong>, then <strong>Hooks</strong>.</span>
                : <span>In Codex, type <code>/hooks</code>.</span>}
            </li>
            <li><span>Approve the lines from Nonlinear.</span></li>
            <li><span>Start a new agent session. This status updates automatically.</span></li>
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
        If <code>CLAUDE_CODE_SUBPROCESS_ENV_SCRUB</code> is set to <code>1</code> or <code>true</code> in Terminal, the hooks still work, but their activity may not appear here.
      </p>
    )
  }
  // If the app knows of such a folder itself, that one is shown here.
  if (id !== 'codex' || file !== '~/.codex/hooks.json') return null
  return (
    <p className="settings-spare">
      If <code>CODEX_HOME</code> is set in Terminal, Codex reads its settings from that folder instead.
    </p>
  )
}
