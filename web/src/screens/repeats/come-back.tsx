import { activeScreen } from '../../parts/panes/active.ts'
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { dayInWords } from '../../parts/ago.tsx'
import { Boxes } from '../../parts/boxes.tsx'
import { Button } from '../../parts/button.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { useSentIt } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule, MenuSection } from '../../parts/menu.tsx'
import { Picker, type PickerChoice } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Segments } from '../../parts/segments.tsx'
import { weekdayOf } from '../../parts/typed-day.ts'
import { WhileHere } from '../../parts/while-here.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { useRestsForNewWords } from '../crew/rests.ts'
import { OWNER, whoName } from '../issues/words.tsx'
import { MoreOptions } from '../team/step.tsx'
import { useSending } from '../panes/sending.tsx'
import { useStillSays } from '../panes/still-says.ts'
import type { Every, Repeat, RepeatDraft } from '../planning/made-of.ts'
import { ordinal, shortOrdinal, weekdayName } from '../planning/words.ts'
import { beginOn, dueAfter, everyFrom, timeWords, turnWords, typedTimes, unitOf, usualRepeat, type Unit } from './words.ts'
import './repeats.css'

export interface ScheduleDraft {
  draft: RepeatDraft
  who: Who
  wait: boolean
}

export interface ComeBackProps {
  /** What comes back: an issue that is there already, by its title, or one of the team's templates. */
  what: { issue: string } | { templates: readonly { id: number; name: string }[] }
  /** How it is now. Without it, it is a new one. */
  first?: RepeatDraft | undefined
  crew: readonly Pick<CrewView, 'name' | 'portrait'>[]
  /** Like "2026-12-26": the day that it is for the whole workspace, and not that of the Mac. */
  today: string
  /** The days of the next three. The page has no calendar of its own that could say something else. */
  onLook?: (repeat: Repeat, first_on: string) => Promise<readonly string[]>
  /** It is kept once the server has it, and breaks with the server's sentence if that says no. */
  onSave: (draft: RepeatDraft, wait: boolean) => Promise<unknown>
  schedule?: {
    wait: boolean
    saving?: boolean
    editing: ScheduleDraft | undefined
    onChange: (next: ScheduleDraft) => void
    conflict: string
    preview: (id: number) => ReactNode
  }
  onClose: () => void
  isOpen: boolean
  off?: string | undefined
}

