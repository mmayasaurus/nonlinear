import { useEffect, useRef, useState } from 'react'
import { Portrait } from '../../icons/portraits.tsx'
import { dayInWords } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import { later } from '../../parts/days.ts'
import { useNextLine } from '../../parts/lines.ts'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { number } from '../../parts/number.ts'
import { Refused } from '../../parts/refused.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Tick } from '../../parts/tick.tsx'
import { WhileHere } from '../../parts/while-here.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { VoteAsked, VoteUntil } from './asking.ts'
import './votes.css'

export interface AskVoteProps {
  crew: readonly Pick<CrewView, 'name' | 'portrait' | 'family'>[]
  /** Those that are ticked at first: on shift, and of different model families. */
  suggested: readonly string[]
  /** Like "2026-12-26": the day that it is for the whole workspace, and not that of the Mac. */
  today: string
  /** On so many issues at once. */
  issues: number
  /** It gives back what ends with the server's answer. */
  onAsk: (vote: VoteAsked) => Promise<unknown>
  onDone: () => void
  off?: string | undefined
}

type Until = 'hour' | 'today' | 'day' | 'other' | 'none'

/** Asks some of the crew how big an issue is, each apart from the others. */
export function AskVote({ crew, suggested, today, issues, onAsk, onDone, off }: AskVoteProps) {
  const [listed, setListed] = useState(suggested)
  const [ticked, setTicked] = useState(suggested)
  const [until, setUntil] = useState<Exclude<Until, 'other'>>('today')
  const [day, setDay] = useState(later(today, { days: 1 }))
  const [isPicking, setPicking] = useState(false)
  const [isGoing, setGoing] = useState(false)
  const [refused, setRefused] = useState<string>()
  const box = useRef<HTMLDivElement>(null)
  const times = useRef<HTMLDivElement>(null)
  // It takes the place of what was pressed to open it.
  useEffect(() => { box.current?.focus() }, [])
  const list = useNextLine()
  const rest = crew.filter(({ name }) => !listed.includes(name))
  // Whoever has left the crew since isn't in the list any more, so nobody could take the tick off.
  const who = ticked.filter((one) => crew.some(({ name }) => name === one))
  const of: Record<Exclude<Until, 'other'>, VoteUntil> = { hour: { hours: 1 }, today: { day: today }, day: { day }, none: null }
  const ask = () => {
    if (isGoing || who.length === 0) return
    setRefused(undefined)
    setGoing(true)
    Promise.resolve()
      .then(() => onAsk({ who, until: of[until] }))
      .then(onDone, (wrong: unknown) => {
        setRefused(wrong instanceof Error && wrong.message ? wrong.message : 'Couldn’t send.')
        setGoing(false)
      })
  }
  return (
    <div ref={box} tabIndex={-1} className="vote-ask">
      <h3>Who should vote?</h3>
      <LongList label="Agents to ask" rows={crew.filter(({ name }) => listed.includes(name))} chosen={({ name }) => who.includes(name)}>
        {(shown) => (
          <ul ref={list}>
            {shown.map(({ name, portrait, family }) => (
              <li key={name} data-key={name}>
                <Tick label={`Ask ${name} to vote`} hideLabel isSelected={who.includes(name)} onChange={(on) => { setTicked(on ? [...ticked, name] : ticked.filter((one) => one !== name)) }} />
                <Portrait name={name} face={portrait} size={22} silent />
                <strong><Words>{name}</Words></strong>
                <span className="plan-quiet"><Words>{family}</Words></span>
              </li>
            ))}
          </ul>
        )}
      </LongList>
      {rest.length > 0 && (
        <WhileHere returnTo={() => box.current}>{(back) => (
          <Menu label="Add agent…" returnTo={back} width={230} button={<Button look="quiet" size="small" icon="plus">Add agent…</Button>}>
            {rest.map(({ name, portrait, family }) => (
              <MenuItem key={name} text={name} icon={<Portrait name={name} face={portrait} size={20} silent />} right={family} onAction={() => { setListed([...listed, name]); setTicked([...ticked, name]) }}>
                <Words>{name}</Words>
              </MenuItem>
            ))}
          </Menu>
        )}</WhileHere>
      )}
      <h3>Voting deadline</h3>
      <div ref={times} className="vote-until">
        <Segments<Until>
          label="Voting deadline"
          choices={[{ id: 'hour', name: '1 hour' }, { id: 'today', name: 'Today' }, ...(until === 'day' ? [{ id: 'day', name: dayInWords(day, today, 'plain') } as const] : []), { id: 'other', name: 'Other…' }, { id: 'none', name: 'None' }]}
          value={until}
          onChange={(to) => {
            if (to === 'other') setPicking(true)
            else setUntil(to)
          }}
        />
        <DayPick
          label="Voting deadline"
          anchor={times}
          side="bottom start"
          isOpen={isPicking}
          onOpenChange={setPicking}
          today={today}
          value={until === 'day' ? day : null}
          onChange={(to) => {
            // A day that is over would end it at once.
            if (to === null) setUntil('none')
            else if (to > today) {
              setDay(to)
              setUntil('day')
            } else setUntil('today')
          }}
        />
      </div>
      <div className="vote-ask-foot">
        <span className="plan-quiet">You’re asking {number(who.length)} {who.length === 1 ? 'agent' : 'agents'} to estimate {number(issues)} {issues === 1 ? 'issue' : 'issues'}.</span>
        <Button look="primary" off={off} isPending={isGoing} isDisabled={who.length === 0} onPress={ask}>Start vote</Button>
      </div>
      <Refused what="Not asked.">{refused}</Refused>
    </div>
  )
}
