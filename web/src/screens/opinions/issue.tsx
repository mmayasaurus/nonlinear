import { Build } from './build.tsx'
import { useAskOpinions } from './asking.ts'
import { pageHref } from '../find/leads.ts'
import { roomHref } from '../rooms/words.ts'
import { chatHref } from '../chats/chat.tsx'
import { useId, useRef, useState, type RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock, when } from '../../parts/ago.tsx'
import { Button, MayBeOff } from '../../parts/button.tsx'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { number } from '../../parts/number.ts'
import { Refused } from '../../parts/refused.tsx'
import { useAnswer, useBasics, useDrafts, useLast, useNotNow, useSend } from '../../store/hooks.tsx'
import type { IssueView } from '../../wire/IssueView.ts'
import type { Opinion } from '../../wire/Opinion.ts'
import type { OpinionLine } from '../../wire/OpinionLine.ts'
import type { OpinionRound } from '../../wire/OpinionRound.ts'
import { scaleOf, sizeName } from '../estimates/scale.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { Say } from '../triage/answers.tsx'
import { WHY } from '../triage/sort.ts'
import { votersOf } from '../votes/asking.ts'
import './opinions.css'

export function useOpinions(issue: IssueView) {
  const { id } = issue
  const read = useAnswer({ opinions: { id, limit: 1 } }, { issues: [id], parts: ['teams', 'crew'] })
  const page = useLast(read.answer, id)
  const latest = page?.rounds[0]
  const [later, setLater] = useState<number>()
  const show = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const failed = read.problem && <Refused what="Couldn’t load the opinions.">{read.problem}</Refused>
  if (!page || !latest) return { request: page ? null : undefined, beside: failed }
  const waiting = latest.ended === null
  const source = page.source
  const from = source && ('page' in source ? pageHref(source.page)
    : 'chat' in source ? chatHref(source.chat.chat) + '&said=' + String(source.chat.said)
      : roomHref(source.room.room, source.room.post))
  return {
    request: latest,
    beside: <>{failed}{waiting && <Waiting value={latest} returnTo={() => heading.current} />}</>,
    opinions: <>
      {from && <Button look="text" icon="link" href={from}>{'page' in source ? 'Original page' : 'Original message'}</Button>}
      {!waiting && (later === latest.round
        ? <Button ref={show} look="quiet" onPress={() => {
          setLater(undefined)
          requestAnimationFrame(() => { heading.current?.focus() })
        }}>Show opinions</Button>
        : <Back heading={heading} key={latest.round} value={latest} issue={issue} />)}
      {page.total > 1 && <Earlier key={latest.round} issue={issue} total={page.total - 1} />}
    </>,
    opinionActions: !waiting && later !== latest.round && <Decide key={latest.round} issue={issue} value={latest} onLater={() => {
      setLater(latest.round)
      requestAnimationFrame(() => { show.current?.focus() })
    }} />,
  }
}

function Earlier({ total, issue }: { total: number; issue: IssueView }) {
  const [limit, setLimit] = useState(0)
  const open = limit > 0
  const { id } = issue
  const read = useAnswer(open ? { opinions: { id, limit, offset: 1 } } : undefined, { issues: [id], parts: ['teams', 'crew'] })
  const page = useLast(read.answer, id)
  return <div className="opinion-earlier">
    <Button look="quiet" aria-expanded={open} onPress={() => { setLimit(open ? 0 : 3) }}>
      {open ? 'Hide earlier opinions' : 'Show earlier opinions'} ({number(total)})
    </Button>
    {open && <LongList label="Earlier opinions" rows={page?.rounds ?? []} keyOf={(one) => one.round}
      first={3} step={10} total={total} onMore={setLimit} onFewer={() => { setLimit(3) }}
      isLoading={!read.answer && !read.problem} problem={read.problem}>
      {(shown) => shown.map((one) => <div key={one.round} data-key={one.round}><Back value={one} issue={issue} /></div>)}
    </LongList>}
  </div>
}