/** Lets an issue come back on certain days. */
export function ComeBack({ schedule, what, first, crew, today, onLook, onSave, onClose, isOpen, off }: ComeBackProps) {
  const unchanged = (): ScheduleDraft => {
    const draft = first ?? usualRepeat(today)
    return { draft, wait: schedule?.wait ?? false, who: draft.turns.length === 0 ? 'free' : draft.turns.length === 1 ? 'same' : 'turns' }
  }
  const [local, setLocal] = useState(unchanged)
  // Until somebody changes something here, a schedule shows what is saved now, also by another window.
  const { draft, wait, who } = schedule ? schedule.editing ?? unchanged() : local
  const { begins, isStill } = useRestsForNewWords(schedule?.conflict ?? '')
  /** Fields for a number, with something in them that is none. */
  const [odd, setOdd] = useState<readonly string[]>([])
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('save')
  const sent = useSentIt(isSending)
  const stillHere = useStillSays(String(isOpen))
  const write = (more: Partial<ScheduleDraft>) => {
    sent.typed()
    if (schedule) schedule.onChange({ draft, wait, who, ...more })
    else setLocal((now) => ({ ...now, ...more }))
  }
  const change = (more: Partial<RepeatDraft>) => { write({ draft: { ...draft, ...more } }) }
  const setRepeat = (more: Partial<Repeat>) => { change({ repeat: { ...draft.repeat, ...more } }) }
  const isOdd = (name: string) => (is: boolean) => {
    // An unfinished number is still being typed, but hasn't reached write yet.
    if (is) sent.typed()
    setOdd((all) => (is ? [...all.filter((one) => one !== name), name] : all.filter((one) => one !== name)))
  }
  const turns = who === 'free' ? [] : who === 'same' ? draft.turns.slice(0, 1) : draft.turns
  const { every } = draft.repeat
  const missing =
    'templates' in what && !what.templates.some(({ id }) => id === draft.template) ? 'Choose an issue template.'
    : odd.length > 0 ? 'Enter whole numbers within the allowed range.'
    : typeof every !== 'string' && 'week' in every && every.week.length === 0 ? 'Choose at least one day of the week.'
    : who !== 'free' && turns.length === 0 ? 'Choose an assignee.'
    : null
  const save = () => {
    if (missing !== null || off !== undefined || schedule?.saving) return
    sent.sent()
    send('save', async () => { await onSave({ ...draft, turns }, wait) }, () => {
      sent.taken()
      if (stillHere() && sent.isOwn()) onClose()
    })
  }
  const start = (
    <Line name="Start date">
      <DayPick
        label="Start date"
        side="bottom start"
        today={today}
        value={draft.first_on}
        // It always begins on some day.
        onChange={(day) => { if (day !== null) write({ draft: beginOn(draft, day) }) }}
        button={<Button size="snug" icon="calendar" off={off}><span className="unseen">Start date: </span>{dayInWords(draft.first_on, today, 'plain')}<Opens /></Button>}
      />
    </Line>
  )
  const time = <TimePick value={draft.repeat.at} off={off} onChange={(at) => { setRepeat({ at }) }} />
  const choices = (
    <div className="repeat-form">
      {'templates' in what && (
        <Line name="Template">
          <Picker label="Template" none="Choose one" caret off={off} width={300} choices={what.templates} value={draft.template} onChange={(template) => { change({ template }) }} />
        </Line>
      )}
      <Line name="Every">
        {onLook ? <EveryPick {...{ draft, off }} onRepeat={setRepeat} onOdd={isOdd('each')} /> : <>
          <Picker off={off} label="Repeat every" none="" caret value={unitOf(every)} choices={(['day', 'week', 'month'] as const).map((id) => ({ id, name: id }))}
            onChange={(unit) => { if (unit !== unitOf(every)) setRepeat({ every: everyFrom(unit, draft.first_on) }) }} />
          {typeof every === 'object' && 'week' in every && <div className="repeat-days">
            <Boxes several label="Days of the week" off={off} choices={boxes} value={every.week.map(String)} onChange={(days) => { setRepeat({ every: { week: days.map(Number) } }) }} />
          </div>}
          {typeof every === 'object' && 'month_day' in every && <Picker label="Day of month" none="" caret off={off} choices={dates} value={every.month_day} onChange={(month_day) => { setRepeat({ every: { month_day } }) }} />}
        </>}
        {schedule && <span className="automation-at">at {time}</span>}
      </Line>
      {!schedule && <Line name="At">{time}</Line>}
      {onLook && start}
      {(onLook || schedule) && <>
        <Line name="Due date"><DuePick segments={!!schedule} value={draft.due_after_days} off={off} onChange={(due_after_days) => { change({ due_after_days }) }} onOdd={isOdd('due')} /></Line>
        <Line name="Assignment">
          <WhoPick useTemplate={!!schedule} {...{ who, crew, off }} turns={draft.turns} onWho={(next) => { write({ who: next }) }} onTurns={(now) => { change({ turns: now }) }} />
        </Line>
      </>}
      {schedule && <Line name="If still open">
        <Segments label="If the previous issue is still open" off={off} value={wait ? 'wait' : 'file'}
          choices={[{ id: 'wait', name: 'Wait until it closes' }, { id: 'file', name: 'Create another issue' }]}
          onChange={(choice) => { write({ wait: choice === 'wait' }) }} />
      </Line>}
      {(!schedule || missing) && <div className="repeat-next" role="status">
        <Icon name="calendar" size={17} />
        {missing === null
          ? !onLook ? <p>Uses your Mac’s local time and the latest version of the template.</p> : <NextThree key={JSON.stringify([draft.repeat, draft.first_on])} repeat={draft.repeat} first_on={draft.first_on} {...{ today, turns, onLook }} />
          : <p>{missing}</p>}
      </div>}
      <Refused what="Not saved.">{problem}</Refused>
    </div>
  )
  const actions = <>
    <Button onPress={onClose}>Cancel</Button>
    <Button look="primary" off={off} isDisabled={missing !== null} isPending={isSending || !!schedule?.saving} onPressStart={begins} onPress={() => { if (!schedule || isStill()) save() }}>
      {schedule?.conflict ? 'Replace saved schedule' : first && 'templates' in what ? 'Save' : 'Schedule issue'}
    </Button>
  </>
  if (schedule) return <div className="automation-schedule">
    <h3>How often</h3>
    <div className="rules-box">{choices}</div>
    {draft.template !== null && schedule.preview(draft.template)}
    <MoreOptions count={2} about="Start date and missed issues">
      {start}
      <p>Uses your Mac’s local time. When your Mac wakes up, Nonlinear creates one issue for any missed dates. Your “If still open” setting still applies.</p>
    </MoreOptions>
    {schedule.conflict && <p role="alert">This schedule changed in another window. Review the saved schedule before replacing it. <Words>{schedule.conflict}</Words></p>}
    <div className="automation-actions">{actions}</div>
  </div>
  return (
    <Dialog
      title="Set up recurring issue"
      sub={'issue' in what ? what.issue : undefined}
      width={620}
      isOpen={isOpen}
      onClose={onClose}
      // All that was chosen would be gone.
      stays
      note={onLook ? "No new issue is created while the previous one is open." : "If your Mac sleeps through several dates, Nonlinear creates one issue when it wakes up."}
      actions={actions}
    >
      {choices}
    </Dialog>
  )
}

