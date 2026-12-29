import { useRef, useState } from 'react'
import { priorities, PriorityMark, priorityName, StatusMark } from '../../icons/marks.tsx'
import { When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import type { Sending } from '../../parts/drafts.ts'
import { useGoesAway } from '../../parts/hanging.ts'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import type { ChangedSince } from '../../wire/ChangedSince.ts'
import { UndoAll } from '../history/history.tsx'
import { UndoChanged } from '../history/undo-changed.tsx'
import type { Did, DidLine } from './made-of.ts'
import { changeInWords, undoOf } from './words.ts'

/** How far each thing has come that was sent from below a message, by its place. */
export type LeadSaving = Readonly<Record<string, Sending>>
export const undoPlace = (event: number) => `undo ${String(event)}`

export interface Undoing {
  saving: LeadSaving
  /** Takes back a change, and with it all that the same call made. If something has changed since,
      the server says no, and `changed` asks. `anyway`: the mark of that question, for a yes. */
  onUndo: (event: number, anyway: string | null) => void
  /** Somebody changed it again after the change that is to be taken back. */
  changed?: { event: number; since: readonly ChangedSince[]; shown: string } | undefined
  /** The answer to that is to leave it as it is. */
  onKeep: () => void
  ownerName: string
  faceOf: (name: string) => string | null
}

/** For the `returnTo` of a question about a line whose button is gone by then. */
const lineOf = (event: number) => () => document.querySelector<HTMLElement>(`.lead-did [data-event="${String(event)}"]`)

interface ChangedProps extends Undoing {
  did: Did
  /** All that the same message tells of, this one too. One call can change several issues. */
  all: readonly Did[]
  titleOf: (issue: string) => string
  /** What it changed: the kind of its status, and where it is. Nothing if the window doesn't know. */
  issue: { kind: string; href: string } | undefined
  /** What the orchestrator is called. */
  who: string
  off: string | undefined
}

/** What it really changed, line by line, each with its "Undo". */
export function Changed({ did: { issue: id, at, lines }, all, titleOf, issue, who, off, ...undoing }: ChangedProps) {
  const { changed, saving, onUndo, onKeep, ownerName, faceOf } = undoing
  // Once somebody else has taken it back, there is nothing left to ask.
  const asks = changed && lines.some(({ event, undone }) => event === changed.event && !undone) ? changed : undefined
  const everything = all.flatMap((one) => one.lines)
  /** The line whose undo takes back something of another issue too. The question stays here when
      it closes: only so the focus finds its way back. */
  const [asking, setAsking] = useState<{ event: number; isOpen: boolean } | null>(null)
  const asked = lines.find(({ event }) => event === asking?.event)
  const goAlong = asked ? everything.filter((one) => one.can_undo && one.step === asked.step) : []
  const about = [...new Set(goAlong.flatMap((one) => one.issue ?? []))]
  const close = () => { setAsking((now) => now && { ...now, isOpen: false }) }
  return (
    <li className="lead-did">
      <section aria-label={`What ${who} changed`}>
        <h3>
          <span>
            Changed{' '}
            {id === null ? 'the goal' : (
              <>
                {issue && <StatusMark kind={issue.kind} size={16} silent />}{' '}
                {issue ? <Leads href={issue.href} className="lead-did-issue">{id}</Leads> : id}
              </>
            )}
          </span>
          <When at={at} />
        </h3>
        <ul>
          {lines.map((line) => {
            const undo = undoOf(line, lines, everything)
            return (
              <Line
                key={line.event}
                {...{ line, undo, off }}
                sending={saving[undoPlace(line.event)]}
                isAsked={asks !== undefined}
                onUndo={() => {
                  if ('asks' in undo && undo.asks) setAsking({ event: line.event, isOpen: true })
                  else onUndo(line.event, null)
                }}
              />
            )
          })}
        </ul>
      </section>
      {asks && (
        <UndoChanged
          isOpen
          returnTo={lineOf(asks.event)}
          since={asks.since}
          shown={asks.shown}
          {...{ ownerName, faceOf, onKeep, off }}
          onPutBack={(shown) => { onUndo(asks.event, shown) }}
          isGoing={saving[undoPlace(asks.event)]?.isSaving ?? false}
          refused={saving[undoPlace(asks.event)]?.refused ?? null}
        />
      )}
      {asked && (
        <UndoAll
          isOpen={asking?.isOpen === true && !asked.undone}
          isPlain
          isWhole
          isOfOne={false}
          line={asked}
          goes={{ others: Math.max(goAlong.length - 1, 0), issues: about.filter((one) => one !== asked.issue).length, isCut: false }}
          issues={about.map((one) => ({ id: one, title: titleOf(one) }))}
          onClose={close}
          onUndo={() => {
            close()
            onUndo(asked.event, null)
          }}
          returnTo={lineOf(asked.event)}
          off={off}
        />
      )}
    </li>
  )
}

interface LineProps {
  line: DidLine
  /** What its button says, or why it has none. */
  undo: ReturnType<typeof undoOf>
  sending: Sending | undefined
  /** The question about it is open, and says a no by itself. */
  isAsked: boolean
  off: string | undefined
  onUndo: () => void
}

function Line({ line, undo, sending, isAsked, off, onUndo }: LineProps) {
  const { before, after, says } = changeInWords(line)
  const row = useRef<HTMLLIElement>(null)
  const value = (text: string) => (
    <strong>
      <Mark what={line.what} text={text} />
      <Words>{text}</Words>
    </strong>
  )
  return (
    // It has the focus for the moment after its button went: never the button of another line.
    <li ref={row} tabIndex={-1} data-event={line.event} data-back={line.undone || undefined}>
      <div className="lead-did-line">
        <span className="lead-did-words">
          <Words>{says}</Words>
          {before !== undefined && after !== undefined && <> from {value(before)} to {value(after)}</>}
        </span>
        {!line.undone && 'button' in undo && (
          <Undo says={undo.button} label={`${undo.button}: ${says}`} isPending={sending?.isSaving ?? false} off={off} onPress={onUndo} returnTo={() => row.current} />
        )}
        {!line.undone && 'why' in undo && <span className="unseen">{undo.why}</span>}
        <span role="status" className="lead-did-back">{line.undone && 'Taken back'}</span>
      </div>
      <Refused what="Not taken back.">{isAsked ? undefined : sending?.refused}</Refused>
    </li>
  )
}

function Undo({ says, label, isPending, off, onPress, returnTo }: { says: string; label: string; isPending: boolean; off: string | undefined; onPress: () => void; returnTo: () => HTMLElement | null }) {
  const box = useGoesAway<HTMLSpanElement>(returnTo)
  return (
    <span ref={box}>
      <Button size="small" icon="undo" {...{ label, isPending, off, onPress }}>{says}</Button>
    </span>
  )
}

function Mark({ what, text }: { what: string; text: string }) {
  const level = what === 'issue.priority' ? priorities.find((one) => priorityName(one) === text) : undefined
  return level === undefined ? null : <PriorityMark level={level} size={14} silent />
}
