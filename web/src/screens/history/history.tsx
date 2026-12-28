import { Fragment, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside, priorities, PriorityMark, priorityName, StatusMark } from '../../icons/marks.tsx'
import { OurPortrait, Portrait } from '../../icons/portraits.tsx'
import { useClock, When, when } from '../../parts/ago.tsx'
import { differing } from '../../parts/both-values.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Empty } from '../../parts/empty.tsx'
import { restKeys, useGoesAway } from '../../parts/hanging.ts'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Title } from '../../parts/title.tsx'
import { toast } from '../../parts/toast.tsx'
import { Refused } from '../said/refused.tsx'
import { counted } from '../said/said.ts'
import {
  hasValues, inDays, isLong, isOf, othersOf, pastInWords, takenBackBy, whoDid, whyNotUndone, type PastLine, type Whose,
} from './past.ts'
import './history.css'

/** Something the history belongs to, and where it is. */
export interface Above {
  name: string
  href: string
}

/** An issue that a change is about. */
export interface AboutIssue {
  id: string
  title: string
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
  /** Takes it back. If it has changed since, the answer opens `UndoChanged`. A line that one
      call made together with others asks first, here, and only a yes gets this far. */
  onUndo: (line: PastLine) => void
  /** The events that are being taken back now: a second one can be pressed while the first
      one goes. */
  undoing: readonly number[]
  /** For a line with `together`: the issues that all changes of its call are about. It is
      asked when the question opens, and again whenever the page is drawn. `undefined` while
      that isn't known: until then nobody can say yes. */
  togetherOf?: (line: PastLine) => readonly AboutIssue[] | undefined
  /** Why the last undo was refused and what to do, in the server's words. */
  error?: string | null
  /** There are earlier ones that aren't here yet. */
  hasMore: boolean
  onMore: () => void
  isLoading?: boolean
  off?: string | undefined
}

/** The line of the page that has this event. */
const pastLine = (event: number) => document.querySelector<HTMLElement>(`.past-line[data-key="${String(event)}"]`)

/** The history of an issue, or of everything, with an Undo for what can be taken back. */
export function History({
  above, lines, issueOf, ownerName, faceOf, statusKind, onUndo, undoing, togetherOf, error = null, hasMore, onMore,
  isLoading = false, off,
}: HistoryProps) {
  const [whose, setWhose] = useState<Whose>('everyone')
  // The line whose undo takes back more than itself, and whether it is asked about now. The
  // question stays on the page when it closes: only so the focus finds its way back.
  const [asking, setAsking] = useState<{ event: number; isOpen: boolean } | null>(null)
  const shown = lines.filter((line) => isOf(whose, line))
  const days = useDays(shown)
  const asked = asking === null ? undefined : lines.find(({ event }) => event === asking.event)
  const close = () => {
    setAsking((now) => now && { ...now, isOpen: false })
  }
  // Somebody else has taken it back meanwhile, so there is nothing left to say yes to.
  const [over, setOver] = useState<{ says: string } | null>(null)
  if (asking?.isOpen && asked?.undone === true) {
    setAsking({ ...asking, isOpen: false })
    setOver({ says: takenBackBy(asked) })
  }
  useLayoutEffect(() => {
    if (!over) return
    // Somebody may be pressing a key for what was asked.
    restKeys()
    toast({ text: over.says })
  }, [over])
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
      {/* Not in the list: whoever pressed far down in it would never see it. */}
      {error !== null && (
        <div className="past-error">
          <Refused what="It wasn’t taken back.">{error}</Refused>
        </div>
      )}
      <Scroller label="History" className="past-scroll">
        <div className="past-all" data-wide={shown.some((line) => othersOf(line) > 0) || undefined}>
          {/* A day keeps its place in the page when its name changes at midnight, so its lines
              stay the same ones, and whoever is on one of them stays there. */}
          {days.map(({ key, day, lines: its }) => (
            <section key={key} aria-label={day}>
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
                    onUndo={othersOf(line) > 0 ? ({ event }) => { setAsking({ event, isOpen: true }) } : onUndo}
                    isUndoing={undoing.includes(line.event)}
                    off={off}
                  />
                ))}
              </ul>
            </section>
          ))}
          {lines.length === 0 && isLoading && (
            <p className="past-loading" role="status">
              Loading the history…
            </p>
          )}
          {shown.length === 0 && !isLoading && (
            <Empty title={hasMore ? 'Nothing in what is shown so far' : 'Nothing here'}>
              {hasMore ? `${notYet[whose]} Show earlier ones to look further back.` : nobody[whose]}
            </Empty>
          )}
          {hasMore && <More last={shown.at(-1)?.event} onMore={onMore} isLoading={isLoading} />}
          {whyNotUndone(shown).map((reason) => (
            <p key={reason} className="past-why">
              {reason}
            </p>
          ))}
        </div>
      </Scroller>
      {asked && (
        <UndoAll
          isOpen={asking?.isOpen === true}
          line={asked}
          issues={asking?.isOpen === true ? togetherOf?.(asked) : undefined}
          onClose={close}
          onUndo={() => {
            close()
            onUndo(asked)
          }}
          off={off}
        />
      )}
    </div>
  )
}

/** "Show earlier ones". When those were the last, it goes, and the first line that came has
    the focus then. */
