import { useEffect, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { dayInWords } from '../../parts/ago.tsx'
import { Button, IconButton, MayBeOff } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Switch } from '../../parts/tick.tsx'
import { WhileHere } from '../../parts/while-here.tsx'
import { OWNER, whoName } from '../issues/words.tsx'
import { useSending } from '../panes/sending.tsx'
import type { RepeatDraft, Repeating } from '../planning/made-of.ts'
import { TeamStep, type TeamStepProps } from '../team/step.tsx'
import { ComeBack, type ComeBackProps } from './come-back.tsx'
import { repeatWords } from './words.ts'
import './repeats.css'

export interface RepeatsProps extends TeamStepProps, Pick<ComeBackProps, 'crew' | 'today' | 'onLook' | 'off'> {
  /** In the order in which they were made. */
  repeats: readonly Repeating[]
  /** Those of the team that aren't in the trash. */
  templates: readonly { id: number; name: string }[]
  /** Each of these is kept once the server has it, and breaks with the server's sentence if that says no.
      `seen`: how it was when somebody began to change it. `null`: it is a new one. */
  onSave: (draft: RepeatDraft, seen: Repeating | null) => Promise<unknown>
  onTurn: (id: number, on: boolean) => Promise<unknown>
  onMakeNow: (id: number) => Promise<unknown>
  onTrash: (id: number) => Promise<unknown>
}

/** The issues of a team that come back by themselves. */
export function Repeats(props: RepeatsProps) {
  const { team, tabs, repeats, templates, crew, today, onLook, onSave, off } = props
  /** What the dialog is about. It stays while that fades away. `no`: how often it has opened. */
  const [asked, setAsked] = useState<{ seen: Repeating | null; no: number }>({ seen: null, no: 0 })
  const [isOpen, setOpen] = useState(false)
  const going = useRef(new Set<string>())
  const taken = useRef(new Set<string>())
  const list = useNextLine((key) => going.current.has(key) || taken.current.has(key))
  useEffect(() => {
    const shown = new Set(repeats.map(({ id }) => String(id)))
    for (const key of taken.current) if (!shown.has(key)) taken.current.delete(key)
  }, [repeats])
  const trash = (id: number) => {
    const key = String(id)
    taken.current.delete(key)
    going.current.add(key)
    return Promise.resolve()
      .then(() => props.onTrash(id))
      .then(() => {
        going.current.delete(key)
        taken.current.add(key)
      }, (wrong: unknown) => {
        going.current.delete(key)
        throw wrong
      })
  }
  const begin = (seen: Repeating | null) => {
    setAsked(({ no }) => ({ seen, no: no + 1 }))
    setOpen(true)
  }
  const { seen, no } = asked
  return (
    <TeamStep team={team} tabs={tabs} name="Recurring issues" width={820}>
      {repeats.length === 0 ? (
        <Empty title="Nothing comes back yet" icon="undo" actions={<WhileHere><Button off={off} onPress={() => { begin(null) }}>Add one</Button></WhileHere>}>
          Chores that nobody remembers can come by themselves. For example: try a backup out each month.
        </Empty>
      ) : (
        <>
          <p className="repeats-intro">These issues are made by themselves on their day. As long as the last one is still open, no new one is made.</p>
          <p className="repeats-head" aria-hidden="true">Comes next</p>
          <div className="repeats-box">
            <ul ref={list} aria-label="Recurring issues">
              {repeats.map((one) => <li key={one.id} data-key={one.id} className="repeat"><One {...props} onTrash={trash} one={one} onChange={() => { begin(one) }} /></li>)}
            </ul>
            <WhileHere><MayBeOff className="repeats-add" off={off} onPress={() => { begin(null) }}><Icon name="plus" size={16} />Add one</MayBeOff></WhileHere>
          </div>
          <p className="repeats-foot">If this Mac was off on that day, the issue is made as soon as it is on again, and only once.</p>
        </>
      )}
      {no > 0 && (
        <ComeBack
          key={no}
          what={{ templates }}
          first={seen ? { template: seen.template, repeat: seen.repeat, first_on: seen.first_on, due_after_days: seen.due_after_days, turns: seen.turns } : undefined}
          {...{ crew, today, onLook, off, isOpen }}
          onSave={(draft) => onSave(draft, seen)}
          onClose={() => { setOpen(false) }}
        />
      )}
    </TeamStep>
  )
}

function One({ one, crew, today, onTurn, onMakeNow, onTrash, onChange, off }: Omit<RepeatsProps, 'repeats'> & { one: Repeating; onChange: () => void }) {
  const { id, name, on, next_on, open, turns, is_template_in_trash: isGone } = one
  const { send, stateOf } = useSending()
  const [turned, setTurned] = useState(on)
  const turning = stateOf('turn')
  const isOn = turning.isSending ? turned : on
  const act = (key: string, what: () => Promise<unknown>) => () => {
    if (off !== undefined) return
    send(key, async () => { await what() })
  }
  const waits = isOn && open !== null
  return (
    <>
      <div className="repeat-words">
        <h3><Words>{name}</Words></h3>
        <p>{repeatWords(one.repeat)}</p>
        {isGone ? (
          <p className="repeat-why"><Icon name="trash" size={15} /><span>Its template is in the trash. Put it back, or choose another one.</span></p>
        ) : waits && (
          <p className="repeat-why"><Icon name="away" size={15} /><span>{open.id} has been open since {dayInWords(open.since, today, 'plain')}. The next one comes when it is done.</span></p>
        )}
        <Refused what="Not changed.">{turning.problem}</Refused>
        <Refused what="Not made.">{stateOf('make').problem}</Refused>
        <Refused what="It is still here.">{stateOf('trash').problem}</Refused>
      </div>
      {turns.length > 0 && (
        <span className="repeat-faces">
          <span className="unseen">{turns.length === 1 ? 'It always goes to ' : 'It goes to '}{listed(turns.map(whoOf))}{turns.length > 1 && ', one after the other'}</span>
          {turns.map((who) => <Portrait key={who} name={whoName(who)} face={crew.find((its) => its.name === who)?.portrait} owner={who === OWNER} size={22} silent />)}
        </span>
      )}
      <span className="repeat-day" data-next={(isOn && !waits && next_on !== null) || undefined}>
        {!isOn ? 'Stopped' : waits ? 'Waits' : next_on === null ? '' : <><span className="unseen">Comes next: </span>{dayInWords(next_on, today, 'day')}</>}
      </span>
      <Switch
        label={`${name} comes back`}
        off={off ?? (isGone && !isOn ? 'Its template is in the trash' : undefined)}
        isSelected={isOn}
        onChange={(to) => {
          if (off !== undefined) return
          setTurned(to)
          send('turn', async () => { await onTurn(id, to) }, undefined, true)
        }}
      >
        {''}
      </Switch>
      <Menu label={name} width={214} button={<IconButton icon="more" label={`More about ${name}`} size={28} iconSize={18} />}>
        <MenuItem icon="plus" off={off ?? (isGone ? 'Its template is in the trash' : undefined)} onAction={act('make', () => onMakeNow(id))}>Make one now</MenuItem>
        <MenuItem icon="write" off={off} onAction={onChange}>Change it…</MenuItem>
        <MenuRule />
        <MenuItem icon="trash" off={off} onAction={act('trash', () => onTrash(id))}>Put it in the trash</MenuItem>
      </Menu>
    </>
  )
}

const whoOf = (name: string) => (name === OWNER ? 'you' : name)
