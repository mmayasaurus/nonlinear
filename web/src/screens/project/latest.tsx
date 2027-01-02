import { useState, type Ref, type RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Ago, dayInWords, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { useGoesAway } from '../../parts/hanging.ts'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { number } from '../../parts/number.ts'
import { Opens } from '../../parts/numbers.tsx'
import { Refused } from '../../parts/refused.tsx'
import { WhileHere } from '../../parts/while-here.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { useRestsForNewWords } from '../crew/rests.ts'
import { OWNER, whoName } from '../issues/words.tsx'
import type { Facts, PlannedProject, ProjectUpdate, UpdateDraft, UpdateVersion } from '../planning/made-of.ts'
import { HealthWord, SaidBy, type OnShowIssues } from '../planning/pieces.tsx'
import { capital, counted, lateSteps, lateWords, range } from '../planning/words.ts'
import type { WrittenUpdate } from './updates.tsx'

/** Gives the versions of an update that are older than that one, the newest first. */
export type OnVersions = (update: number, before: number) => Promise<readonly UpdateVersion[]>

interface UpdateProps {
  today: string
  isPlanned: boolean
  update: ProjectUpdate | null
  crew: readonly CrewView[]
  onShowIssues: OnShowIssues
  onVersions?: OnVersions | undefined
  onWrite: () => void
  off: string | undefined
}

/** The three parts never mix: what somebody said about it, the words, and what was counted. */
export function Update({ ref, today, isPlanned, update, crew, onShowIssues, onVersions, onWrite, off }: UpdateProps & { ref?: Ref<HTMLElement> }) {
  return (
    <section ref={ref} tabIndex={-1} aria-label="Latest update" className="update">
      <div className="update-head"><h2>Latest update</h2>{update && <span className="plan-quiet"><When at={update.at} form="day" /></span>}</div>
      {update
        ? <Said update={update} {...{ today, crew, onShowIssues, onVersions }} />
        : <p className="plan-quiet">No updates yet. {isPlanned ? 'Describe what you plan to do.' : 'Describe how the project is going.'} Nonlinear adds the issue counts.</p>}
      {/* One button for both, so that it keeps the focus. */}
      <WhileHere returnTo={(section) => section}>
        <Button off={off} onPress={onWrite}>Write update…</Button>
      </WhileHere>
    </section>
  )
}

/** One that is out, with all that belongs to it. */
export function Said({ today, update, crew, onShowIssues, onVersions }: Omit<UpdateProps, 'update' | 'isPlanned' | 'onWrite' | 'off'> & { update: ProjectUpdate }) {
  const { health, text, facts, late_steps: late = [], drafted_by, published_by } = update
  const isOwn = drafted_by === published_by
  const who = isOwn ? `Written by ${inside(drafted_by)}` : `Written by ${inside(drafted_by)}, published by ${inside(published_by)}`
  const days = range(dayAt(facts.from), dayAt(facts.to), today)
  return (
    <>
      <p><HealthWord health={health} size={17} />{Boolean(update.previous?.length) && ' · Edited'}</p>
      {update.previous?.length ? <EarlierVersions key={update.revision} update={update} first={update.previous} onVersions={onVersions} /> : null}
      {health === 'on_track' && late.map((step) => (
        <p key={step.id} className="update-late">
          <Icon name="calendar" size={17} color="prog" />
          <span>The milestone <strong><Words>{step.name}</Words></strong> {lateWords(step, today, 'date')}</span>
        </p>
      ))}
      <div className="update-text"><Markdown text={text} /></div>
      <p className="update-who plan-quiet">
        <Portrait name={whoName(drafted_by)} face={crew.find(({ name }) => name === drafted_by)?.portrait} owner={drafted_by === OWNER} size={20} silent />
        <span><Words>{who}</Words></span>
      </p>
      <Counts facts={facts} days={days} onShowIssues={onShowIssues} />
    </>
  )
}

/** Nothing of them is drawn while they are folded. */
function EarlierVersions({ update: { id, versions }, first, onVersions }: { update: ProjectUpdate; first: readonly UpdateVersion[]; onVersions: OnVersions | undefined }) {
  const [isOpen, setOpen] = useState(false)
  const [rows, setRows] = useState(first)
  const [isLoading, setLoading] = useState(false)
  const [problem, setProblem] = useState<string>()
  const total = onVersions ? versions ?? first.length : first.length
  const load = async (count: number) => {
    if (!onVersions || isLoading) return
    setLoading(true)
    setProblem(undefined)
    const all = [...rows]
    try {
      while (all.length < Math.min(count, total)) {
        const last = all.at(-1)
        const more = last ? await onVersions(id, last.id) : []
        if (more.length === 0) break
        all.push(...more)
      }
    } catch (why) {
      setProblem(why instanceof Error && why.message ? why.message : 'Couldn’t load earlier versions. Try again.')
    }
    setRows(all)
    setLoading(false)
  }
  return (
    <details onToggle={({ currentTarget }) => { setOpen(currentTarget.open) }}>
      <summary>Earlier versions</summary>
      {isOpen && (
        <LongList label="Earlier versions" rows={rows} step={20} total={total} isLoading={isLoading} problem={problem}
          onMore={total > rows.length ? (count) => { load(count).catch(() => { /* The list says what went wrong. */ }) } : undefined}>
          {(shown) => shown.map((old) => (
            <div key={old.id} data-key={old.id} className="update-text">
              <HealthWord health={old.health} />
              <Markdown text={old.text} />
            </div>
          ))}
        </LongList>
      )}
    </details>
  )
}

function Counts({ facts, days, onShowIssues }: { facts: Facts; days: string; onShowIssues: OnShowIssues }) {
  return (
    <div className="update-counted">
      <h3>Counted by Nonlinear, {days}</h3>
      <ul>
        {counted(facts).map(({ issues, what }) => (
          <li key={what}>
            {issues.length === 0 ? <><strong>0</strong> {what}</> : (
              <Opens label={`${number(issues.length)} ${what}, ${days}: show the issues`} onPress={() => { onShowIssues(issues, `${capital(what)}, ${days}`) }}><strong>{number(issues.length)}</strong> {what}</Opens>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

interface DraftWaitsProps {
  ref?: Ref<HTMLElement>
  draft: UpdateDraft
  /** What was counted since the last update. It goes along. */
  since: Facts
  lastDay: ProjectUpdate | null
  planned: PlannedProject
  today: string
  crew: readonly CrewView[]
  /** The owner has begun to change its words. Then they go on there, and nothing is published from here. */
  isBegun: boolean
  /** It was sent before somebody looked at something else and came back. */
  isOnItsWay: boolean
  onPublish: (update: WrittenUpdate) => Promise<unknown>
  onWrite: () => void
  onShowIssues: OnShowIssues
  roomHref?: string | undefined
  off: string | undefined
}

/** An update that somebody has written, and that only the owner can publish. */
export function DraftWaits({ ref, draft, since, lastDay, planned, today, crew, isBegun, isOnItsWay, onPublish, onWrite, onShowIssues, roomHref, off }: DraftWaitsProps) {
  const { id, health, text, drafted_by, at, done_since: { length: more } } = draft
  const [isSending, setGoing] = useState(false)
  const isGoing = isSending || isOnItsWay
  const [refused, setRefused] = useState<string>()
  // Somebody can write it anew while it is read here. Then the same button would publish what nobody has read.
  const { begins, isStill } = useRestsForNewWords(String(id))
  const publish = () => {
    if (health === null || isGoing || !isStill()) return
    setGoing(true)
    setRefused(undefined)
    onPublish({ draft: id, health, text }).then(() => { setGoing(false) }, (why: unknown) => {
      setGoing(false)
      setRefused(why instanceof Error && why.message ? why.message : 'Couldn’t send.')
    })
  }
  return (
    <section ref={ref} tabIndex={-1} aria-label="Unpublished update" className="update update-draft">
      <div className="update-head"><h2><span className="step-now">Draft</span> Awaiting publication</h2><span className="plan-quiet"><Ago at={at} /></span></div>
      {health !== null && <p><HealthWord health={health} size={17} /></p>}
      {health === 'on_track' && lateSteps(planned.steps, today).map((one) => (
        <p key={one.id} className="update-late">
          <Icon name="calendar" size={17} color="prog" />
          <span>The milestone <strong><Words>{one.name}</Words></strong> {lateWords(one, today)}</span>
        </p>
      ))}
      <div className="update-text"><Markdown text={text} /></div>
      <p className="update-who plan-quiet">
        <Portrait name={whoName(drafted_by)} face={crew.find(({ name }) => name === drafted_by)?.portrait} owner={drafted_by === OWNER} size={20} silent />
        <span><Words>{`Drafted by ${inside(drafted_by)}`}</Words>{more > 0 && ` · ${number(more)} more ${more === 1 ? 'issue' : 'issues'} completed since then`}</span>
      </p>
      <Counts facts={since} days={lastDay === null ? 'since the project began' : `since ${dayInWords(dayAt(lastDay.at), today, 'plain')}`} onShowIssues={onShowIssues} />
      <div className="update-ways">
        {!isBegun && <Button look="primary" off={off} isPending={isGoing} isDisabled={health === null} onPressStart={begins} onPress={publish}>Publish</Button>}
        <Button off={off} onPress={onWrite}>{isBegun ? 'Continue editing' : 'Edit draft…'}</Button>
        {roomHref !== undefined && <Button look="quiet" icon="rooms" href={roomHref}>Open project room</Button>}
      </div>
      <Refused what="Not published.">{refused}</Refused>
    </section>
  )
}

/** Inside a sentence the owner is "you". */
const inside = (name: string) => (name === OWNER ? 'you' : name)

interface InShortProps {
  update: ProjectUpdate | null
  /** One that waits to be published. Then that is what the page shows, and not the last one. */
  draft: UpdateDraft | undefined
  whole: RefObject<HTMLElement | null>
}

/** In a small window: one line above the milestones. All of it stands further down. */
export function UpdateInShort({ update, draft, whole }: InShortProps) {
  // In a wider window it goes, and all of it stands beside the milestones.
  const box = useGoesAway<HTMLElement>(() => whole.current)
  return (
    <section ref={box} aria-label={draft ? 'Draft update summary' : 'Latest update summary'} className="update-short">
      {draft
        ? <><span className="step-now">Draft</span><span className="plan-quiet">Awaiting publication</span></>
        : update && <><HealthWord health={update.health} size={15} /><SaidBy said={{ health: update.health, by: update.published_by, at: update.at }} /></>}
      <Button onPress={() => { whole.current?.focus() }}>{draft ? 'Read the draft' : 'Read the update'}</Button>
    </section>
  )
}
