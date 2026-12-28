import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { restKeys } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import type { HookChange, HookPlace } from './types.ts'
import { inWords, programs } from './words.ts'
import './settings.css'

export interface HooksChangeProps {
  /** `add` puts the lines in, `take_away` takes them out again. */
  does: 'add' | 'take_away'
  place: HookPlace
  /** What the server says would change. Nothing while it is still looking. One that is about
      another place counts as still looking: an answer that was on its way for the place that
      was asked about before. */
  change: HookChange | null
  /** Why it didn't work, in the server's own words: the file can't be read, or it changed
      since the lines were shown. */
  refused?: string | undefined
  /** Set it in the same moment as `onYes` is called. */
  isSaving?: boolean
  off?: string | undefined
  /** The owner has seen the lines and says yes. Nothing is written before that. It carries
      what was shown: the place, and its file and lines. If the file is another one by then, or
      has changed, the server has to say no, and not write something else. */
  onYes: (place: HookPlace, change: HookChange) => void
  /** Reads the settings again: after a no, or if no answer comes. */
  onLookAgain: () => void
  onClose: () => void
}

/** The question before the settings of a program are changed: the file, the exact lines, and
    what they do. */
export function HooksChange({ does, place, change: given, refused, isSaving = false, off, onYes, onLookAgain, onClose }: HooksChangeProps) {
  const change = given?.place === place.id ? given : null
  const hasNo = refused !== undefined && !isSaving
  // After a yes the button that opened this is another one, and has the focus. A second Enter
  // that was meant for the yes isn't for that one.
  const said = useRef(false)
  const now = useRef({ isSaving, refused })
  useLayoutEffect(() => {
    now.current = { isSaving, refused }
  })
  useEffect(() => () => {
    // After a no the button that opened this is still what it was.
    if (said.current && (now.current.isSaving || now.current.refused === undefined)) restKeys()
  }, [])
  // While it is being saved nobody would hear whether it worked.
  const close = () => {
    if (!isSaving || off !== undefined) onClose()
  }
  const moves = does === 'take_away' ? (change?.moves ?? 0) : 0
  // Codex has two places, and both are called Codex. Of Claude there may be several accounts.
  const name = place.program === 'codex' ? programs.codex.name : place.name
  const isAdd = does === 'add'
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
      title={isAdd ? `Add hooks to ${name}?` : `Take the hooks away from ${name}?`}
      sub={isAdd
        ? `${where} will then run one small command of Nonlinear at these moments:`
        : `${where} then doesn’t tell Nonlinear any more that an agent is busy. After a while without a sign, somebody else may be given its issue.`}
      note={hasNo ? <span role="alert"><Words>{refused}</Words></span> : 'A copy of the file as it is now is kept beside it.'}
      actions={
        <>
          <Button onPress={close}>Not now</Button>
          {(change === null || hasNo) && <Button onPress={onLookAgain} off={off}>Look again</Button>}
          {(change !== null || !hasNo) && (
            <Button
              look="primary"
              isDisabled={count === 0}
              isPending={isSaving}
              off={off}
              onPress={() => {
                if (!change) return
                said.current = true
                onYes(place, change)
              }}
            >
              {change === null ? 'One moment' : count === 0 ? 'Nothing to do' : `${isAdd ? 'Add' : 'Take away'} ${theLines}`}
            </Button>
          )}
        </>
      }
    >
      <div className="hooks-change">
        {isAdd && (
          <dl className="hooks-when">
            <When at="A session starts">Nonlinear knows who is there, and tells the agent what waits for it</When>
            <When at="A step is finished">The agent keeps its issue, however long the work takes</When>
            <When at="The agent stops">It is asked to write down how far it got</When>
            <When at="The session ends">Nonlinear knows that it has left{place.program === 'codex' && ', if Codex says so'}</When>
          </dl>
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
                <span>Everything else in it stays as it is</span>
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
          <p>Its settings couldn’t be looked at. Nothing in them was changed.</p>
        ) : (
          <p role="status">Looking at its settings…</p>
        )}
        {moves > 0 && place.program === 'codex' && (
          <p className="hooks-left">
            <StatusMark kind="todo" silent />
            <span>
              <strong>One thing is left for you afterwards:</strong>{' '}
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
              <strong>One thing is left for you afterwards:</strong>{' '}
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
