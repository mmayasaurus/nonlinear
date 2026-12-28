import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { HookChange, HookPlace } from './types.ts'
import { inWords, programs } from './words.ts'
import './settings.css'

export interface HooksChangeProps {
  /** `add` puts the lines in, `take_away` takes them out again. */
  does: 'add' | 'take_away'
  place: HookPlace
  /** What the server says would change. Nothing while it is still looking. */
  change: HookChange | null
  /** Why it didn't work, in the server's own words. */
  refused?: string | undefined
  isSaving?: boolean
  off?: string | undefined
  /** The owner has seen the lines and says yes. Nothing is written before that. */
  onYes: (change: HookChange) => void
  onClose: () => void
}

/** The question before the settings of a program are changed: the file, the exact lines, and
    what they do. */
export function HooksChange({ does, place, change, refused, isSaving = false, off, onYes, onClose }: HooksChangeProps) {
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
      onClose={onClose}
      title={isAdd ? `Add hooks to ${name}?` : `Take the hooks away from ${name}?`}
      sub={isAdd
        ? `${where} will then run one small command of Nonlinear at four moments:`
        : `${where} then doesn’t tell Nonlinear any more that an agent is busy. After a while without a sign, somebody else may be given its issue.`}
      note={refused ? <span role="alert">{refused}</span> : 'A copy of the file as it is now is kept beside it.'}
      actions={
        <>
          <Button onPress={onClose}>Not now</Button>
          <Button
            look="primary"
            isDisabled={count === 0}
            isPending={isSaving}
            off={off}
            onPress={() => { if (change) onYes(change) }}
          >
            {change === null ? 'One moment' : count === 0 ? 'Nothing to do' : `${isAdd ? 'Add' : 'Take away'} ${theLines}`}
          </Button>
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
          <p>{isAdd ? 'They are all in its settings already' : 'None of them is in its settings'}: <code>{change.file}</code></p>
        ) : change ? (
          <section>
            <h3>{lines[0]?.toUpperCase()}{lines.slice(1)} {isAdd ? 'go into' : 'go out of'} its settings</h3>
            <div className="hooks-file">
              <p>
                <Icon name="file" size={16} />
                <code>{change.file}</code>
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
        ) : (
          <p role="status">Looking at its settings…</p>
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
