import { activeScreen } from '../../parts/panes/active.ts'
import { useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock, when } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { textOf, type Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useGoesAway, useSentIt } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { number } from '../../parts/number.ts'
import { Refused } from '../../parts/refused.tsx'
import { WhileHere } from '../../parts/while-here.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { sizeName } from '../estimates/scale.ts'
import { Steps, typedSize } from '../estimates/size.tsx'
import type { Estimates } from '../../wire/Estimates.ts'
import type { RunningVote } from '../../wire/RunningVote.ts'
import { sizeDraft, whyDraft } from './drafts.ts'
import './votes.css'

export interface VoteRunsProps {
  vote: RunningVote
  estimates: Estimates
  crew: readonly Pick<CrewView, 'name' | 'portrait'>[]
  /** The owner's own vote is a draft until the server has it. */
  writing: Pick<Drafting, 'drafts' | 'write' | 'putAway'>
  /** Both give back what ends with the server's answer. That to a vote says whether it was the last one. */
  onVote: (vote: number, size: number, why: string) => Promise<{ ended: boolean } | undefined>
  onEnd: (vote: number) => Promise<unknown>
  off?: string | undefined
}

/** A vote that runs. The owner votes too, and sees as little as everybody else until it is over. */
export function VoteRuns(props: VoteRunsProps) {
  // Another round begins anew.
  return <Inside key={props.vote.id} {...props} />
}

function Inside({ vote: { id, until, asked, mine }, estimates, crew, writing, onVote, onEnd, off }: VoteRunsProps) {
  const [going, setGoing] = useState<'vote' | 'end' | null>(null)
  const sentIt = useSentIt(going !== null)
  // It can end by itself while somebody chooses or writes here. What came of it has the focus then.
  const box = useGoesAway<HTMLElement>(() => activeScreen().querySelector<HTMLElement>('[data-vote-over]') ?? activeScreen().querySelector<HTMLElement>('[data-fact=estimate] button'), sentIt.isOwn)
  const [refused, setRefused] = useState<{ how: 'vote' | 'end'; why: string } | null>(null)
  const ends = useClock((now) => until === null ? 'No voting deadline.' : `Voting deadline: ${when(until, now, dayAt(until) === dayAt(now) ? 'time' : 'at')}.`)
  const voted = asked.filter(({ has_voted }) => has_voted).length
  const chosen = writing.drafts[sizeDraft(id)]?.text
  /** What was chosen here. Nothing is, before somebody does. */
  const size = chosen === undefined ? (mine?.size ?? null) : typedSize(chosen)
  const why = textOf(writing, whyDraft(id), mine?.why ?? '')
  const choose = (to: string) => {
    sentIt.typed()
    writing.write(sizeDraft(id), to)
  }
  const isSame = mine !== null && mine.size === size && mine.why === why
  const send = (how: 'vote' | 'end', by: () => Promise<{ ended: boolean } | undefined>, then?: () => void) => {
    if (going !== null) return
    setRefused(null)
    setGoing(how)
    sentIt.sent()
    const over = () => { setGoing(null) }
    Promise.resolve()
      .then(by)
      .then((said) => {
        if (how === 'end' || said?.ended) sentIt.taken()
        then?.()
        over()
      }, (wrong: unknown) => {
        setRefused({ how, why: wrong instanceof Error && wrong.message ? wrong.message : 'Couldn’t send.' })
        over()
      })
  }
  return (
    <section ref={box} tabIndex={-1} data-vote-runs aria-label="Vote on the estimate" className="vote">
      <h2>Vote on the estimate</h2>
      <p className="plan-quiet">{number(voted)} of {number(asked.length)} {asked.length === 1 ? 'agent has' : 'agents have'} responded. {ends}</p>
      <ul>
        {asked.map(({ crew: name, has_voted }) => (
          <li key={name}>
            <Portrait name={name} face={crew.find((one) => one.name === name)?.portrait} size={22} silent />
            <strong><Words>{name}</Words></strong>
            {has_voted
              ? <span className="vote-has"><Icon name="check" size={15} color="done" />Responded</span>
              : <span className="vote-has plan-quiet">Not yet</span>}
          </li>
        ))}
      </ul>
      <div className="vote-mine">
        <h3>Your estimate</h3>
        <WhileHere key={String(estimates.scale === 'any')} returnTo={() => box.current}>
          <Steps label="Your estimate" estimates={estimates} value={size} off={off} onChange={(to) => { choose(String(to)) }} typing={{ text: chosen ?? String(mine?.size ?? ''), onType: choose }} />
        </WhileHere>
        <Field label="Reason (optional)" hideLabel look="medium" placeholder="Reason (optional)" off={off} value={why} onChange={(text) => { sentIt.typed(); writing.write(whyDraft(id), text) }} />
        <div className="vote-ways">
          <Button
            look="primary"
            isDisabled={size === null}
            isPending={going === 'vote'}
            off={off ?? (isSame ? 'You’ve already submitted this vote. Choose another estimate or edit your reason.' : undefined)}
            onPress={() => {
              if (size === null) return
              send('vote', () => onVote(id, size, why), () => {
                writing.putAway(sizeDraft(id), chosen ?? String(size))
                writing.putAway(whyDraft(id), why)
              })
            }}
          >
            {size === null ? 'Vote' : `Vote ${sizeName(size, estimates)}`}
          </Button>
          <Button look="quiet" off={off} isPending={going === 'end'} onPress={() => { send('end', () => onEnd(id).then(() => undefined)) }}>End vote</Button>
        </div>
        <Refused what={refused?.how === 'end' ? 'Not ended.' : 'Not sent.'} isKept={refused?.how === 'vote' && why.trim() !== ''}>{refused?.why}</Refused>
      </div>
      <p className="vote-note plan-quiet">You can see who has responded, but their estimates stay hidden until voting ends.</p>
    </section>
  )
}
