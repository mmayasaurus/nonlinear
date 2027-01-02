import { use, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Leads } from '../../parts/link.tsx'
import { number } from '../../parts/number.ts'
import { AllOff } from '../../parts/off.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Settings, SettingsLine } from '../../parts/settings.tsx'
import { Switch } from '../../parts/tick.tsx'
import { WhileHere } from '../../parts/while-here.tsx'
import { useLast } from '../../store/hooks.tsx'
import type { Cycle } from '../../wire/Cycle.ts'
import { dayInWords, useClock } from '../../parts/ago.tsx'
import { dayAt } from '../../parts/days.ts'
import { plannedUntil } from '../cycles/until.ts'
import type { TriageNeed } from '../../wire/TriageNeed.ts'
import type { TriageRule } from '../../wire/TriageRule.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import { sizeName, stepsOf } from '../estimates/scale.ts'
import { Steps } from '../estimates/size.tsx'
import { useSending } from '../panes/sending.tsx'
import type { Estimates } from '../../wire/Estimates.ts'
import type { Scale } from '../../wire/Scale.ts'
import type { CycleSettings, TeamTriage } from '../planning/made-of.ts'
import { OtherCount } from '../planning/say-after.tsx'
import { AboutCycles } from '../planning/pieces.tsx'
import { weekdayName } from '../planning/words.ts'
import { About } from '../said/about.tsx'
import { MoreOptions } from './step.tsx'
import './planning.css'

/** What else a team has, each on a page of its own. Without it there is no such page yet. */
export interface TeamMore {
  templates?: { count: number; for_agents: number; href: string }
  rules?: { count: number; turned_off: number; href: string }
  repeats?: { count: number; href: string }
  claim?: { quiet_minutes: number; href: string }
  trash?: { href: string }
}

export interface TeamPlanningProps {
  /** Each of the three has a line as soon as the core has it. */
  triage?: TeamTriage
  estimates?: Estimates
  cycles?: CycleSettings
  more: TeamMore
  crew: readonly Pick<CrewView, 'name' | 'portrait'>[]
  /** Each is saved at once. `from` is what stood there. It is kept once the server has it, and breaks with
      the server's sentence if that says no. */
  onTriage: (to: TeamTriage, from: TeamTriage) => Promise<unknown>
  onEstimates: (to: Estimates, from: Estimates) => Promise<unknown>
  onCycles: (to: CycleSettings, from: CycleSettings) => Promise<unknown>
  off?: string | undefined
}

/** The first page of a team's settings: the names at the left, and what they are set to beside them. */
export function TeamGeneral({ label, children }: { label: string; children: ReactNode }) {
  return <div className="team-general"><Settings label={label}>{children}</Settings></div>
}

/** The lines that planning adds to it: Triage, estimates, cycles, and the way to what else there is. */
export function TeamPlanning({ triage, estimates, cycles, more, crew, onTriage, onEstimates, onCycles, off }: TeamPlanningProps) {
  return (
    <>
      {triage && <TriageLine value={triage} onChange={onTriage} {...{ crew, off }} />}
      {estimates && <EstimatesLine value={estimates} onChange={onEstimates} off={off} />}
      {cycles && <CyclesLine value={cycles} onChange={onCycles} off={off} />}
      <More {...more} />
    </>
  )
}

interface LineProps<V> {
  value: V
  onChange: (to: V, from: V) => Promise<unknown>
  off: string | undefined
}

/** What is chosen shows at once. A second choice right after the first one goes on from there. */
function useSet<V extends object>({ value, onChange }: Pick<LineProps<V>, 'value' | 'onChange'>) {
  const [last, setLast] = useState(value)
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('set')
  const now = isSending ? last : value
  const set = (more: Partial<V>) => {
    const to = { ...now, ...more }
    setLast(to)
    send('set', async () => { await onChange(to, now) }, undefined, true)
  }
  return { now, set, no: <Refused what="Couldn’t confirm this change.">{problem}</Refused> }
}

const Row = ({ children }: { children: ReactNode }) => <div className="team-row">{children}</div>

const turnsItOn = (parent: HTMLElement) => parent.closest('.team-row, .settings-line')?.querySelector<HTMLElement>('[role=switch], [role=radio][aria-checked=true]')

