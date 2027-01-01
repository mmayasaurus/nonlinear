import { useState, type ReactNode } from 'react'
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
  /** Opens the text of the issue to change it, and asks anew after that. */
  onAskAgain: () => void
  off?: string | undefined
}

const words = ['', 'One', 'Both', 'All three', 'All four', 'All five', 'All six', 'All seven', 'All eight', 'All nine', 'All ten']

/** How a vote on an estimate ended. It never says an average, and sets nothing by itself. */
export function VoteOver({ result, skipped = [], estimates, crew, onTake, onLeave, onAskAgain, off }: VoteOverProps) {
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
  const others = (said: readonly VoteSaid[]) => (
    <ul className="vote-others">
      {said.map(({ who, size }) => <li key={who}>{face(who, 20)}<span><Words>{whoName(who)}</Words> {who === OWNER ? 'say' : 'says'} <strong>{name(size)}</strong></span></li>)}
    </ul>
  )
  const without = skipped.length > 0 && (
    <ul className="vote-others">
      {skipped.map(({ who, why }) => <li key={who}>{face(who, 20)}<span><Words>{whoName(who)}</Words> can’t say{why.trim() === '' ? '.' : <>: <Words>{`“${why}”`}</Words></>}</span></li>)}
    </ul>
  )
  const around = (label: string, children: ReactNode) => <section ref={box} tabIndex={-1} data-vote-over aria-label={label} className="vote-over">{children}{without}</section>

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
    return around('Voting ended with too few votes', (
      <>
        <h2>{said.length === 0 ? 'No votes yet' : `Only ${number(said.length)} of ${number(of)} ${said.length === 1 ? 'has' : 'have'} voted`}</h2>
        {others(said)}
        <div className="vote-ways"><Button look="primary" off={off} onPress={onAskAgain}>Vote again</Button>{leave}</div>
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
      {rest.length > 0 && others(rest)}
      <div className="vote-again">
        <Button look="primary" off={off} onPress={onAskAgain}>Edit description and vote again</Button>
        <span className="plan-quiet">The first round is saved.</span>
      </div>
    </>
  ))
}
