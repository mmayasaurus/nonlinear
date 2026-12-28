import { Fragment, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside, priorities, PriorityMark, priorityName, StatusMark } from '../../icons/marks.tsx'
import { OurPortrait, Portrait } from '../../icons/portraits.tsx'
import { useClock, When, when } from '../../parts/ago.tsx'
import { differing } from '../../parts/both-values.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Segments } from '../../parts/segments.tsx'
import { isLong, isOf, pastInWords, whyNotUndone, type PastLine, type Whose } from './past.ts'
import './history.css'

/** Something the history belongs to, and where it is. */
export interface Above {
  name: string
  href: string
}

export interface HistoryProps {
  /** What stands before "History" at the top: a project and an issue, or "All issues". */
  above: readonly Above[]
  /** The newest first. */
  lines: readonly PastLine[]
  /** For the history of everything: the issue that stands before each line. Leave it out for
      the history of one issue. */
  issueOf?: (id: string) => { title: string; href: string } | undefined
  /** What the agents call the owner. Its first letter is on the owner's mark. */
  ownerName: string
  /** The `portrait` of a crew member, by name. */
  faceOf: (name: string) => string | null
  /** The kind of a status, by its name, for its mark. */
  statusKind: (name: string) => string | undefined
  /** Takes it back. If it has changed since, the answer opens `UndoChanged`. */
  onUndo: (line: PastLine) => void
  /** The event that is being taken back now. */
  undoing: number | null
  /** There are earlier ones that aren't here yet. */
  hasMore: boolean
  onMore: () => void
  isLoading?: boolean
  off?: string | undefined
}

/** The history of an issue, or of everything, with an Undo for what can be taken back. */
export function History({
  above, lines, issueOf, ownerName, faceOf, statusKind, onUndo, undoing, hasMore, onMore, isLoading = false, off,
}: HistoryProps) {
  const [whose, setWhose] = useState<Whose>('everyone')
  const shown = lines.filter((line) => isOf(whose, line))
  const days = useDays(shown)
  return (
    <div className="past">
      <header className="past-head">
        <nav aria-label="Where you are">
          {above.map(({ name, href }) => (
            <span key={href}>
              <Leads href={href} className="past-above">
                <Words>{name}</Words>
              </Leads>
              <Icon name="chevron" size={14} color="mut" />
            </span>
          ))}
        </nav>
        <h1>History</h1>
        <Segments
          label="Whose changes"
          value={whose}
          onChange={setWhose}
          choices={[
            { id: 'everyone', name: 'Everyone' },
            { id: 'agents', name: 'Agents' },
            { id: 'you', name: 'You' },
          ]}
        />
      </header>
      <Scroller label="History" className="past-scroll">
        <div className="past-all">
          {days.map(({ day, lines: its }) => (
            <section key={day} aria-label={day}>
              <h2>{day}</h2>
              <ul>
                {its.map((line) => (
                  <Past
                    key={line.event}
                    line={line}
                    issue={line.issue === null ? undefined : issueOf?.(line.issue)}
                    ownerName={ownerName}
                    face={faceOf(line.by)}
                    statusKind={statusKind}
                    onUndo={onUndo}
                    isUndoing={undoing === line.event}
                    off={off}
                  />
                ))}
              </ul>
            </section>
          ))}
          {shown.length === 0 && !isLoading && (
            <Empty title={hasMore ? 'Nothing in what is shown so far' : 'Nothing here'}>
              {nobody[whose]}
            </Empty>
          )}
          {hasMore && (
            <div>
              <Button onPress={onMore} isPending={isLoading} again>
                Show earlier ones
              </Button>
            </div>
          )}
          {whyNotUndone(shown).map((reason) => (
            <p key={reason} className="past-why">
              {reason}
            </p>
          ))}
        </div>
      </Scroller>
    </div>
  )
}

const nobody: Record<Whose, string> = {
  everyone: 'Nobody has changed anything.',
  agents: 'No agent has changed anything.',
  you: 'You haven’t changed anything.',
}