function More({ last, onMore, isLoading }: { last: number | undefined; onMore: () => void; isLoading: boolean }) {
  // The last line that was there when it was pressed.
  const before = useRef(last)
  const box = useGoesAway<HTMLDivElement>(() => {
    const all = [...document.querySelectorAll<HTMLElement>('.past-line')]
    const from = all.findIndex((one) => one.dataset['key'] === String(before.current))
    return all[from + 1] ?? all.at(-1)
  })
  return (
    <div ref={box}>
      <Button
        onPress={() => {
          before.current = last
          onMore()
        }}
        isPending={isLoading}
        again
      >
        Show earlier ones
      </Button>
    </div>
  )
}

interface UndoAllProps {
  isOpen: boolean
  line: PastLine
  issues: readonly AboutIssue[] | undefined
  onClose: () => void
  onUndo: () => void
  off: string | undefined
}

/** Before an undo that takes back more than the line that was pressed: how many changes, and
    which issues they are about. Most of them aren't on the page. */
function UndoAll({ isOpen, line, issues, onClose, onUndo, off }: UndoAllProps) {
  const all = String(line.together ?? 1)
  return (
    <Dialog
      title={`Undo all ${all} changes?`}
      sub={`${whoDid(line.by)} made them in one go, so they go back together. All of it stays in the history.`}
      width={480}
      isOpen={isOpen}
      onClose={onClose}
      returnTo={() => pastLine(line.event)}
      role="alertdialog"
      stays
      actions={
        <>
          <Button onPress={onClose}>Cancel</Button>
          <Button look="primary" onPress={onUndo} isDisabled={issues === undefined} off={off}>
            {`Undo all ${all}`}
          </Button>
        </>
      }
    >
      {issues === undefined ? (
        <p>
          <strong>Looking up which issues they are about…</strong>
        </p>
      ) : issues.length === 0 ? (
        <p>None of them is about an issue.</p>
      ) : (
        <>
          <p>They are about {counted(issues.length, 'issue')}:</p>
          <ul className="past-since past-about">
            {issues.map(({ id, title }) => (
              <li key={id}>
                <strong>{id}</strong>
                <Title lines={1}>{title}</Title>
              </li>
            ))}
          </ul>
        </>
      )}
    </Dialog>
  )
}

const nobody: Record<Whose, string> = {
  everyone: 'Nobody has changed anything.',
  agents: 'No agent has changed anything.',
  you: 'You haven’t changed anything.',
}
/** The same while there are earlier ones that nobody has looked at yet. */
const notYet: Record<Whose, string> = {
  everyone: 'There are earlier changes.',
  agents: 'None of the changes shown so far is an agent’s.',
  you: 'None of the changes shown so far is yours.',
}

/** The lines of each day together. */
function useDays(lines: readonly PastLine[]): { key: string; day: string; lines: PastLine[] }[] {
  // One text for all of them, because that is what the clock takes. It changes at midnight.
  const days = inDays(lines)
  const names = useClock((now) => days.map(({ lines: [first] }) => (first ? when(first.at, now, 'day') : '')).join('\n')).split('\n')
  return days.map((one, i) => ({ ...one, day: names[i] ?? '' }))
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
  const others = othersOf(line)
  const words = pastInWords(line)
  const withOthers = others > 0 ? `with ${counted(others, 'other')}` : ''
  const long = isLong(line)
  const has = !long && hasValues(line)
  return (
    // It can have the focus, for the moment after its button went.
    <li className="past-line" data-key={line.event} tabIndex={-1}>
      {by === 'system' ? (
        <OurPortrait size={26} silent />
      ) : (
        <Portrait name={by === 'owner' ? ownerName : by} face={face} owner={by === 'owner'} size={26} silent />
      )}
      <div className="past-what">
        {line.issue !== null && issue && (
          <Leads className="past-issue" href={issue.href}>
            {line.issue} <Title lines={1}>{issue.title}</Title>
          </Leads>
        )}
        <Words>{words}</Words>
        {others > 0 && <span className="past-with">{withOthers}</span>}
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
          <Undo
            line={line}
            says={others > 0 ? `Undo all ${String(others + 1)}` : 'Undo'}
            label={others > 0 ? `Undo all ${String(others + 1)}: ${words}, ${withOthers}` : `Undo: ${words}`}
            onUndo={onUndo}
            isUndoing={isUndoing}
            off={off}
          />
        ) : (
          <span className="unseen">Can’t be undone</span>
        )}
      </div>
      {long && <LongText before={before} after={after ?? ''} />}
    </li>
  )
}

interface UndoProps {
  line: PastLine
  says: string
  label: string
  onUndo: (line: PastLine) => void
  isUndoing: boolean
  off: string | undefined
}

/** The button of a line. Once the line is taken back the button goes, and its line has the
    focus then: never the button of another line, which Enter would press as well. */
function Undo({ line, says, label, onUndo, isUndoing, off }: UndoProps) {
  const box = useGoesAway<HTMLSpanElement>(() => pastLine(line.event))
  return (
    <span ref={box}>
      <Button
        size="small"
        icon="undo"
        label={label}
        isPending={isUndoing}
        onPress={() => {
          onUndo(line)
        }}
        off={off}
      >
        {says}
      </Button>
    </span>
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
      {what === 'issue.label' && <Icon name="tag" size={15} />}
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