function Waiting({ value: { round, until, asked, second }, returnTo }: { value: OpinionRound; returnTo: ReturnTo }) {
  const { crew } = useBasics()
  const off = useNotNow()
  const { send, isSaving, refused } = useSend()
  const sentIt = useSentIt(isSaving)
  const box = useGoesAway<HTMLElement>(returnTo, sentIt.isOwn)
  const ends = useClock((now) => until === null ? '' : when(until, now, 'at'))
  const count = asked.filter((one) => one.has_voted).length
  return <section ref={box} className="vote opinion-wait" aria-label="Opinions">
    <h2>Opinions{second && ' · Second round'}</h2>
    <p className="plan-quiet" role="status">{number(count)} of {number(asked.length)} answered</p>
    <LongList label="Asked for opinions" rows={asked} keyOf={(one) => one.crew}>
      {(shown) => <ul>{shown.map(({ crew: name, has_voted, received }) => {
        const agent = crew.find((one) => one.name === name)
        return <li key={name} data-key={name}>
          <Portrait name={name} face={agent?.portrait} size={22} silent />
          <strong><Words>{name}</Words></strong>
          <span className="vote-has plan-quiet">{has_voted ? <><Icon name="check" size={15} color="done" />Answered</> : received ? 'Has the request' : agent?.on_shift ? 'On shift' : 'Waiting'}</span>
        </li>
      })}</ul>}
    </LongList>
    <p className="vote-mine plan-quiet">Answers stay private until the round ends. It ends when everyone answers{ends && `, ${ends},`} or when you end it.</p>
    <Button look="quiet" off={off} isPending={isSaving} onPress={() => {
      sentIt.sent()
      send({ owner: { end_opinions: { round } } }, sentIt.taken)
    }}>End round</Button>
    <Refused what="Couldn’t end the round.">{refused}</Refused>
  </section>
}

const advice = { do_it: 'Do it', do_it_but: 'Do it, but…', dont: 'Don’t' }
const order = ['do_it', 'do_it_but', 'dont'] as const

function Reasons({ answer }: { answer: Opinion }) {
  return <div className="opinion-words">
    <Markdown text={answer.why} />
    <strong>Approach</strong>
    <ol>{answer.steps.map((step, index) => <li key={index}><Markdown text={step} /></li>)}</ol>
    <strong>Biggest risk</strong>
    <Markdown text={answer.risk} />
    {answer.read.length > 0 && <div className="plan-quiet">Sources · {answer.read.map((text, i) => <Markdown key={i} text={text} />)}</div>}
  </div>
}