function Line({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="repeat-line" role="group" aria-label={name}>
      <span aria-hidden="true">{name}</span>
      <div>{children}</div>
    </div>
  )
}

/** "The next three come on December 28, January 11 and January 25." */
function NextThree({ repeat, first_on, today, turns, onLook }: Required<Pick<ComeBackProps, 'today' | 'onLook'>> & { repeat: Repeat; first_on: string; turns: readonly string[] }) {
  const [days, setDays] = useState<readonly string[] | 'unknown' | null>(null)
  const look = useEffectEvent(() => onLook(repeat, first_on))
  useEffect(() => {
    let isGone = false
    look().then(
      (found) => { if (!isGone) setDays(found) },
      () => { if (!isGone) setDays('unknown') },
    )
    return () => { isGone = true }
  }, [])
  const gets = <Words>{turnWords(turns)}</Words>
  if (days === null) return <p>Calculating the next three dates…</p>
  if (days === 'unknown') return <p>The next three dates aren’t available yet. {gets}</p>
  const said = days.map((day) => dayInWords(day, today, 'plain'))
  const [next, ...others] = said
  if (next === undefined) return <p>No dates match this schedule.</p>
  return (
    <p>
      {others.length === 0 ? 'Next issue on ' : `The next ${others.length === 2 ? 'three' : others.length === 1 ? 'two' : String(said.length)} dates are `}
      <strong>{next}</strong>
      {others.map((day, i) => (i === others.length - 1 ? ` and ${day}` : `, ${day}`))}. {gets}
    </p>
  )
}

const boxes = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ id: String(day), name: weekdayName(day), short: weekdayName(day).slice(0, 2) }))
const units: readonly Unit[] = ['day', 'week', 'month', 'year']
/** Those that hardly anybody goes beyond. Every other number is below "Other…". */
const usualOnes: readonly [Unit, number][] = [['day', 1], ['weekday', 1], ['week', 1], ['week', 2], ['week', 3], ['week', 4], ['month', 1], ['month', 2], ['month', 3], ['month', 6], ['year', 1]]
const OTHER = 'other'
const inside = (unit: Unit, each: number) => `${unit} ${String(each)}`

function EveryPick({ draft, off, onRepeat, onOdd }: { draft: RepeatDraft; off: string | undefined; onRepeat: (more: Partial<Repeat>) => void; onOdd: (is: boolean) => void }) {
  const { repeat: { every, each }, first_on } = draft
  const unit = unitOf(every)
  const [isOther, setOther] = useState(false)
  const isUsual = usualOnes.some(([one, n]) => one === unit && n === each)
  const choices = [...usualOnes, ...(isUsual || isOther ? [] : [[unit, each] as const])].map(([one, n]) => ({ id: inside(one, n), name: n === 1 ? one : `${shortOrdinal(n)} ${one}` }))
  const go = (to: Unit, n: number) => { onRepeat({ each: n, ...(to !== unit && { every: everyFrom(to, first_on) }) }) }
  return (
    <>
      <Picker
        label="Every"
        none=""
        caret
        off={off}
        choices={[...choices, { id: OTHER, name: 'Other…' }]}
        value={isOther ? OTHER : inside(unit, each)}
        onChange={(id) => {
          setOther(id === OTHER)
          if (id === OTHER) {
            if (unit === 'weekday') go('day', 2)
            return
          }
          onOdd(false)
          const [to = 'week', n = '1'] = id.split(' ')
          go(to as Unit, Number(n))
        }}
      />
      {isOther && (
        <>
          <Count label="How many" value={each} least={1} most={255} off={off} onChange={(n) => { onRepeat({ each: n }) }} onOdd={onOdd} />
          <Picker label="Time unit" none="" caret off={off} choices={units.map((id) => ({ id, name: `${id}s` }))} value={unit} onChange={(to) => { if (to !== unit) go(to, each) }} />
        </>
      )}
      {typeof every !== 'string' && 'week' in every && (
        <div className="repeat-days">
          <Boxes several label="Days of the week" off={off} choices={boxes} value={every.week.map(String)} onChange={(days) => { onRepeat({ every: { week: days.map(Number) } }) }} />
        </div>
      )}
      {unit === 'month' && <InMonth every={every} first_on={first_on} off={off} onEvery={(to) => { onRepeat({ every: to }) }} />}
    </>
  )
}

