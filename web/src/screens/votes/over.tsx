import { use, useId, useState, type ReactNode } from 'react'
import { When } from '../../parts/ago.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import { useGoesAway, useSentIt } from '../../parts/hanging.ts'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { number } from '../../parts/number.ts'
import { AllOff } from '../../parts/off.tsx'
import { Refused } from '../../parts/refused.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { sizeName } from '../estimates/scale.ts'
import { estimateButton } from '../estimates/size.tsx'
import { OWNER, whoName } from '../issues/words.tsx'
import type { Estimates } from '../../wire/Estimates.ts'
import type { EndedVote } from '../../wire/EndedVote.ts'
import type { VoteResult } from '../../wire/VoteResult.ts'
import type { VoteSaid } from '../../wire/VoteSaid.ts'
import type { VoteSkipped } from '../../wire/VoteSkipped.ts'
import './votes.css'

export interface VoteOverProps {
  result: VoteResult
  /** Who couldn't say. */
  skipped?: readonly VoteSkipped[]
  estimates: Estimates
  crew: readonly Pick<CrewView, 'name' | 'portrait'>[]
  /** Sets the estimate. Nothing does before this. It gives back what ends with the server's answer. */
  onTake: (size: number) => Promise<unknown>
  /** The estimate stays as it is, and this goes. */
  onLeave: () => Promise<unknown>
  /** Opens the text of the issue to change it, and asks anew after that. Without it nobody is left to ask. */
  onAskAgain: (() => void) | undefined
  /** The rounds before this one. */
  earlier?: ReactNode
  off?: string | undefined
}

const words = ['', 'One agent', 'Both', 'All three', 'All four', 'All five', 'All six', 'All seven', 'All eight', 'All nine', 'All ten']

/** How a vote on an estimate ended. It never says an average, and sets nothing by itself. */
export function VoteOver({ result, skipped = [], estimates, crew, onTake, onLeave, onAskAgain, earlier, off }: VoteOverProps) {
  const [going, setGoing] = useState<number | 'leave' | null>(null)
  const sentIt = useSentIt(going !== null)
  const box = useGoesAway<HTMLElement>(estimateButton, sentIt.isOwn)
  const [refused, setRefused] = useState<{ how: 'take' | 'leave'; why: string } | null>(null)
  const send = (how: number | 'leave', by: () => Promise<unknown>) => () => {
    if (going !== null) return
    setRefused(null)
    setGoing(how)
    sentIt.sent()
    const over = () => { setGoing(null) }
    Promise.resolve()
      .then(by)
      .then(() => {
        sentIt.taken()
        over()
      }, (wrong: unknown) => {
        setRefused({
          how: how === 'leave' ? 'leave' : 'take',
          why: wrong instanceof Error && wrong.message ? wrong.message : 'Couldn’t send.',
        })
        over()
      })
  }
  const name = (size: number) => sizeName(size, estimates)
  const take = (size: number, look: 'primary' | 'secondary') => <Button look={look} off={off} isPending={going === size} onPress={send(size, () => onTake(size))}>{`Set estimate to ${name(size)}`}</Button>
  const note = useId()
  const dismissal = 'Dismissing the results leaves the estimate unchanged.'
  const unavailable = off ?? use(AllOff)
  const leave = (
    <>
      <Button aria-describedby={note} off={unavailable === undefined ? undefined : `${dismissal} ${unavailable}`} isPending={going === 'leave'} onPress={send('leave', onLeave)}>Dismiss results</Button>
      <span id={note} className="plan-quiet">{dismissal}</span>
    </>
  )
  const no = <Refused what={refused?.how === 'take' ? 'Not set.' : 'That didn’t work.'}>{refused?.why}</Refused>
  const face = (who: string, size: number) => <Portrait key={who} name={whoName(who)} face={crew.find((one) => one.name === who)?.portrait} owner={who === OWNER} size={size} silent />
  const around = (label: string, children: ReactNode) => <section ref={box} tabIndex={-1} data-vote-over aria-label={label} className="vote-over">{children}<EachSaid said={[]} {...{ skipped, estimates, crew }} />{earlier}</section>

  if ('all_say' in result) {
    const { size, said } = result.all_say
    const first = said.find(({ why }) => why.trim() !== '')
    const rest = said.length - 1
    return around(said.length === 1 ? 'Voting ended with one estimate' : 'Voting ended in agreement', (
      <>
        <div className="vote-same">
          <span className="vote-big" aria-hidden="true">{name(size)}</span>
          <div>
            <h2>{words[said.length] ?? `All ${number(said.length)}`} voted for {name(size)}</h2>
            <span className="vote-faces">{said.map(({ who }) => face(who, 22))}</span>
          </div>
        </div>
        {first && (
          <div className="vote-why">
            <p><Words>{`“${first.why}”`}</Words></p>
            {/* The number is all that can be told to be the same. Whether their reasons are, nobody has compared. */}
            <p className="plan-quiet"><Words>{whoName(first.who)}</Words>.{rest > 0 && ` The other ${rest === 1 ? 'one' : rest === 2 ? 'two' : number(rest)} voted for ${name(size)}, too.`}</p>
          </div>
        )}
        <div className="vote-ways">{take(size, 'primary')}{leave}</div>
        {no}
      </>
    ))
  }
  if ('too_few' in result) {
    const { said, of } = result.too_few
    const voted = said.filter(({ who }) => who !== OWNER).length
    return around('Voting ended with too few estimates', (
      <>
        <h2>{said.length === 0 ? 'No one gave an estimate.' : voted === 0 ? 'No agent gave an estimate.' : `Only ${number(voted)} of ${number(of)} agents gave an estimate.`}</h2>
        <EachSaid {...{ said, estimates, crew }} />
        <div className="vote-ways">{onAskAgain && <Button look="primary" off={off} onPress={onAskAgain}>Start another vote…</Button>}{leave}</div>
        {no}
      </>
    ))
  }
  const { low, high, others: rest } = result.apart
  return around('Voting ended without agreement', (
    <>
      <h2>The estimates differ.</h2>
      <p className="vote-about">Compare the lowest and highest estimates and any reasons given.</p>
      <div className="vote-apart">
        {([[low, 'Lowest estimate'], [high, 'Highest estimate']] as const).map(([{ who, size, why }, what]) => (
          <section key={what} aria-label={what}>
            <div className="vote-same">
              <span className="vote-big" aria-hidden="true">{name(size)}</span>
              <div>
                <span className="plan-quiet">{what}<span className="unseen">: {name(size)}</span></span>
                <p className="vote-who">{face(who, 20)}<strong><Words>{whoName(who)}</Words></strong></p>
              </div>
            </div>
            <p className="vote-reason">{why.trim() === '' ? <span className="plan-quiet">No reason given.</span> : <Words>{`“${why}”`}</Words>}</p>
            {take(size, 'secondary')}
          </section>
        ))}
      </div>
      {no}
      <EachSaid said={rest} {...{ estimates, crew }} />
      <div className="vote-again">
        {onAskAgain && <Button look="primary" off={off} onPress={onAskAgain}>Edit description and restart voting…</Button>}
        {leave}
        <span className="plan-quiet">This round is saved.</span>
      </div>
    </>
  ))
}