function OnlyWhileOn({ row = false, children }: { row?: boolean; children: ReactNode | ((back: ReturnTo) => ReactNode) }) {
  return <WhileHere className={row ? 'team-row' : 'team-while-on'} returnTo={turnsItOn}>{children}</WhileHere>
}

const fields: { id: TriageNeed; name: string }[] = [
  { id: 'priority', name: 'Priority' }, { id: 'type', name: 'Type' }, { id: 'project', name: 'Project' }, { id: 'done_means', name: 'Done means' },
]

export function RequiredFields({ off, ...of }: LineProps<TriageRule>) {
  const { now, set, no } = useSet(of)
  return <section className="team-required">
    <h2>Triage</h2>
    <Picker label="Required before moving to To do" showLabel look="field" several none="No required fields"
      choices={fields} value={now.needs} off={off} onChange={(needs) => { set({ needs }) }} />
    {no}
  </section>
}

export function TriageLine({ crew, off, unavailable = [], ...of }: LineProps<TeamTriage> & Pick<TeamPlanningProps, 'crew'> & { unavailable?: readonly string[] | undefined }) {
  const { now: { on, agents_wait, sorters }, set, no } = useSet(of)
  const [isChoosing, setChoosing] = useState(false)
  const isShared = sorters.length > 0 || isChoosing
  return (
    <SettingsLine name="Triage">
      <div role="group" aria-label="Triage">
        <Row><Switch label="Triage" off={off} isSelected={on} onChange={(to) => { set({ on: to }) }}>{on ? 'On' : 'Off'}</Switch></Row>
        {on && (
          <>
            <OnlyWhileOn row><Switch label="What agents find waits there first" off={off} isSelected={agents_wait} onChange={(to) => { set({ agents_wait: to }) }} /></OnlyWhileOn>
            {(crew.length > 0 || isShared) && <OnlyWhileOn row>
              <span className="team-word">Who sorts it</span>
              <Segments
                label="Who sorts it"
                off={off}
                choices={[{ id: 'me', name: 'Only me' }, { id: 'agent', name: isShared ? 'Me and agents' : 'Me and agents…' }]}
                value={isShared ? 'agent' : 'me'}
                onChange={(to) => {
                  setChoosing(to === 'agent')
                  if (to === 'me' && sorters.length > 0) set({ sorters: [] })
                }}
              />
              {isShared && (
                <OnlyWhileOn>{(back) => (
                  <Picker
                    returnTo={back}
                    label="Reviewers"
                    several
                    none="Choose agents"
                    caret
                    off={off}
                    choices={[
                      ...crew.map(({ name, portrait }) => ({ id: name, name, icon: <Portrait name={name} face={portrait} size={20} silent /> })),
                      ...unavailable.map((name) => ({ id: name, name, note: 'Unavailable' })),
                    ]}
                    value={sorters}
                    onChange={(names) => {
                      setChoosing(names.length === 0)
                      set({ sorters: names })
                    }}
                  />
                )}</OnlyWhileOn>
              )}
            </OnlyWhileOn>}
            {isShared && <p className="plan-quiet">{sorters.some((name) => unavailable.includes(name))
              ? 'A reviewer is unavailable. Remove the reviewer to prevent future reviews when they return.'
              : sorters.length > 1
                ? 'Each issue goes to one of these agents. They may accept an issue you would have declined.'
                : 'The agent may accept an issue you would have declined.'}</p>}
          </>
        )}
        {no}
      </div>
    </SettingsLine>
  )
}

const scales: readonly { id: Scale; name: string }[] = [
  { id: 'off', name: 'Off' },
  { id: 'fibonacci', name: '1 2 3 5 8' },
  { id: 'doubling', name: '1 2 4 8 16' },
  { id: 'even', name: '1 2 3 4 5' },
  { id: 'shirts', name: 'XS to XL' },
  { id: 'any', name: 'Any number' },
]
const NEVER = 'never'

