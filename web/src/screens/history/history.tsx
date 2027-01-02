import { activeScreen } from '../../parts/panes/active.ts'
import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside, priorities, PriorityMark, priorityName, StatusMark } from '../../icons/marks.tsx'
import { OurPortrait, Portrait } from '../../icons/portraits.tsx'
import { useClock, When, when } from '../../parts/ago.tsx'
import { differing } from '../../parts/both-values.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Empty } from '../../parts/empty.tsx'
import { restKeys, useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Title } from '../../parts/title.tsx'
import { toast } from '../../parts/toast.tsx'
import { words } from '../../store/words.ts'
import { Fold } from '../folders/fold.tsx'
import '../folders/folders.css'
import { Refused } from '../said/refused.tsx'
import { counted } from '../said/said.ts'
import {
  goesWithOthers, goingBack, hasValues, inDays, inSteps, isAllHere, isLong, isOf, pastInWords, takenBackBy, whichIssues, whoDid, whyNotUndone, type GoesWith, type PastLine, type Whose,
} from './past.ts'
import { HistoryTexts, ShowTexts, type Texts } from './texts.tsx'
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
  texts?: Texts
  /** Which data they are from: another number once the owner has gone back to a backup. */
  data?: number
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
  /** For a line whose call made more changes: the issues that all of them are about. It is
      asked when the question opens, and again whenever the page is drawn. `undefined` while
      that isn't known: until then nobody can say yes. Leave it out if nobody can say it: then
      the question names the issues of the lines that are here. */
  togetherOf?: (line: PastLine) => readonly AboutIssue[] | undefined
  /** Why the last undo was refused and what to do, in the server's words. */
  error?: string | null
  /** Whose lines these are, for whoever has only those given. Without it the page keeps by
      itself what is picked, and leaves the others out. */
  whose?: Whose
  onWhose?: (whose: Whose) => void
  /** There are earlier ones that aren't here yet. */
  hasMore: boolean
  onMore: () => void
  isLoading?: boolean
  /** Why the history can't be read, in the server's words. */
  problem?: string | undefined
  off?: string | undefined
}

/** The question about an undo that takes back more than one line. */
interface Asking {
  line: PastLine
  /** Which data the line is from. */
  data: number
  goes: GoesWith
  /** `undefined` until somebody has said which ones. */
  issues: readonly AboutIssue[] | undefined
  isWhole: boolean
  isOpen: boolean
}

/** The line of the page that has this event. */
const pastLine = (event: number) => activeScreen().querySelector<HTMLElement>(`.past-line[data-key="${String(event)}"]`)