/** On a date of each month, or on one of its weekdays: "the first Monday". */
function InMonth({ every, first_on, off, onEvery }: { every: Every; first_on: string; off: string | undefined; onEvery: (every: Every) => void }) {
  if (typeof every === 'string') return null
  const on = 'month_weekday' in every ? every.month_weekday : null
  const day = 'month_day' in every ? every.month_day : 1
  return (
    <>
      <Picker
        label="Day or week of month"
        none=""
        caret
        off={off}
        choices={[{ id: 0, name: 'on the' }, ...[1, 2, 3, 4].map((n) => ({ id: n, name: `on the ${ordinal(n)}` })), { id: -1, name: 'on the last' }]}
        value={on ? on.nth : 0}
        onChange={(nth) => {
          if (nth === 0) onEvery(on ? everyFrom('month', first_on) : every)
          else onEvery({ month_weekday: { nth, weekday: on ? on.weekday : weekdayOf(first_on) } })
        }}
      />
      {on
        ? <Picker label="Weekday" none="" caret off={off} choices={[0, 1, 2, 3, 4, 5, 6].map((id) => ({ id, name: weekdayName(id) }))} value={on.weekday} onChange={(weekday) => { onEvery({ month_weekday: { ...on, weekday } }) }} />
        : <Picker label="Date" none="" caret off={off} choices={dates} value={day} onChange={(month_day) => { onEvery({ month_day }) }} />}
    </>
  )
}
const dates: PickerChoice<number>[] = Array.from({ length: 31 }, (_, i) => ({ id: i + 1, name: i === 30 ? 'last day' : shortOrdinal(i + 1), ...(i > 27 && i < 30 && { note: 'Use the last day of shorter months' }) }))