export function EstimatesLine({ off, ...of }: LineProps<Estimates>) {
  const { now, set, no } = useSet(of)
  const { scale, split_above } = now
  // One that isn't a step of this scale stays what it is until somebody chooses another one.
  const steps = [...new Set([...stepsOf({ ...now, longer: true, zero: false }).map(({ value }) => value), ...(split_above === null ? [] : [split_above])])].sort((a, b) => a - b)
  return (
    <SettingsLine
      name="Estimates"
      beside={<About what="What an estimate is">Estimates compare the size of issues. They don’t measure hours.</About>}
    >
      <Segments label="Estimates" off={off} choices={scales} value={scale} onChange={(to) => { set({ scale: to }) }} />
      {scale !== 'off' && (
        // Any number has another button. The row goes with the old one, so the focus isn't lost.
        <OnlyWhileOn row key={String(scale === 'any')}>{(back) => (<>
          <span>Suggest splitting issues above</span>
          {scale === 'any' ? <AnySplit returnTo={back} value={split_above} estimates={now} off={off} onChange={(to) => { set({ split_above: to }) }} /> : (
            <Picker
              returnTo={back}
              label="Suggest splitting above"
              none=""
              caret
              width={130}
              off={off}
              choices={[{ id: NEVER, name: 'Never' }, ...steps.map((value) => ({ id: String(value), name: sizeName(value, now) }))]}
              value={split_above === null ? NEVER : String(split_above)}
              onChange={(id) => { set({ split_above: id === NEVER ? null : Number(id) }) }}
            />
          )}
        </>)}</OnlyWhileOn>
      )}
      {scale !== 'off' && scale !== 'any' && (
        <>
          <OnlyWhileOn row><Switch label={`Add two larger sizes: ${larger(now)}`} off={off} isSelected={now.longer} onChange={(longer) => { set({ longer }) }} /></OnlyWhileOn>
          <OnlyWhileOn row><Switch label="Allow 0" off={off} isSelected={now.zero} onChange={(zero) => { set({ zero }) }} /></OnlyWhileOn>
        </>
      )}
      {no}
    </SettingsLine>
  )
}

const larger = (estimates: Estimates) => stepsOf({ ...estimates, longer: true }).slice(-2).map(({ name }) => name).join(' and ')

/** With any number as an estimate, any number can be the one above which it is too big. */
function AnySplit({ returnTo, value, estimates, off, onChange }: { returnTo: ReturnTo; value: number | null; estimates: Estimates; off: string | undefined; onChange: (to: number | null) => void }) {
  const around = use(AllOff)
  const isOff = (off ?? around) !== undefined
  return (
    <Popup label="Suggest splitting above" returnTo={returnTo} side="bottom start" width={260} button={<Button size="snug" off={off}><span className="unseen">Suggest splitting above: </span>{value === null ? 'Never' : sizeName(value, estimates)}<span className="picker-caret"><Icon name="chevron" size={12} color="mut" /></span></Button>}>
      {(close) => {
        const take = (to: number | null) => {
          if (isOff) return
          onChange(to)
          close()
        }
        return (
          <div className="team-split">
            <Steps label="Suggest splitting above" estimates={estimates} value={value} isAboveZero onChange={take} />
            <Button look="quiet" size="small" onPress={() => { take(null) }}>Never</Button>
          </div>
        )
      }}
    </Popup>
  )
}

function CycleCount({ weeks = false, value, back, off, about, onChange }: {
  weeks?: boolean
  about: (count: number) => { says: string } | { no: string } | undefined
  value: number
  back: ReturnTo
  off: string | undefined
  onChange: (count: number) => void
}) {
  const anchor = useRef<HTMLSpanElement>(null)
  const [asking, ask] = useState(false)
  const label = weeks ? 'Cycle length' : 'Cycles to plan ahead'
  const noun = weeks ? 'week' : 'cycle'
  const counts = Array.from({ length: weeks ? 8 : 15 }, (_, i) => i + 1)
  if (!counts.includes(value)) counts.push(value)
  const choices = counts.map((id) => ({ id, name: `${String(id)} ${noun}${id === 1 ? '' : 's'}` }))
  return <span ref={anchor}>
    <Picker returnTo={back} label={label} none="" caret off={off} choices={[...choices, { id: 0, name: 'Other…' }]}
      value={value} onChange={(to) => { if (to === 0) ask(true); else onChange(to) }} />
    <OtherCount title={weeks ? 'How many weeks per cycle?' : 'How many cycles ahead?'} label={weeks ? 'Weeks' : 'Cycles ahead'}
      anchor={anchor} returnTo={() => anchor.current?.querySelector('button')} isOpen={asking} onOpenChange={ask} about={about} off={off} onChange={onChange} />
  </span>
}

