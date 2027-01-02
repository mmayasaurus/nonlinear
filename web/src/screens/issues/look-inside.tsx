import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Flag, FlagMark, FromOutside, LabelDot, labelName, PriorityMark, priorityName, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { OurPortrait } from '../../icons/portraits.tsx'
import { Ago, Day, Lasting } from '../../parts/ago.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { choiceOf, questionOf } from '../../parts/question.tsx'
import { Title } from '../../parts/title.tsx'
import type { AskView } from '../../wire/AskView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import { useIssue } from '../../store/hooks.tsx'
import { useSettled } from '../find/look.ts'
import { called } from '../issue/happened.ts'
import { finishedBy } from '../issue/holder.tsx'
import { quotedText } from '../issue/pieces.tsx'
import { flagsOf } from './flags.ts'
import type { Known } from './view.ts'
import { Face, FlagWords, OWNER, statusOf, waited, waitedSaid, whoName } from './words.tsx'

/** What a look is about, as its list knows it. */
export interface LookedAt {
  row: IssueRow
  known: Known
  /** Like "2026-12-26". */
  today: string
  /** What VoiceOver hears of it, once it is there. The focus stays on the row, so nobody would hear
      by themselves that anything opened. */
  onSay: (id: string, text: string) => void
}

/** In milliseconds. Whoever goes along the rows without a pause asks only for the one at which they
    stay. */
const STAYS = 100

/** A look at an issue, with what the store has: the same question as on its page. */
export function LiveLook(props: LookedAt) {
  const { id } = props.row
  const settled = useSettled(id, STAYS)
  const { issue, problem } = useIssue(settled)
  // Never the words of one issue below the title of another, nor what went wrong with it.
  return <LookInside {...props} issue={issue?.id === id ? issue : undefined} problem={settled === id ? problem : undefined} />
}

interface LookInsideProps extends LookedAt {
  /** Not here yet. What the row says shows at once. */
  issue: IssueView | undefined
  problem?: string | undefined
}

/** So many lines of "Done means" and of sub-issues show. The others are counted. */
const LINES = 6

/** An issue at a glance. What waits for an answer stands first, then who has it, what has to be so for
    it to be done, its text, its parts, and what was said last. Nothing can be changed in it. */
export function LookInside({ row, known, today, issue, problem, onSay }: LookInsideProps) {
  const { id, title, priority, due_on: due } = row
  const project = known.projects.find((one) => one.id === row.project)
  const labels = row.labels.flatMap((label) => known.labels.find((one) => one.id === label) ?? [])
  const asks = issue?.asks.filter(({ answer }) => answer === null) ?? []
  const subs = issue?.links.filter(({ kind }) => kind === 'child') ?? []
  const last = issue?.comments.at(-1)
  // The question itself says that somebody waits, once it is there.
  const flags = flagsOf(row, today).filter((kind) => kind !== 'waiting_on_you' || asks.length === 0)
  const said = issue ? lookSaid(issue, asks) : problem === undefined ? '' : `A look at ${id}. ${problem}`
  const waits = waitedSaid(row, today)
  const say = useEffectEvent(onSay)
  useEffect(() => {
    say(id, said)
  }, [id, said])
  return (
    <>
      <header className="look-head">
        <p className="look-about">
          <span className="look-id">{id}</span>
          {project && <span className="issue-fact"><ProjectMark color={project.color} size={15} /><span><Words>{project.name}</Words></span></span>}
          {row.outside && <FromOutside />}
        </p>
        <h2><Title lines={3}>{title}</Title></h2>
        <p className="look-facts">
          <span className="issue-fact"><StatusMark kind={row.status_kind} size={16} silent /><span><Words>{statusOf(row, known)}</Words></span></span>
          <span className="issue-fact" role="img" aria-label={waits} title={waits}><Icon name="away" size={15} /><span>{waited(row.status_since, today)}</span></span>
          {priority > 0 && <span className="issue-fact"><PriorityMark level={priority} size={15} silent /><span>{priorityName(priority)}</span></span>}
          {labels.map((label) => <span key={label.id} className="issue-fact"><LabelDot color={label.color} /><span><Words>{labelName(label)}</Words></span></span>)}
          {due !== null && <span className="issue-fact"><Icon name="calendar" size={15} /><span>Due <Day on={due} /></span></span>}
          {flags.map((kind) => <Flag key={kind} kind={kind}><FlagWords kind={kind} row={row} /></Flag>)}
        </p>
      </header>
      {asks.map((ask) => <Asked key={ask.id} ask={ask} known={known} />)}
      <Who row={row} issue={issue} known={known} />
      {problem !== undefined && !issue && <p className="look-note"><Words>{problem}</Words></p>}
      {issue && (
        <>
          {issue.done_means.length > 0 && (
            <Part name="Done means" count={`${String(issue.done_means.filter(({ met_at }) => met_at !== null).length)} of ${String(issue.done_means.length)} shown to work`}>
              <Lines all={issue.done_means.map(({ id: line, text, met_at: met }) => (
                <li key={line}>
                  <StatusMark kind={met === null ? 'todo' : 'done'} name={met === null ? 'Not shown yet' : 'Shown to work'} />
                  <span><Words>{text}</Words></span>
                </li>
              ))} />
            </Part>
          )}
          {issue.description.trim() !== '' && (
            <section aria-label="Description">
              <Cut key={id}><Markdown text={issue.description} outside={issue.outside} /></Cut>
            </section>
          )}
          {subs.length > 0 && (
            <Part name="Sub-issues" count={`${String(subs.filter(({ open }) => !open).length)} of ${String(subs.length)} done`}>
              <Lines all={subs.map((sub) => (
                <li key={sub.issue}>
                  <StatusMark kind={sub.status_kind} name={sub.status} />
                  <span className="look-sub">{sub.issue}</span>
                  <span><Words>{sub.title}</Words></span>
                </li>
              ))} />
            </Part>
          )}
          {last && (
            <section className="look-said" aria-label="The last comment">
              <p className="look-who">
                <FaceOf name={last.author} known={known} size={22} />
                <strong><Words>{called(last.author)}</Words></strong>
                <span className="look-note"><Ago at={last.at} short /></span>
              </p>
              <Cut key={last.id}><Markdown text={last.body} outside={last.outside} /></Cut>
            </section>
          )}
        </>
      )}
    </>
  )
}