/** The comparison in Activity asks the same question as the history of one issue. */
export function useHistoryUndo({ lines, data = 0, issueOf, togetherOf, onUndo, off }: Pick<HistoryProps, 'lines' | 'data' | 'issueOf' | 'togetherOf' | 'onUndo' | 'off'>) {
  // The line whose undo takes back more than itself, what the question said of it when it was
  // opened, and whether it is asked about now. The line can go out of the page meanwhile, and the
  // question stays as it is until somebody closes it. It stays on the page when it closes too: only
  // so the focus finds its way back.
  const [asking, setAsking] = useState<Asking | null>(null)
  const isEverything = issueOf !== undefined
  const goesWith = useMemo(() => goingBack(lines, isEverything), [lines, isEverything])
  const asked = asking === null ? undefined : lines.find(({ event }) => event === asking.line.event)
  const titled = asking?.issues?.map(({ id, title }) => ({ id, title: issueOf?.(id)?.title ?? title }))
  // It is asked again only while the question is open. While it closes it still says the same.
  const issues = asking?.isOpen && togetherOf ? togetherOf(asking.line) : titled
  const close = () => {
    setAsking((now) => now && { ...now, issues, isOpen: false })
  }
  const ask = (line: PastLine) => {
    setAsking({
      line,
      data,
      goes: goesWith(line),
      issues: togetherOf ? undefined : issuesHere(line, lines, issueOf),
      isWhole: togetherOf !== undefined || isAllHere(line, lines, goesWith),
      isOpen: true,
    })
  }
  const undo = (line: PastLine) => {
    if (goesWithOthers(goesWith(line))) ask(line)
    else onUndo(line)
  }
  // Somebody else has taken it back meanwhile, so there is nothing left to say yes to.
  const [over, setOver] = useState<{ text: string; note?: string; wrong?: boolean } | null>(null)
  if (asking?.isOpen && asking.data !== data) {
    // In other data the same number can be another change.
    setAsking({ ...asking, issues, isOpen: false })
    setOver({ text: 'Couldn’t undo this change.', note: words.notInThisData, wrong: true })
  } else if (asking?.isOpen && asked?.undone) {
    setAsking({ ...asking, issues, isOpen: false })
    setOver({ text: takenBackBy(asked) })
  }
  useLayoutEffect(() => {
    if (!over) return
    // Somebody may be pressing a key for what was asked.
    restKeys()
    toast(over)
  }, [over])
  const question = asking && (
    <UndoAll
      isOpen={asking.isOpen}
      line={asking.line}
      goes={asking.goes}
      returnTo={() => pastLine(asking.line.event) ?? activeScreen().querySelector<HTMLButtonElement>(`[data-history-texts="${String(asking.line.event)}"]`)}
      issues={issues}
      isWhole={asking.isWhole}
      isOfOne={togetherOf === undefined && issueOf === undefined}
      onClose={close}
      onUndo={() => {
        close()
        onUndo(asking.line)
      }}
      off={off}
    />
  )
  return { goesWith, undo, question }
}

