import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Words } from '../../parts/long-words.tsx'
import { No } from './no.tsx'
import { useRestsForNewWords } from './rests.ts'
import type { HookChange } from '../../wire/HookChange.ts'
import type { HookDoes } from '../../wire/HookDoes.ts'
import type { HookPlace } from '../../wire/HookPlace.ts'
import type { HookAnswer } from './types.ts'
import { inWords, programs } from './words.ts'
import './settings.css'

export interface HooksChangeProps {
  /** `add` puts the lines in, `take_away` takes them out again. */
  does: HookDoes
  place: HookPlace
  /** What the server says would change. Nothing while it is still looking. One that is about
      another place, or was asked for the other thing, counts as still looking: an answer that
      was on its way for what was asked before. */
  answer: HookAnswer | null
  /** Why it didn't work, in the server's own words: the file can't be read, or it changed
      since the lines were shown. It belongs to those lines: drop it when this closes, when it
      sends again, and at "Look again", or it stands in red beside new lines. */
  refused?: string | undefined
  /** Set it in the same moment as `onYes` is called. */
  isSaving?: boolean
  off?: string | undefined
  /** The owner has seen the lines and says yes. Nothing is written before that. It carries
      what was shown: the place, and all of the server's answer about it. Its `seen` has to go
      back with the yes: only by that can the server tell that the file has changed since, and
      say no instead of writing something else. */
  onYes: (place: HookPlace, change: HookChange) => void
  /** Reads the settings again: after a no, or if no answer comes. */
  onLookAgain: () => void
  onClose: () => void
}

/** What is lost where no right hooks are left. */
const lost = 'Without activity updates, the agent’s claim may expire and another agent may get the issue.'

/** The question before the settings of a program are changed: the file, the exact lines, and
    what they do. */
export function HooksChange({ does, place, answer, refused, isSaving = false, off, onYes, onLookAgain, onClose }: HooksChangeProps) {
  const change = answer?.place === place.id && answer.does === does ? answer.change : null
  const { begins, isStill } = useRestsForNewWords(JSON.stringify(change))
  const hasNo = refused !== undefined && !isSaving
  // While it is being saved nobody would hear whether it worked.
  const close = () => {
    if (!isSaving || off !== undefined) onClose()
  }
  const moves = does === 'take_away' ? (change?.moves ?? 0) : 0
  // Codex has two places, and both are called Codex. Of Claude there may be several accounts.
  const name = place.program === 'codex' ? programs.codex.name : place.name
  const isAdd = does === 'add'
  // Once the server has said no, nobody here says that it will be done all the same.
  const writesOver = isAdd && place.outdated && !hasNo
  const count = change?.lines.length ?? 0
  const lines = count === 1 ? 'this line' : `these ${inWords(count)} lines`
  const theLines = count === 1 ? 'the line' : `the ${inWords(count)} lines`
  const where = place.program === 'codex' ? (place.in === 'app' ? 'The Codex app' : 'Codex in Terminal') : name
  return (
    <Dialog
      isOpen
      stays
      width={800}
      onClose={close}
      title={isAdd ? `Enable activity updates for ${name}?` : `Remove activity updates from ${name}?`}
      sub={isAdd
        ? `${where} will then run one small command of Nonlinear at these moments:`
        : place.outdated ? `This removes the hooks for all copies of Nonlinear, including older versions. You can then add the hooks for this copy.${place.added ? ` Until then, ${where} doesn’t tell Nonlinear that an agent is busy. ${lost}` : ''}`
        : `${where} then doesn’t tell Nonlinear any more that an agent is busy. ${lost}`}
      note={hasNo ? <No>{refused}</No> : 'A copy of the current file will be saved in the same folder.'}
      actions={
        <>
          <Button onPress={close}>Not now</Button>
          {(change === null || hasNo) && <Button onPress={onLookAgain} off={off}>Refresh</Button>}
          {(change !== null || !hasNo) && (
            <Button
              look="primary"
              isDisabled={count === 0}
              isPending={isSaving}
              off={off}
              onPressStart={begins}
              onPress={() => {
                if (change && isStill()) onYes(place, change)
              }}
            >
              {change === null ? 'One moment' : count === 0 ? 'Nothing to do' : `${isAdd ? 'Add' : 'Remove'} ${theLines}`}
            </Button>
          )}
        </>
      }
    >
      <div className="hooks-change">
        {isAdd && (
          <dl className="hooks-when">
            <When at="A session starts">{place.program === 'claude' || place.program === 'codex' ? 'Nonlinear tells the agent what’s waiting' : 'Nonlinear marks the agent as active'}</When>
            <When at="A step is finished">The agent keeps its issue, however long the work takes</When>
            {(place.program === 'claude' || place.program === 'codex') && <When at="The agent stops">Nonlinear asks the agent to record its progress</When>}
            <When at="The session ends">Nonlinear knows that it has left{place.program === 'codex' && ', if Codex says so'}</When>
          </dl>
        )}
        {isAdd && place.outdated && (
          <p className="hooks-left">
            <StatusMark kind="todo" silent />
            <span>
              <strong>Old hooks are in its settings.</strong> They belong to another copy of Nonlinear or point to this app’s old location.
              {writesOver && ' Adding these hooks replaces them.'}
            </span>
          </p>
        )}
        {change && count === 0 ? (
          <p>{isAdd ? 'They are all in its settings already' : 'None of them is in its settings'}: <code><Words>{change.file}</Words></code></p>
        ) : change ? (
          <section>
            <h3>{lines[0]?.toUpperCase()}{lines.slice(1)} {isAdd ? 'go into' : 'go out of'} its settings</h3>
            <div className="hooks-file">
              <p>
                <Icon name="file" size={16} />
                <code><Words>{change.file}</Words></code>
                <span>{writesOver ? 'Only the old hooks go. Everything else in it stays' : 'Everything else in it stays as it is'}</span>
              </p>
              <code>
                {change.lines.map((line, i) => (
                  <span key={i} className="hooks-line" data-goes={!isAdd || undefined}>
                    <b aria-hidden="true">{isAdd ? '+' : '−'}</b>{line}
                  </span>
                ))}
              </code>
            </div>
          </section>
        ) : hasNo ? (
          <p>Couldn’t read the settings. Nothing changed.</p>
        ) : (
          <p role="status">Reading settings…</p>
        )}
        {moves > 0 && place.program === 'codex' && (
          <p className="hooks-left">
            <StatusMark kind="todo" silent />
            <span>
              <strong>Afterward, you’ll need to approve hooks again.</strong>{' '}
              Codex has to approve the {moves === 1 ? 'hook' : `${inWords(moves)} hooks`} after them again:{' '}
              {place.in === 'app'
                ? <>open <strong>Settings</strong>, then <strong>Hooks</strong> in the Codex app.</>
                : <>type <code>/hooks</code> in Codex.</>}
            </span>
          </p>
        )}
        {isAdd && place.program === 'codex' && (
          <p className="hooks-left">
            <StatusMark kind="todo" silent />
            <span>
              <strong>Afterward, you’ll need to approve hooks again.</strong>{' '}
              {place.in === 'app'
                ? <>open <strong>Settings</strong>, then <strong>Hooks</strong> in the Codex app</>
                : <>type <code>/hooks</code> in Codex</>}{' '}
              and approve them. Until then, Codex runs none of them.
            </span>
          </p>
        )}
      </div>
    </Dialog>
  )
}

function When({ at, children }: { at: string; children: ReactNode }) {
  return (
    <div>
      <dt>{at}</dt>
      <dd>{children}</dd>
    </div>
  )
}