type People = Pick<VoteOverProps, 'estimates' | 'crew'>

/** One line for each: what they said and why, or that they couldn't say. */
function EachSaid({ said, skipped = [], estimates, crew }: People & { said: readonly VoteSaid[]; skipped?: readonly VoteSkipped[] }) {
  if (said.length + skipped.length === 0) return null
  const line = (who: string, what: ReactNode, why: string) => (
    <li key={who}>
      <Portrait name={whoName(who)} face={crew.find((one) => one.name === who)?.portrait} owner={who === OWNER} size={20} silent />
      <span><Words>{whoName(who)}</Words> {what}{why.trim() !== '' && <>: <Words>{`“${why}”`}</Words></>}</span>
    </li>
  )
  return (
    <ul className="vote-others">
      {said.map(({ who, size, why }) => line(who, <>voted for <strong>{sizeName(size, estimates)}</strong></>, why))}
      {skipped.map(({ who, why }) => line(who, 'skipped the vote', why))}
    </ul>
  )
}

interface EarlierVotesProps extends People {
  /** Those that are here, the newest first. */
  rounds: readonly EndedVote[]
  /** How many there are. */
  all: number
  /** So many of them are wanted here. */
  onWant: (many: number) => void
  isLoading: boolean
  problem: string | undefined
  /** Only the heading shows until somebody presses it. */
  folds: boolean
}

/** The rounds that are over, but for one that stands above. */
export function EarlierVotes({ rounds, all, onWant, isLoading, problem, folds, ...people }: EarlierVotesProps) {
  const [isOpen, setIsOpen] = useState(!folds)
  if (all === 0) return null
  return (
    <div className="vote-earlier">
      <h3>{folds ? <Button look="text" aria-expanded={isOpen} onPress={() => { setIsOpen(!isOpen) }}>Earlier rounds</Button> : 'Earlier rounds'}</h3>
      {isOpen && <LongList label="Earlier rounds" rows={rounds} first={3} total={all} onMore={onWant} isLoading={isLoading} problem={problem}>
        {(shown) => shown.map(({ id, ended_at, result, skipped }) => (
          <section key={id} data-key={id} aria-label="Earlier round">
            <p className="plan-quiet"><When at={ended_at} form="at" /></p>
            {'too_few' in result && result.too_few.said.length === 0 && <p>No one gave an estimate.</p>}
            <EachSaid said={'all_say' in result ? result.all_say.said : 'apart' in result ? [result.apart.low, result.apart.high, ...result.apart.others] : result.too_few.said} skipped={skipped} {...people} />
          </section>
        ))}
      </LongList>}
    </div>
  )
}
