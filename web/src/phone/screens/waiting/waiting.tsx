import { Icon } from '../../../icons/icon.tsx'
import { FromOutside } from '../../../icons/marks.tsx'
import { OurPortrait } from '../../../icons/portraits.tsx'
import { Lasting, useClock, When, when } from '../../../parts/ago.tsx'
import { Empty } from '../../../parts/empty.tsx'
import { Leads } from '../../../parts/link.tsx'
import { Words } from '../../../parts/long-words.tsx'
import { Title } from '../../../parts/title.tsx'
import { questionOf } from '../../../parts/question.tsx'
import { Lost, type LostProps } from '../../../screens/waiting/lost.tsx'
import { finished, noticeOf, sortWaiting, type WaitingThing } from '../../../screens/waiting/sort.ts'
import type { AskView } from '../../../wire/AskView.ts'
import type { IssueView } from '../../../wire/IssueView.ts'
import { waitsSaid, type Around, type Waits } from '../../around.ts'
import { Face, type Faces } from '../../parts/crew-face.tsx'
import { Goes } from '../../parts/goes.tsx'
import { Big } from '../../parts/press.tsx'
import { Groups, Place } from '../../parts/screen.tsx'
import './waiting.css'

export interface WaitingProps extends Pick<LostProps, 'knowsAll' | 'useAllDrafts' | 'write'> {
  around: Around
  /** Every question and notice that is open, or that an agent answered for the owner. */
  asks: readonly AskView[]
  /** The issues that need the owner's check. */
  checks: readonly IssueView[]
  crew: Faces
}

/** What waits here stands at its own thing, so no words are lost by it. */
const useNone = () => []

/** What was done about a thing and isn't on the Mac yet. */
export const waitsFor = (waits: readonly Waits[], key: string) => waits.find(({ thing }) => thing === key)

/** Everything that still needs the owner, in the order of the page: what "Go through all" goes
    through. What was answered here is on its way, whatever the Mac knows of it. */
export function toGoThrough({ asks, checks, waits }: Pick<WaitingProps, 'asks' | 'checks'> & { waits: readonly Waits[] }): WaitingThing[] {
  const { notice, question, check } = sortWaiting(asks, checks)
  return [...notice, ...question, ...check].filter(({ key }) => waitsFor(waits, key) === undefined)
}

/** "Waiting on you": what needs an answer or a check, and below it what is on its way. */
export function Waiting({ around, asks, checks, crew, knowsAll, useAllDrafts, write }: WaitingProps) {
  const sorted = sortWaiting(asks, checks)
  const isOnItsWay = ({ key }: WaitingThing) => waitsFor(around.waits, key) !== undefined
  const left = (some: readonly WaitingThing[]) => some.filter((one) => !isOnItsWay(one))
  const going = [...sorted.question, ...sorted.check, ...sorted.said].filter(isOnItsWay)
  const all = toGoThrough({ asks, checks, waits: around.waits })
  const groups = [
    { id: 'notice', name: 'From Nonlinear', things: left(sorted.notice) },
    { id: 'question', name: 'To answer', things: left(sorted.question) },
    { id: 'check', name: 'To check', things: left(sorted.check) },
    { id: 'said', name: 'Passed on for you', things: left(sorted.said) },
    { id: 'going', name: 'On its way', things: going },
  ].filter(({ things }) => things.length > 0)
  return (
    <Place
      name="Waiting on you"
      tab="waiting"
      around={around}
      isLowPlain
      low={all.length > 0 ? <Goes><Big look="yes" href={around.to.through}>{all.length === 1 ? 'Look at it' : `Go through all ${String(all.length)}`}</Big></Goes> : undefined}
    >
      {groups.length === 0 ? <NothingWaits /> : (
        <Groups className="rows" groups={groups.map(({ id, name, things }) => ({ id, name, rows: things.map((thing) => ({ key: thing.key, row: <Row thing={thing} around={around} crew={crew} /> })) }))} />
      )}
      <Lost {...{ asks, checks, knowsAll, useAllDrafts, write }} useUnsaved={useNone} />
    </Place>
  )
}

export function NothingWaits() {
  return (
    <div className="nothing-waits">
      <Empty icon="check" color="done" title="Nothing waits for you">
        When an agent has a question, or something needs your check, it stands here.
      </Empty>
    </div>
  )
}

function Row({ thing, around, crew }: { thing: WaitingThing; around: Around; crew: Faces }) {
  const waits = waitsFor(around.waits, thing.key)
  const [who, issue, what] = thing.kind === 'check'
    ? [finished(thing.issue).by, thing.issue.id, thing.issue.title]
    : [thing.ask.crew, thing.ask.issue, thing.ask.issue === null ? noticeOf(thing.ask.question).what : questionOf(thing.ask.question).asked]
  const from = who ?? (issue === null ? 'Nonlinear' : 'Somebody')
  return (
    <Leads href={around.to.thing(thing.key)} className="row row-top">
      {issue === null ? <OurPortrait size={40} silent /> : <Face name={from} crew={crew} size={40} />}
      <span className="row-words">
        <span className="row-first small">
          <span><Words>{issue === null ? from : `${from}, ${issue}`}</Words></span>
          <span className="row-when"><Since thing={thing} /></span>
        </span>
        <span className={waits ? 'row-what row-what-over' : 'row-what'}><Title lines={3}>{what}</Title></span>
        {thing.kind === 'check' && thing.issue.outside && <FromOutside />}
        {waits && (
          <>
            <span className="row-you"><Words>{`You: “${waits.says}”`}</Words></span>
            <OnItsWay waits={waits} around={around} />
          </>
        )}
      </span>
    </Leads>
  )
}

/** That something isn't on the Mac yet, at its own place. */
export function OnItsWay({ waits, around }: { waits: Waits; around: Around }) {
  const isNo = waits.refused !== undefined
  return (
    <span className={isNo ? 'on-its-way on-its-way-no' : 'on-its-way'}>
      <Icon name={isNo ? 'blocked' : 'away'} size={17} />
      <span><Words>{waitsSaid(waits, around.mac)}</Words></span>
    </span>
  )
}

/** For how long it has been waiting: "8 min". From yesterday on it is the day. */
function Since({ thing }: { thing: WaitingThing }) {
  const at = thing.kind === 'check' ? finished(thing.issue).at : (thing.ask.answered_at ?? thing.ask.asked_at)
  const isToday = useClock((now) => when(at, now, 'on') === 'today')
  return isToday ? <Lasting since={at} /> : <When at={at} />
}