/** The lines of each day together. */
function useDays(lines: readonly PastLine[]): { day: string; lines: PastLine[] }[] {
  // One text for all of them, because that is what the clock takes. It changes at midnight.
  const names = useClock((now) => lines.map(({ at }) => when(at, now, 'day')).join('\n')).split('\n')
  const days: { day: string; lines: PastLine[] }[] = []
  lines.forEach((line, i) => {
    const day = names[i] ?? ''
    const last = days.at(-1)
    if (last?.day === day) last.lines.push(line)
    else days.push({ day, lines: [line] })
  })
  return days
}

type KindOf = (name: string) => string | undefined

interface PastProps {
  line: PastLine
  issue: { title: string; href: string } | undefined
  ownerName: string
  face: string | null
  statusKind: KindOf
  onUndo: (line: PastLine) => void
  isUndoing: boolean
  off: string | undefined
}

function Past({ line, issue, ownerName, face, statusKind, onUndo, isUndoing, off }: PastProps) {
  const { by, at, what, before, after, can_undo, undone, outside } = line
  const words = pastInWords(line)
  const long = isLong(line)
  const has = !long && (before !== null || after !== null)
  return (
    <li className="past-line" data-key={line.event}>
      {by === 'system' ? (
        <OurPortrait size={26} silent />
      ) : (
        <Portrait name={by === 'owner' ? ownerName : by} face={face} owner={by === 'owner'} size={26} silent />
      )}
      <div className="past-what">
        {line.issue !== null && issue && (
          <Leads className="past-issue" href={issue.href}>
            {line.issue} <Words>{issue.title}</Words>
          </Leads>
        )}
        <Words>{words}</Words>
      </div>
      {(has || outside) && (
        <div className="past-values">
          {has && before !== null && (
            <>
              <span className="past-before">
                <Value what={what} text={before} statusKind={statusKind} />
              </span>
              <Icon name="chevron" size={13} color="mut" label="then" />
            </>
          )}
          {has && (
            <span className={before === null ? undefined : 'past-after'}>
              {after === null ? 'Nothing' : <Value what={what} text={after} statusKind={statusKind} />}
            </span>
          )}
          {outside && <FromOutside />}
        </div>
      )}
      <span className="past-when">
        <When at={at} form="time" />
      </span>
      <div className="past-undo">
        {undone === true ? (
          <span className="past-taken">Taken back</span>
        ) : can_undo ? (
          <Button
            size="small"
            icon="undo"
            label={`Undo: ${words}`}
            isPending={isUndoing}
            onPress={() => {
              onUndo(line)
            }}
            off={off}
          >
            Undo
          </Button>
        ) : (
          <span className="unseen">Can’t be undone</span>
        )}
      </div>
      {long && <LongText before={before} after={after ?? ''} />}
    </li>
  )
}

/** A value with its mark: a priority, a status, a label. */
function Value({ what, text, statusKind }: { what: string; text: string; statusKind: KindOf }) {
  const level = what === 'issue.priority' ? priorities.find((one) => priorityName(one) === text) : undefined
  const kind = what === 'issue.status' ? statusKind(text) : undefined
  return (
    <>
      {level !== undefined && <PriorityMark level={level} size={15} silent />}
      {kind !== undefined && <StatusMark kind={kind} size={16} silent />}
      {what === 'issue.labels' && <Icon name="tag" size={15} />}
      <Words>{text}</Words>
    </>
  )
}

/** A long text, with what is new in it underlined. The server gives how it begins. */
function LongText({ before, after }: { before: string | null; after: string }) {
  const pieces = before === null ? undefined : differing(before, after)?.[1]
  if (!pieces) {
    return (
      <p className="past-text">
        <Words>{after}</Words>
      </p>
    )
  }
  return (
    <p className="past-text">
      {pieces.map(({ text, differs }, i) =>
        differs ? (
          <Fragment key={i}>
            {/* The space before it isn't new to anybody. */}
            {text.slice(0, text.length - text.trimStart().length)}
            <ins>
              <Words>{text.trimStart()}</Words>
            </ins>
          </Fragment>
        ) : (
          <Words key={i}>{text}</Words>
        ),
      )}
    </p>
  )
}