function Back({ value, issue, heading }: { value: OpinionRound; issue: IssueView; heading?: RefObject<HTMLHeadingElement | null> }) {
  const { round, summary, writer, opinions } = value
  const basics = useBasics()
  const estimates = scaleOf(basics, issue.team)
  const size = (n: number) => estimates ? sizeName(n, estimates) : number(n)
  const off = useNotNow()
  const { send, isSaving, refused } = useSend()
  const writers = votersOf(basics.crew, issue.team).filter(({ id }) => opinions.every((one) => one.crew !== id))
  const tally = { do_it: 0, do_it_but: 0, dont: 0 }
  for (const { answer } of opinions) tally[answer.advice]++
  const count = (choice: Opinion['advice']) => tally[choice]
  const counts = order.filter(count).map((key) => number(count(key)) + ' ' + advice[key].toLowerCase()).join(', ')
  const sorted = [...opinions].sort(({ answer: a }, { answer: b }) =>
    count(a.advice) - count(b.advice) || order.indexOf(b.advice) - order.indexOf(a.advice))
  const [open, setOpen] = useState(() => sorted.slice(0, 1).map((one) => one.crew))
  const panel = useRef<HTMLElement>(null)
  const face = (name: string) => <Portrait name={name} face={basics.crew.find((one) => one.name === name)?.portrait} size={20} silent />
  const prefix = useId()
  const lines = (title: string, rows: OpinionLine[]) => rows.length > 0 && <div>
    <h3><Words>{title}</Words></h3>
    {rows.map(({ text, by }, i) => {
      const label = prefix + title.replaceAll(' ', '-') + String(i)
      return <div key={i} className="opinion-line">
        <div id={label}><Markdown text={text} /></div>
        <MayBeOff aria-labelledby={label} onPress={() => {
          setOpen(by)
          requestAnimationFrame(() => {
            panel.current?.querySelector<HTMLElement>('.opinion-heading[aria-expanded=true]')?.focus()
          })
        }}>
          {opinions.filter((one) => by.includes(one.crew)).map(({ name }) => <span key={name} role="img" aria-label={name}>{face(name)}</span>)}
        </MayBeOff>
      </div>
    })}
  </div>
  return <section className="opinions" aria-label="Opinions" ref={panel}>
    <div className="opinion-title">
      <h2 ref={heading} tabIndex={-1}>Opinions</h2><span className="plan-quiet">{counts}</span>
      {summary && writer && <span className="plan-quiet">{face(writer)} Summary by <Words>{writer}</Words></span>}
    </div>
    {value.options.question && value.options.question !== issue.description && <Markdown text={value.options.question} outside={issue.outside} />}
    {summary ? <>
      {lines('Where they agree', summary.agree)}
      {lines('Where they differ', summary.differ)}
      {lines('Only you can decide', summary.questions)}
    </> : opinions.length === 0 ? <p>Nobody answered.</p> : <div>
      {value.writer_unavailable && <p>The chosen agent can no longer write this summary.</p>}
      {writer && <p>Waiting for a summary from <Words>{writer}</Words>.</p>}
      {writers.length > 0 ? <Menu label="Who writes the summary" button={<Button off={off} isPending={isSaving}>Choose summary writer…</Button>}>
        {writers.map(({ name }) => <MenuItem key={name} text={name} onAction={() => { send({ owner: { choose_summary_writer: { round, name } } }) }}><Words>{name}</Words></MenuItem>)}
      </Menu> : <p className="plan-quiet">Only a team member who didn’t give an opinion can write the summary.</p>}
      <Refused what="Couldn’t ask for a summary.">{refused}</Refused>
    </div>}
    <LongList label="Opinions" rows={sorted} keyOf={(one) => one.crew} chosen={(one) => open.includes(one.crew)}>
      {(shown) => shown.map(({ crew, name, answer, original }) => <div className="opinion-answer" key={crew} data-key={crew}>
        <MayBeOff className="opinion-heading" aria-expanded={open.includes(crew)} onPress={() => {
          setOpen(open.includes(crew) ? open.filter((id) => id !== crew) : [...open, crew])
        }}>
          <Icon name="chevron" size={14} color="mut" />{face(name)}<strong><Words>{name}</Words></strong>
          {advice[answer.advice]}<span>{size(answer.size)}</span>
        </MayBeOff>
        {open.includes(crew) && <>
          {original && original.advice !== answer.advice && <p className="plan-quiet">Changed from “{advice[original.advice]}” in the second round.</p>}
          <Reasons answer={answer} />
          {original && <><h3>First answer · {advice[original.advice]} · {size(original.size)}</h3><Reasons answer={original} /></>}
        </>}
      </div>)}
    </LongList>
  </section>
}

function Decide({ issue, value, onLater }: { issue: IssueView; value: OpinionRound; onLater: () => void }) {
  const { id, status_kind } = issue
  const ask = useAskOpinions()
  const writing = useDrafts(id)
  const undoing = useUndoing()
  const { send, isSaving, refused, changed, forget } = useSend(undoing.sent)
  const off = useNotNow()
  const [preview, show] = useState(false)
  const [decline, setDecline] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  return <div className="opinion-actions">
    {value.opinions.length > 0 && !value.built && <Button look="primary" off={off} onPress={() => { show(true) }}>Create a plan…</Button>}
    {preview && <Build issue={issue} value={value} close={() => { show(false) }} />}
    {ask && <Button off={off} onPress={() => { ask({ id, again: value }) }}>Ask again…</Button>}
    <Button look="quiet" onPress={onLater}>Not now</Button>
    {status_kind === 'triage' && <Say isOpen={decline} title={`Why not ${id}?`} field="Why not"
      changed={changed} refusal={<Refused what="Couldn’t decline the issue." isKept>{refused}</Refused>}
      onOpenChange={(open) => {
        if (!open) forget()
        setDecline(open)
      }}
      name={WHY} writing={writing} off={off} isSaving={isSaving} returnTo={() => button.current} act="Decline"
      hint="The reason stays on the issue." button={<Button ref={button} look="quiet" off={off}>Decline</Button>}
      onSay={(why, then) => send({ judge: { ids: [id], verdict: { decline: { why } } } }, (events) => {
        then()
        setDecline(false)
        if (events?.length) undoing.changed('Triage updated.', events, [id])
      })} />}
  </div>
}