function FaceOf({ name, known, size }: { name: string; known: Known; size: number }) {
  return name === 'system' ? <OurPortrait size={size} silent /> : <Face name={name} known={known} size={size} />
}

/** What VoiceOver says once it is there. The row has said its title, its status and who has it. */
function lookSaid({ id, done_means: means }: IssueView, asks: readonly AskView[]): string {
  const [first] = asks
  const met = means.filter(({ met_at }) => met_at !== null).length
  return [
    `A look at ${id}.`,
    first && `${first.crew ?? 'An agent'} is asking: ${questionOf(first.question).asked}`,
    means.length > 0 && `Done means: ${String(met)} of ${String(means.length)} shown to work.`,
  ].filter(Boolean).join(' ')
}

/** An open question: what is asked, and which answers there are. It is answered on the page. */
function Asked({ ask, known }: { ask: AskView; known: Known }) {
  const who = ask.crew ?? 'An agent'
  const { asked, more } = questionOf(ask.question)
  const pick = ask.pick === null ? null : choiceOf(ask.pick).answer
  return (
    <section className="look-ask" aria-label={`${who} is asking`}>
      <p className="look-who">
        <FaceOf name={ask.crew ?? 'system'} known={known} size={22} />
        <strong><Words>{`${who} is asking`}</Words></strong>
        <span className="look-note"><Ago at={ask.reopened_at ?? ask.asked_at} short /></span>
      </p>
      <h3><Words>{asked}</Words></h3>
      {more !== '' && <Cut><Markdown text={more} /></Cut>}
      {ask.choices.length > 0 && (
        <ul>
          {ask.choices.map((choice) => {
            const { answer } = choiceOf(choice)
            return <li key={choice}><Words>{answer}</Words>{answer === pick && <span className="look-note"> <Words>{`${who}’s pick`}</Words></span>}</li>
          })}
        </ul>
      )}
    </section>
  )
}

/** Who has it, in the words of its page, and why it is stuck if it is. */
function Who({ row: { claim, status_kind: kind }, issue, known }: { row: IssueRow; issue: IssueView | undefined; known: Known }) {
  const did = issue && !claim && (kind === 'needs_check' || kind === 'done') ? finishedBy(issue) : undefined
  return (
    <div className="look-has">
      <p className="look-who">
        {claim ? <Face name={claim.crew} known={known} size={28} /> : did ? <FaceOf name={did.author} known={known} size={28} /> : <Icon name="nobody" size={24} color="mut" />}
        <strong>
          <Words>
            {claim ? `${whoName(claim.crew)} ${claim.kind === 'check' ? (claim.crew === OWNER ? 'are checking this' : 'is checking this') : claim.crew === OWNER ? 'have this' : 'has this'}`
            : did ? `${called(did.author)} did this`
            : 'Unclaimed'}
          </Words>
        </strong>
        {claim && <span className="look-note">for <Lasting since={claim.since} />, heard from <Ago at={claim.last_heard} short /></span>}
        {did && <span className="look-note"><Ago at={did.at} short /></span>}
      </p>
      {issue?.stuck != null && issue.stuck !== '' && (
        <div className="look-stuck">
          <FlagMark kind="stuck" size={18} />
          <Cut><Markdown text={quotedText(issue.stuck)} /></Cut>
        </div>
      )}
    </div>
  )
}

function Part({ name, count, children }: { name: string; count: string; children: ReactNode }) {
  return (
    <section aria-label={name}>
      <p className="look-part"><strong>{name}</strong><span className="look-note">{count}</span></p>
      {children}
    </section>
  )
}

function Lines({ all }: { all: readonly ReactNode[] }) {
  const others = all.length - LINES
  // One line more takes no more room than saying that there is one more.
  const shown = others > 1 ? all.slice(0, LINES) : all
  return (
    <ul className="look-lines">
      {shown}
      {others > 1 && <li className="look-note">and {others} more</li>}
    </ul>
  )
}

/** A text of which only the beginning shows, so that what stands below it is still in sight. It fades
    out where it goes on. */
function Cut({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [isCut, setCut] = useState(false)
  useLayoutEffect(() => {
    const around = box.current
    if (!around) return
    const measure = () => around.scrollHeight > around.clientHeight + 1
    setCut(measure())
    // A long text gets its format a moment later.
    let frame = 0
    const sizes = new ResizeObserver(() => {
      const cut = measure()
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => { setCut(cut) })
    })
    sizes.observe(around)
    if (around.firstElementChild) sizes.observe(around.firstElementChild)
    return () => {
      cancelAnimationFrame(frame)
      sizes.disconnect()
    }
  }, [])
  return <div ref={box} className="look-cut" data-cut={isCut || undefined}><div>{children}</div></div>
}
