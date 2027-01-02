import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock, when } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { Sending } from '../../parts/drafts.ts'
import type { ReturnTo } from '../../parts/hanging.ts'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { StoppedView } from '../rooms/made-of.ts'
import { atTime } from '../rooms/words.ts'
import { AsNamed } from '../said/folder-name.tsx'
import { No } from './no.tsx'
import { BarDoes } from './pause.tsx'
import { useRestsForNewWords } from './rests.ts'
import { StopMark } from './stop-mark.tsx'
import './there.css'

type Agent = Pick<CrewView, 'id' | 'name' | 'portrait'>
export interface StopAllProps {
  /** Nonlinear started these, so it can end them. */
  ends: readonly Agent[]
  /** The owner opened these elsewhere, so they can only be asked. */
  asks: readonly (Agent & { where: string | null })[]
  /** Commands that the owner started in a Code tab, and that run now. */
  commands?: readonly string[] | undefined
  stoppingNow?: boolean
  saving: Sending
  /** `now`, or when each has finished its step. */
  onStop: (when: 'now' | 'after_step') => void
  onClose: () => void
  returnTo?: ReturnTo | undefined
  off?: string | undefined
}

function Faces({ agents }: { agents: readonly Agent[] }) {
  return <span className="stop-faces">{agents.map(({ id, name, portrait }, index) => <Portrait key={`${String(id)}-${String(index)}`} name={name} face={portrait} size={26} />)}</span>
}

/** Where those run that can only be asked: "They run in the Claude app." */
function whereSaid(asks: StopAllProps['asks']): string {
  const places = [...new Set(asks.flatMap(({ where }) => where ?? []))]
  const it = asks.length === 1 ? 'It runs' : 'They run'
  if (places.length === 0 || asks.some(({ where }) => where === null)) return `${it} outside of Nonlinear.`
  return `${it} in ${listed(places)}.`
}

/** The question before everything is stopped, with what becomes of whom. */
export function StopAll({ ends, asks, commands = [], stoppingNow = false, saving: { isSaving, refused }, onStop, onClose, returnTo, off }: StopAllProps) {
  // Whoever says yes has read who is stopped. If that changes, the same button means something else.
  const { begins, isStill } = useRestsForNewWords(JSON.stringify([ends, asks, commands]))
  const close = () => {
    if (!isSaving || off !== undefined) onClose()
  }
  const answer = (how: 'now' | 'after_step') => ({
    off, onPressStart: begins, isPending: isSaving, onPress: () => { if (isStill()) onStop(how) },
  })
  const one = asks.length === 1
  return (
    <Dialog
      isOpen
      width={600}
      title="Stop everything?"
      onClose={close}
      {...(returnTo && { returnTo })}
      note={
        <>
          <Button look="quiet" onPress={close}>Cancel</Button>
          {refused !== undefined && !isSaving && <No>{refused}</No>}
        </>
      }
      actions={
        <>
          {!stoppingNow && <Button {...answer('after_step')}>Stop after the current step</Button>}
          <Button look="danger" {...answer('now')}>Stop everything now</Button>
        </>
      }
    >
      <ul className="stop-all">
        {ends.length > 0 && (
          <li>
            <span><StopMark size={14} /></span>
            <div>
              <strong>{ends.length === 1 ? '1 agent stops' : `${String(ends.length)} agents stop`}</strong>
              <p><Words>{listed(ends.map(({ name }) => name))}</Words></p>
              <p>{ends.length === 1 ? 'Nonlinear can stop the agent it started. Files the agent wrote stay in its folder.' : 'Nonlinear can stop the agents it started. Files they wrote stay in their folders.'}</p>
            </div>
            <Faces agents={ends} />
          </li>
        )}
        {asks.length > 0 && (
          <li>
            <span><Icon name="away" size={19} color="mut" /></span>
            <div>
              <strong>{one ? '1 is asked to stop' : `${String(asks.length)} are asked to stop`}</strong>
              <p><Words>{listed(asks.map(({ name, where }) => where ? `${name} (${where})` : name))}</Words></p>
              <p><Words>{`${whereSaid(asks)} Nonlinear tells ${one ? 'it at its' : 'them at their'} next step. To be sure, close ${one ? 'it' : 'them'} there.`}</Words></p>
            </div>
            <Faces agents={asks} />
          </li>
        )}
        {commands.length > 0 && (
          <li>
            <span><Icon name="terminal" size={19} color="mut" /></span>
            <div>
              <strong>{commands.length === 1 ? '1 app or test command stops' : `${String(commands.length)} app or test commands stop`}</strong>
              <p><AsNamed>{listed(commands)}</AsNamed></p>
              <p>You started {commands.length === 1 ? 'it' : 'them'} in an issue’s Code tab. {commands.length === 1 ? 'It stops' : 'They stop'} at once, even if agents finish a step first. No other can start until you resume work.</p>
            </div>
          </li>
        )}
        <li>
          <span><Icon name="pause" size={19} color="mut" /></span>
          <div>
            <strong>Nothing new starts</strong>
            <p>Agents can’t start or claim issues until you resume work.</p>
          </div>
        </li>
        <li>
          <span><Icon name="check" size={19} color="done" /></span>
          <div>
            <strong>Nothing is lost</strong>
            <p>Agents keep their claims. Your chats, files and answers stay in place.</p>
          </div>
        </li>
      </ul>
    </Dialog>
  )
}

interface StoppedBarProps {
  stopped: StoppedView | null
  onLetGoOn: () => void
  /** Without it there is no such button. */
  onSeeOpen?: (() => void) | undefined
  off: string | undefined
}

/** That everything is stopped, below the head. It is there without words too, so that VoiceOver
    reads them when they come. */
export function StoppedBar({ stopped, onLetGoOn, onSeeOpen, off }: StoppedBarProps) {
  const said = useClock((now) => {
    if (!stopped) return ''
    return when(stopped.at, now, 'day') === 'Today' ? `at ${when(stopped.at, now, 'time')}` : atTime(stopped.at, now)
  })
  return (
    <div className="paused-bar stopped-bar" data-on={stopped !== null || undefined}>
      <div role="status">
        {stopped && (
          <>
            <StopMark size={14} />
            <p>
              <strong>{`You stopped everything ${said}.`}</strong><br />
              {stopped.unsaved ? 'Agents can’t start or claim issues. Keep Nonlinear open until the stop is saved.'
                : 'Agents can’t start or claim issues until you resume work, even after your Mac restarts.'}
            </p>
          </>
        )}
      </div>
      {stopped && (
        <BarDoes>
          {onSeeOpen && <Button onPress={onSeeOpen}>See what was open</Button>}
          <Button look="primary" icon="start" off={off} onPress={onLetGoOn}>Resume work</Button>
        </BarDoes>
      )}
    </div>
  )
}