/** The history of an issue, or of everything, with an Undo for what can be taken back. */
export function History(props: HistoryProps) {
  const {
    above, lines, texts, issueOf, ownerName, faceOf, statusKind, undoing, error = null, whose: given, onWhose, hasMore,
    onMore, isLoading = false, problem, off,
  } = props
  const [picked, setPicked] = useState<Whose>('everyone')
  const whose = given ?? picked
  const shown = lines.filter((line) => isOf(whose, line))
  const days = useDays(shown)
  const { goesWith, undo, question } = useHistoryUndo(props)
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
          onChange={onWhose ?? setPicked}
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
          <Refused what="Couldn’t undo this change.">{error}</Refused>
        </div>
      )}
      <Scroller label="History" className="past-scroll" place="history">
        <div className="past-all" data-plain-list data-wide={shown.some((line) => goesWithOthers(goesWith(line))) || undefined}>
          {/* A day keeps its place in the page when its name changes at midnight, so its lines
              stay the same ones, and whoever is on one of them stays there. */}
          {days.map(({ key, day, lines: its }) => (
            <section key={key} aria-label={day}>
              <h2>{day}</h2>
              <ul>
                {inSteps(its).flatMap((step) => {
                  const first = step[0]
                  const drawing = step.length > 1 && first?.what === 'canvas.change' && first.step !== step[1]?.step
                  const rows = step.map((line, i) => (
                    <Past
                      key={line.event}
                      line={line}
                      goes={goesWith(line)}
                      isFurther={!drawing && i > 0}
                      // What one call did goes back as a whole, so there is one button for it.
                      hasUndo={drawing || line === (step.find(({ can_undo }) => can_undo) ?? step[0])}
                      here={drawing ? 1 : step.filter(({ can_undo }) => can_undo).length}
                      issue={line.issue === null ? undefined : issueOf?.(line.issue)}
                      namesIssue={issueOf !== undefined}
                      ownerName={ownerName}
                      face={faceOf(line.by)}
                      statusKind={statusKind}
                      onShowTexts={texts?.show}
                      onUndo={undo}
                      isUndoing={undoing.includes(line.event)}
                      off={off}
                    />
                  ))
                  if (!drawing || !first.after) return rows
                  return (
                    <li key={first.event}>
                      <Fold name="Show your edits" count={step.length} about={first.after}>
                        <ul>{rows}</ul>
                      </Fold>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
          {lines.length === 0 && isLoading && (
            <p className="past-loading" role="status">
              Loading the history…
            </p>
          )}
          {shown.length === 0 && problem !== undefined && (
            <Empty title="Can’t show History">
              <Words>{problem}</Words>
            </Empty>
          )}
          {shown.length === 0 && !isLoading && problem === undefined && (
            <Empty title={hasMore ? 'No matches so far' : 'Nothing here'}>
              {hasMore ? `${notYet[whose]} Show earlier ones to look further back.` : nobody[whose]}
            </Empty>
          )}
          {shown.length > 0 && problem !== undefined && <Refused what="Couldn’t load History.">{problem}</Refused>}
          {hasMore && <More last={shown.at(-1)?.event} onMore={onMore} isLoading={isLoading} />}
          {whyNotUndone(shown).map((reason) => (
            <p key={reason} className="past-why">
              {reason}
            </p>
          ))}
        </div>
      </Scroller>
      {texts && <HistoryTexts texts={texts} onUndo={undo} isUndoing={!!texts.line && undoing.includes(texts.line.event)} off={off} />}
      {question}
    </div>
  )
}

/** "Show earlier ones". When those were the last, it goes, and the first line that came has
    the focus then. */
function More({ last, onMore, isLoading }: { last: number | undefined; onMore: () => void; isLoading: boolean }) {
  // The last line that was there when it was pressed.
  const before = useRef(last)
  const box = useGoesAway<HTMLDivElement>(() => {
    const all = [...activeScreen().querySelectorAll<HTMLElement>('.past-line')]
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
        Show earlier activity
      </Button>
    </div>
  )
}

/** The issues that a call was about, as far as its lines are here. */
function issuesHere(line: PastLine, lines: readonly PastLine[], issueOf: HistoryProps['issueOf']): AboutIssue[] {
  const its = lines.filter((one) => one.step === line.step && one.can_undo)
  const ids = new Set(its.flatMap(({ issue }) => issue ?? []))
  return [...ids].map((id) => ({ id, title: issueOf?.(id)?.title ?? '' }))
}

interface UndoAllProps {
  isOpen: boolean
  line: PastLine
  goes: GoesWith
  issues: readonly AboutIssue[] | undefined
  /** These are all the issues that they are about. */
  isWhole: boolean
  /** Only the issue that this whole page is about is known. Then no list names it again. */
  isOfOne: boolean
  onClose: () => void
  onUndo: () => void
  off: string | undefined
  /** Where the focus goes. Without it: the line in the history. */
  returnTo?: ReturnTo
  /** Neither answer is pushed, as beside a chat. */
  isPlain?: boolean
}

/** Before an undo that takes back more than the line that was pressed: how many changes, and
    which issues they are about, as far as anybody knows. Most of them aren't on the page. */
export function UndoAll({ isOpen, line, goes: { others, isAll }, issues, isWhole, isOfOne, onClose, onUndo, off, returnTo = () => pastLine(line.event), isPlain = false }: UndoAllProps) {
  const all = isAll ? `all ${String(others + 1)}` : 'all'
  const unsure = isOfOne && !isAll
  const more = isAll ? '' : 'There may be more changes than this page shows.'
  const which = issues === undefined ? '' : whichIssues(issues.length, { isWhole, isOfOne })
  return (
    <Dialog
      title={unsure ? 'Undo this action?' : isAll ? `Undo ${all} changes?` : 'Undo all of these changes?'}
      sub={unsure
        ? 'This action may have changed other issues. Undo reverses the entire action. All changes stay in History.'
        : `${whoDid(line.by)} made these changes together. Undo reverses them all. They stay in History.`}
      width={480}
      isOpen={isOpen}
      onClose={onClose}
      returnTo={returnTo}
      role="alertdialog"
      stays
      actions={
        <>
          <Button onPress={onClose}>Cancel</Button>
          <Button look={isPlain ? 'secondary' : 'primary'} onPress={onUndo} isDisabled={issues === undefined} off={off}>
            {`Undo ${all}`}
          </Button>
        </>
      }
    >
      {!unsure && (more !== '' || which !== '') && <p>{[more, which].filter((one) => one !== '').join(' ')}</p>}
      {issues === undefined && (
        <p>
          <strong>Finding affected issues…</strong>
        </p>
      )}
      {!isOfOne && issues !== undefined && issues.length > 0 && (
        <ul className="past-since past-about">
          {issues.map(({ id, title }) => (
            <li key={id}>
              <strong>{id}</strong>
              <Title lines={1}>{title}</Title>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}

const nobody: Record<Whose, string> = {
  everyone: 'No changes yet.',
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
  /** What goes back with it. */
  goes: GoesWith
  /** The line above it is of the same call, and says who and when. */
  isFurther: boolean
  /** The button stands here, for all lines of the call. */
  hasUndo: boolean
  /** How many changes of its call stand together here. */
  here: number
  issue: { title: string; href: string } | undefined
  /** This is the history of everything, so a line says which issue it is about, also if that
      can't be opened: it is in the trash. */
  namesIssue: boolean
  ownerName: string
  face: string | null
  statusKind: KindOf
  onShowTexts: Texts['show'] | undefined
  onUndo: (line: PastLine) => void
  isUndoing: boolean
  off: string | undefined
}

function Past({ line, goes, isFurther, hasUndo, here, issue, namesIssue, ownerName, face, statusKind, onShowTexts, onUndo, isUndoing, off }: PastProps) {
  const { by, at, what, before, after, can_undo, undone, undone_by, outside } = line
  const { others, issues, isAll, isCut } = goes
  const words = pastInWords(line)
  const withOthers = others === 0 && !isCut ? '' : isAll ? `with ${counted(others, 'other')}` : issues > 0 ? `with ${counted(issues, 'other issue')}` : 'with others'
  // Those that stand right below need no words.
  const missing = isAll ? others + 1 - Math.max(here, 1) : 0
  const more = !hasUndo ? '' : isCut ? withOthers : missing === 0 ? '' : here > 1 ? `and ${String(missing)} more` : withOthers
  const undo = !goesWithOthers(goes) ? 'Undo' : isAll ? `Undo all ${String(others + 1)}` : withOthers ? 'Undo all' : 'Undo…'
  const long = isLong(line)
  const has = !long && hasValues(line)
  const show = line.more_text && onShowTexts
  return (
    // It can have the focus, for the moment after its button went.
    <li className="past-line" data-key={line.event} tabIndex={-1} data-further={isFurther || undefined}>
      {isFurther ? (
        <span />
      ) : by === 'system' ? (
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
        {line.issue !== null && !issue && namesIssue && <span className="past-issue">{line.issue}</span>}
        <Words>{words}</Words>
        {more !== '' && <span className="past-with">{more}</span>}
      </div>
      {(has || outside || show) && (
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
          {show && <ShowTexts event={line.event} words={line.issue ? `${line.issue}, ${words}` : words} show={show} />}
        </div>
      )}
      <span className="past-when">
        {!isFurther && <When at={at} form="time" />}
      </span>
      <div className="past-undo">
        {undone ? (
          <span className={hasUndo ? 'past-taken' : 'unseen'}>
            Taken back{undone_by !== null && <Words>{` by ${undone_by === 'owner' ? 'you' : whoDid(undone_by)}`}</Words>}
          </span>
        ) : can_undo && !hasUndo ? (
          <span className="unseen">Undone with the adjacent changes</span>
        ) : can_undo ? (
          <Undo
            line={line}
            says={undo}
            label={withOthers === '' ? `${undo}: ${words}` : `${undo}: ${words}, ${withOthers}`}
            onUndo={onUndo}
            isUndoing={isUndoing}
            off={off}
          />
        ) : (
          <span className="unseen">Can’t be undone{line.why_not !== null && <Words>{`. ${line.why_not}`}</Words>}</span>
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
