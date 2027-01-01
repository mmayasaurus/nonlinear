import { useState, type ReactNode } from 'react'
import { When } from '../../parts/ago.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import { useGoesAway, useSentIt } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { number } from '../../parts/number.ts'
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

const words = ['', 'One', 'Both', 'All three', 'All four', 'All five', 'All six', 'All seven', 'All eight', 'All nine', 'All ten']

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
  const take = (size: number, look: 'primary' | 'secondary') => <Button look={look} off={off} isPending={going === size} onPress={send(size, () => onTake(size))}>{`Take ${name(size)}`}</Button>
  const leave = <Button off={off} isPending={going === 'leave'} onPress={send('leave', onLeave)}>Leave it open</Button>
  const no = <Refused what={refused?.how === 'take' ? 'Not set.' : 'That didn’t work.'}>{refused?.why}</Refused>
  const face = (who: string, size: number) => <Portrait key={who} name={whoName(who)} face={crew.find((one) => one.name === who)?.portrait} owner={who === OWNER} size={size} silent />
  const around = (label: string, children: ReactNode) => <section ref={box} tabIndex={-1} data-vote-over aria-label={label} className="vote-over">{children}<EachSaid said={[]} {...{ skipped, estimates, crew }} />{earlier}</section>

  if ('all_say' in result) {
    const { size, said } = result.all_say
    const first = said.find(({ why }) => why.trim() !== '')
    const rest = said.length - 1
    return around('Voting ended in agreement', (
      <>
        <div className="vote-same">
          <span className="vote-big" aria-hidden="true">{name(size)}</span>
          <div>
            <h2>{words[said.length] ?? `All ${number(said.length)}`} {said.length === 1 ? 'says' : 'say'} {name(size)}</h2>
            <span className="vote-faces">{said.map(({ who }) => face(who, 22))}</span>
          </div>
        </div>
        {first && (
          <div className="vote-why">
            <p><Words>{`“${first.why}”`}</Words></p>
            {/* The number is all that can be told to be the same. Whether their reasons are, nobody has compared. */}
            <p className="plan-quiet"><Words>{whoName(first.who)}</Words>.{rest > 0 && ` The other ${rest === 1 ? 'one says' : `${rest === 2 ? 'two' : number(rest)} say`} ${name(size)}, too.`}</p>
          </div>
        )}
        <div className="vote-ways">{take(size, 'primary')}{leave}</div>
        {no}
        <p className="vote-note plan-quiet">Your choice takes effect only when you confirm.</p>
      </>
    ))
  }
  if ('too_few' in result) {
    const { said, of } = result.too_few
    const voted = said.filter(({ who }) => who !== OWNER).length
    return around('Voting ended with too few votes', (
      <>
        <h2>{said.length === 0 ? 'Nobody voted' : voted === 0 ? 'No agent voted' : `Only ${number(voted)} of ${number(of)} ${voted === 1 ? 'has' : 'have'} voted`}</h2>
        <EachSaid {...{ said, estimates, crew }} />
        <div className="vote-ways">{onAskAgain && <Button look="primary" off={off} onPress={onAskAgain}>Vote again</Button>}{leave}</div>
        {no}
      </>
    ))
  }
  const { low, high, others: rest } = result.apart
  return around('Voting ended without agreement', (
    <>
      <h2>They don’t agree</h2>
      <p className="vote-about">The description may be unclear. Read both explanations first.</p>
      <div className="vote-apart">
        {([[low, 'The lowest'], [high, 'The highest']] as const).map(([{ who, size, why }, what]) => (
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
        {onAskAgain && <Button look="primary" off={off} onPress={onAskAgain}>Edit description and vote again</Button>}
        {leave}
        <span className="plan-quiet">The first round is saved.</span>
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
      {said.map(({ who, size, why }) => line(who, <>{who === OWNER ? 'say' : 'says'} <strong>{sizeName(size, estimates)}</strong></>, why))}
      {skipped.map(({ who, why }) => line(who, 'can’t say', why))}
    </ul>
  )
}

/** So many more rounds with one press. */
const MORE = 100

interface EarlierVotesProps extends People {
  /** Those that are here, the newest first. */
  rounds: readonly EndedVote[]
  /** How many there are. */
  all: number
  /** So many of them are wanted here. */
  onWant: (many: number) => void
}

/** The rounds before the one above. */
export function EarlierVotes({ rounds, all, onWant, ...people }: EarlierVotesProps) {
  const [many, setMany] = useState(0)
  const next = Math.min(MORE, all - Math.min(many, all))
  const show = (to: number) => {
    setMany(to)
    onWant(to)
  }
  if (all === 0) return null
  return (
    <div className="vote-earlier">
      {rounds.slice(0, many).map(({ id, ended_at, result, skipped }) => (
        <section key={id} aria-label="Earlier vote">
          <p className="plan-quiet"><When at={ended_at} form="at" /></p>
          {'too_few' in result && result.too_few.said.length === 0 && <p>Nobody voted</p>}
          <EachSaid said={'all_say' in result ? result.all_say.said : 'apart' in result ? [result.apart.low, result.apart.high, ...result.apart.others] : result.too_few.said} skipped={skipped} {...people} />
        </section>
      ))}
      <div className="vote-ways">
        {next > 0 && <Button look="quiet" size="small" onPress={() => { show(many + next) }}>{`Show ${number(next)} more ${next === 1 ? 'vote' : 'votes'}`}</Button>}
        {many > 0 && <Button look="quiet" size="small" onPress={() => { show(0) }}>Show fewer</Button>}
      </div>
    </div>
  )
}