const weekdays = [0, 1, 2, 3, 4, 5, 6].map((id) => ({ id, name: weekdayName(id) }))

/** `planned`: the cycles that are there, for the date until which a number plans. */
export function CyclesLine({ off, planned, ...of }: LineProps<CycleSettings> & { planned?: readonly Cycle[] | undefined }) {
  const { now, set, no } = useSet(of)
  const today = useClock(dayAt)
  const until = (to: { weeks?: number; ahead?: number }) => {
    const day = plannedUntil(planned ?? [], now, { weeks: now.weeks, weekday: now.weekday, ahead: now.ahead, ...to })
    return day === undefined ? undefined
      : day === null ? { no: 'Those dates are beyond the supported range. Choose fewer weeks or cycles.' }
      : { says: `Plans cycles through ${dayInWords(day, today, 'plain')}.` }
  }
  // Off is stored as null. Remember the last settings shown, including changes from another window.
  const lastOn = useLast(now.on ? now : undefined)
  return (
    <SettingsLine name="Cycles" beside={<AboutCycles />}>
      <div role="group" aria-label="Cycles">
        <Row><Switch label="Cycles" off={off} isSelected={now.on} onChange={(on) => { set(on ? { ...lastOn, on } : { on }) }}>{now.on ? 'On' : 'Off'}</Switch></Row>
        {now.on && (
          <OnlyWhileOn row>{(back) => (<>
            <span>Cycle length</span>
            <CycleCount weeks back={back} off={off} about={(weeks) => until({ weeks })} value={now.weeks} onChange={(weeks) => { set({ weeks }) }} />
            <span>Starts on</span>
            <Picker returnTo={back} label="Start day" none="" caret width={160} off={off} choices={weekdays} value={now.weekday} onChange={(weekday) => { set({ weekday }) }} />
            <span>Plan ahead</span>
            <CycleCount back={back} off={off} about={(ahead) => until({ ahead })} value={now.ahead} onChange={(ahead) => { set({ ahead }) }} />
            <Switch label="Move unfinished issues to the next cycle" off={off} isSelected={now.carry ?? true} onChange={(carry) => { set({ carry }) }} />
          </>)}</OnlyWhileOn>
        )}
        {no}
      </div>
    </SettingsLine>
  )
}

/** "6, one of them for your agents" */
const templatesSaid = (count: number, forAgents: number) => `${number(count)}${forAgents === 0 ? '' : forAgents === count ? ', for your agents' : `, ${forAgents === 1 ? 'one' : number(forAgents)} of them for your agents`}`

export function More({ templates, rules, repeats, claim, trash }: TeamMore) {
  const all: { name: string; says: ReactNode; href: string }[] = [
    ...(templates ? [{ name: 'Templates', says: templatesSaid(templates.count, templates.for_agents), href: templates.href }] : []),
    ...(rules ? [{
      name: 'Triage rules',
      says: <>{number(rules.count)}{rules.turned_off > 0 && <> · <strong className="team-wrong">{rules.turned_off === 1 ? '1 is' : `${number(rules.turned_off)} are`} turned off</strong></>}</>,
      href: rules.href,
    }] : []),
    ...(repeats ? [{ name: 'Recurring issues', says: number(repeats.count), href: repeats.href }] : []),
    ...(claim ? [{ name: 'Claim timeout with activity updates', says: `${number(claim.quiet_minutes)} quiet ${claim.quiet_minutes === 1 ? 'minute' : 'minutes'}`, href: claim.href }] : []),
    ...(trash ? [{ name: 'Trash', says: 'Move team to Trash…', href: trash.href }] : []),
  ]
  if (all.length === 0) return null
  return (
    <li className="team-more">
      <MoreOptions count={all.length} about="You don’t need these.">
        <ul>
          {all.map(({ name, says, href }) => (
            <li key={name}>
              <Leads href={href} className="team-more-line">
                <strong>{name}</strong>
                <span>{says}</span>
                <Icon name="chevron" size={13} color="mut" />
              </Leads>
            </li>
          ))}
        </ul>
      </MoreOptions>
    </li>
  )
}