const half = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 === 0 ? '00' : '30'}`)

/** The half hours, and every other time as soon as it is typed. */
function TimePick({ value, off, onChange }: { value: string; off: string | undefined; onChange: (at: string) => void }) {
  const [typed, setTyped] = useState('')
  const times = typed.trim() !== '' ? typedTimes(typed) : half.includes(value) ? half : [...half, value].sort()
  return (
    <Menu
      label="At"
      side="bottom start"
      width={190}
      search="For example, 8:10"
      filter={false}
      onSearch={setTyped}
      nothing="Enter a valid time."
      button={<Button size="snug" off={off}><span className="unseen">At: </span>{timeWords(value)}<Opens /></Button>}
    >
      <MenuSection label="At" value={value} onChange={onChange}>
        {times.map((at) => <MenuItem key={at} id={at}>{timeWords(at)}</MenuItem>)}
      </MenuSection>
    </Menu>
  )
}

const Opens = () => <span className="picker-caret"><Icon name="chevron" size={12} color="mut" /></span>

const usualDue = [null, 0, 1, 2, 3, 5, 7, 14]
function DuePick({ segments, value, off, onChange, onOdd }: { segments: boolean; value: number | null; off: string | undefined; onChange: (days: number | null) => void; onOdd: (is: boolean) => void }) {
  const [isOther, setOther] = useState(false)
  const usual = segments ? [3, 5, 7, null] : usualDue
  const all = usual.includes(value) || segments ? usual : [...usual, value]
  const other = isOther || (segments && !usual.includes(value))
  const pick = {
    label: 'Due date', off, value: other ? OTHER : String(value),
    choices: [...all.map((days) => ({ id: String(days), name: dueAfter(days) })), { id: OTHER, name: 'Other…' }],
    onChange: (id: string) => {
      setOther(id === OTHER)
      if (id === OTHER) {
        if (value === null) onChange(1)
        return
      }
      onOdd(false)
      onChange(id === 'null' ? null : Number(id))
    },
  }
  return (
    <>
      {segments ? <Segments {...pick} /> : <Picker {...pick} none="" caret />}
      {other && <><Count label="How many days later" value={value ?? 1} least={0} most={9999} off={off} onChange={onChange} onOdd={onOdd} /><span>days later</span></>}
    </>
  )
}

/** A whole number to type. What is none yet stays in the field, and is said. */
function Count({ label, value, least, most, off, onChange, onOdd }: { label: string; value: number; least: number; most: number; off: string | undefined; onChange: (n: number) => void; onOdd: (is: boolean) => void }) {
  const [typed, setTyped] = useState(String(value))
  const [last, setLast] = useState(value)
  const read = (text: string) => (/^\s*\d{1,4}\s*$/.test(text) && Number(text) >= least && Number(text) <= most ? Number(text) : null)
  if (value !== last) {
    setLast(value)
    // Another window saved another number. What isn't a number yet is still being typed.
    if (read(typed) !== null && read(typed) !== value) setTyped(String(value))
  }
  const isOdd = read(typed) === null
  return (
    <Field
      label={label}
      hideLabel
      look="medium"
      width={78}
      inputMode="numeric"
      autoFocus
      off={off}
      value={typed}
      onChange={(text) => {
        setTyped(text)
        const n = read(text)
        onOdd(n === null)
        if (n !== null) onChange(n)
      }}
      error={isOdd && typed.trim() !== '' ? `${String(least)} to ${String(most)}` : undefined}
    />
  )
}

type Who = 'free' | 'same' | 'turns'
interface WhoPickProps extends Pick<ComeBackProps, 'crew' | 'off'> {
  useTemplate: boolean
  who: Who
  turns: readonly string[]
  onWho: (who: Who) => void
  onTurns: (turns: string[]) => void
}

/** Whoever is free, always the same one, or some of them one after the other. */
function WhoPick({ useTemplate, who, turns, crew, off, onWho, onTurns }: WhoPickProps) {
  const face = (name: string, size = 20) => <Portrait name={whoName(name)} face={crew.find((one) => one.name === name)?.portrait} owner={name === OWNER} size={size} silent />
  const list = useRef<HTMLOListElement>(null)
  const everybody = [...crew.map(({ name }) => name), OWNER]
  const rest = everybody.filter((name) => !turns.includes(name))
  const [same] = turns
  const swap = (i: number, by: -1 | 1) => {
    const next = [...turns]
    const [one, other] = [next[i], next[i + by]]
    if (one === undefined || other === undefined) return
    next[i] = other
    next[i + by] = one
    onTurns(next)
  }
  return (
    <>
      <Segments<Who> label="Assignment" off={off} choices={[{ id: 'free', name: useTemplate ? 'Use template' : 'Any available agent' }, { id: 'same', name: 'Same assignee' }, { id: 'turns', name: 'In rotation' }]} value={who} onChange={onWho} />
      {who === 'same' && (
        <Picker
          label="Same assignee"
          none="Choose one"
          caret
          off={off}
          choices={everybody.map((name) => ({ id: name, name: whoName(name), icon: face(name) }))}
          value={same ?? null}
          // Those behind it stay for "One after the other".
          onChange={(name) => { onTurns([name, ...turns.slice(1).filter((one) => one !== name)]) }}
        />
      )}
      {who === 'turns' && (
        <ol ref={list} tabIndex={-1} className="repeat-turns" aria-label="In rotation">
          {turns.map((name, i) => (
            <li key={name}>
              <Menu
                label={whoName(name)}
                width={190}
                side="bottom start"
                returnTo={() => activeScreen().querySelector<HTMLElement>('[data-add-turn]')}
                button={<Button off={off} size="small" label={`${whoName(name)}, ${ordinal(i + 1)} of ${String(turns.length)}`}>{face(name)}<Words>{whoName(name)}</Words></Button>}
              >
                <MenuItem off={i === 0 ? 'Already first in rotation' : undefined} onAction={() => { swap(i, -1) }}>Move earlier</MenuItem>
                <MenuItem off={i === turns.length - 1 ? 'Already last in rotation' : undefined} onAction={() => { swap(i, 1) }}>Move later</MenuItem>
                <MenuRule />
                <MenuItem icon="close" onAction={() => { onTurns(turns.filter((one) => one !== name)) }}>Remove from rotation</MenuItem>
              </Menu>
            </li>
          ))}
          {rest.length > 0 && (
            <li>
              <WhileHere returnTo={() => list.current}>{(back) => (
                <Menu label="Add" returnTo={back} width={210} side="bottom start" button={<Button look="quiet" size="small" icon="plus" off={off} data-add-turn>Add</Button>}>
                  {rest.map((name) => <MenuItem key={name} text={whoName(name)} icon={face(name)} onAction={() => { onTurns([...turns, name]) }}><Words>{whoName(name)}</Words></MenuItem>)}
                </Menu>
              )}</WhileHere>
            </li>
          )}
        </ol>
      )}
    </>
  )
}
