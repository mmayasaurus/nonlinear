import { use, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { AllOff } from '../../parts/off.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Switch } from '../../parts/tick.tsx'
import { WhileHere } from '../../parts/while-here.tsx'
import { useLast } from '../../store/hooks.tsx'
import type { TriageNeed } from '../../wire/TriageNeed.ts'
import type { TriageRule } from '../../wire/TriageRule.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import { sizeName, stepsOf } from '../estimates/scale.ts'
import { Steps } from '../estimates/size.tsx'
import { useSending } from '../panes/sending.tsx'
import type { Estimates } from '../../wire/Estimates.ts'
import type { Scale } from '../../wire/Scale.ts'
import type { CycleSettings, TeamTriage } from '../planning/made-of.ts'
import { AboutCycles } from '../planning/pieces.tsx'
import { weekdayName } from '../planning/words.ts'
import { About } from '../said/about.tsx'
import { Section, Setting } from '../settings/section.tsx'
import { TeamPage } from './step.tsx'
import './planning.css'

export interface TeamPlanningProps {
  triage: TeamTriage
  estimates: Estimates
  cycles: CycleSettings
  crew: readonly Pick<CrewView, 'name' | 'portrait'>[]
  /** Each is saved at once. `from` is what stood there. It is kept once the server has it, and breaks with
      the server's sentence if that says no. */
  onTriage: (to: TeamTriage, from: TeamTriage) => Promise<unknown>
  onEstimates: (to: Estimates, from: Estimates) => Promise<unknown>
  onCycles: (to: CycleSettings, from: CycleSettings) => Promise<unknown>
  off?: string | undefined
}

/** The page "Planning" of a team's settings: Triage, estimates and cycles. */
export function TeamPlanning({ triage, estimates, cycles, crew, onTriage, onEstimates, onCycles, off }: TeamPlanningProps) {
  return (
    <TeamPage place="team-planning">
      <TriageLine value={triage} onChange={onTriage} {...{ crew, off }} />
      <EstimatesLine value={estimates} onChange={onEstimates} off={off} />
      <CyclesLine value={cycles} onChange={onCycles} off={off} />
    </TeamPage>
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

const turnsItOn = (parent: HTMLElement) => parent.closest('.set-value, .set-section')?.querySelector<HTMLElement>('[role=switch], [role=radio][aria-checked=true]')

function OnlyWhileOn({ children }: { children: ReactNode | ((back: ReturnTo) => ReactNode) }) {
  return <WhileHere className="team-while-on" returnTo={turnsItOn}>{children}</WhileHere>
}

const fields: { id: TriageNeed; name: string }[] = [
  { id: 'priority', name: 'Priority' }, { id: 'type', name: 'Type' }, { id: 'project', name: 'Project' }, { id: 'done_means', name: 'Done means' },
]

export function RequiredFields({ off, ...of }: LineProps<TriageRule>) {
  const { now, set, no } = useSet(of)
  return (
    <Setting id="team-triage-needs" name="Required fields for To do" hint={no}>
      <Picker label="Required fields for To do" look="plain" several caret none="No required fields" side="bottom end"
        choices={fields} value={now.needs} off={off} onChange={(needs) => { set({ needs }) }} />
    </Setting>
  )
}

/** `children`: what else belongs to Triage, on or off. */
export function TriageLine({ crew, off, unavailable, children, ...of }: LineProps<TeamTriage> & Pick<TeamPlanningProps, 'crew'> & { unavailable?: string | undefined; children?: ReactNode }) {
  const { now: { on, agents_wait, sorted_by }, set, no } = useSet(of)
  const [isChoosing, setChoosing] = useState(false)
  const isShared = sorted_by !== null || isChoosing
  const PUT_FIRST = 'Send new issues from agents to Triage first'
  return (
    <Section name="Triage">
      <Setting id="team-triage" name="Use Triage" hint={<>Review incoming issues before accepting them.{no}</>}>
        <Switch label="Use Triage" off={off} isSelected={on} onChange={(to) => { set({ on: to }) }}>{''}</Switch>
      </Setting>
      {on && <OnlyWhileOn>
        <Setting name={PUT_FIRST}>
          <Switch label={PUT_FIRST} off={off} isSelected={agents_wait} onChange={(to) => { set({ agents_wait: to }) }}>{''}</Switch>
        </Setting>
      </OnlyWhileOn>}
      {on && (crew.length > 0 || isShared) && <OnlyWhileOn>
        <Setting name="Who can review incoming issues" hint={!isShared ? undefined : unavailable && sorted_by === unavailable
          ? 'This agent is unavailable. Choose another agent or select “Only me” to prevent this agent from reviewing issues if they return.'
          : 'The agent may accept an issue you would have declined.'}>
          <Segments
            label="Who can review incoming issues"
            off={off}
            choices={[{ id: 'me', name: 'Only me' }, { id: 'agent', name: isShared ? 'Me and one agent' : 'Me and one agent…' }]}
            value={isShared ? 'agent' : 'me'}
            onChange={(to) => {
              setChoosing(to === 'agent')
              if (to === 'me' && sorted_by !== null) set({ sorted_by: null })
            }}
          />
          {isShared && (
            <OnlyWhileOn>{(back) => (
              <Picker
                returnTo={back}
                label="Which agent"
                none="Choose one"
                says={sorted_by === unavailable ? unavailable : undefined}
                caret
                off={off}
                choices={crew.map(({ name, portrait }) => ({ id: name, name, icon: <Portrait name={name} face={portrait} size={20} silent /> }))}
                value={sorted_by}
                onChange={(name) => {
                  setChoosing(false)
                  set({ sorted_by: name })
                }}
              />
            )}</OnlyWhileOn>
          )}
        </Setting>
      </OnlyWhileOn>}
      {children}
    </Section>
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
    <Section name="Estimates" about={<About what="What an estimate is">Estimates compare the size of issues. They don’t measure hours.</About>}>
      <Setting id="team-estimates" name="Scale" hint={no}>
        <Segments label="Scale" off={off} choices={scales} value={scale} onChange={(to) => { set({ scale: to }) }} />
      </Setting>
      {scale !== 'off' && (
        // Any number has another button. The row goes with the old one, so the focus isn't lost.
        <OnlyWhileOn key={String(scale === 'any')}>{(back) => (
          <Setting name="Suggest splitting issues above">
            {scale === 'any' ? <AnySplit returnTo={back} value={split_above} estimates={now} off={off} onChange={(to) => { set({ split_above: to }) }} /> : (
              <Picker
                returnTo={back}
                label="Suggest splitting issues above"
                look="plain"
                none=""
                caret
                side="bottom end"
                width={130}
                off={off}
                choices={[{ id: NEVER, name: 'Never' }, ...steps.map((value) => ({ id: String(value), name: sizeName(value, now) }))]}
                value={split_above === null ? NEVER : String(split_above)}
                onChange={(id) => { set({ split_above: id === NEVER ? null : Number(id) }) }}
              />
            )}
          </Setting>
        )}</OnlyWhileOn>
      )}
      {scale !== 'off' && scale !== 'any' && <OnlyWhileOn>
        <Setting name={`Add two larger sizes: ${larger(now)}`}>
          <Switch label={`Add two larger sizes: ${larger(now)}`} off={off} isSelected={now.longer} onChange={(longer) => { set({ longer }) }}>{''}</Switch>
        </Setting>
      </OnlyWhileOn>}
      {scale !== 'off' && scale !== 'any' && <OnlyWhileOn>
        <Setting name="Allow estimates of 0">
          <Switch label="Allow estimates of 0" off={off} isSelected={now.zero} onChange={(zero) => { set({ zero }) }}>{''}</Switch>
        </Setting>
      </OnlyWhileOn>}
    </Section>
  )
}

const larger = (estimates: Estimates) => stepsOf({ ...estimates, longer: true }).slice(-2).map(({ name }) => name).join(' and ')

/** With any number as an estimate, any number can be the one above which it is too big. */
function AnySplit({ returnTo, value, estimates, off, onChange }: { returnTo: ReturnTo; value: number | null; estimates: Estimates; off: string | undefined; onChange: (to: number | null) => void }) {
  const around = use(AllOff)
  const isOff = (off ?? around) !== undefined
  return (
    <Popup label="Suggest splitting issues above" returnTo={returnTo} side="bottom start" width={260} button={<Button size="snug" off={off}><span className="unseen">Suggest splitting issues above: </span>{value === null ? 'Never' : sizeName(value, estimates)}<span className="picker-caret"><Icon name="chevron" size={12} color="mut" /></span></Button>}>
      {(close) => {
        const take = (to: number | null) => {
          if (isOff) return
          onChange(to)
          close()
        }
        return (
          <div className="team-split">
            <Steps label="Suggest splitting issues above" estimates={estimates} value={value} isAboveZero onChange={take} />
            <Button look="quiet" size="small" onPress={() => { take(null) }}>Never</Button>
          </div>
        )
      }}
    </Popup>
  )
}

const weeks = [1, 2, 3, 4, 5, 6, 7, 8].map((id) => ({ id, name: id === 1 ? '1 week' : `${String(id)} weeks` }))
const weekdays = [0, 1, 2, 3, 4, 5, 6].map((id) => ({ id, name: weekdayName(id) }))

export function CyclesLine({ off, ...of }: LineProps<CycleSettings>) {
  const { now, set, no } = useSet(of)
  // Off is stored as null. Remember the last settings shown, including changes from another window.
  const lastOn = useLast(now.on ? now : undefined)
  const CARRY = 'Move unfinished issues to the next cycle'
  return (
    <Section name="Cycles" about={<AboutCycles />}>
      <Setting id="team-cycles" name="Plan work in cycles" hint={no}>
        <Switch label="Plan work in cycles" off={off} isSelected={now.on} onChange={(on) => { set(on ? { ...lastOn, on } : { on }) }}>{''}</Switch>
      </Setting>
      {now.on && <>
        <OnlyWhileOn>{(back) => <Setting name="Cycle length">
          <Picker returnTo={back} label="Cycle length" look="plain" none="" caret side="bottom end" width={150} off={off} choices={weeks} value={now.weeks} onChange={(to) => { set({ weeks: to }) }} />
        </Setting>}</OnlyWhileOn>
        <OnlyWhileOn>{(back) => <Setting name="Start day">
          <Picker returnTo={back} label="Start day" look="plain" none="" caret side="bottom end" width={160} off={off} choices={weekdays} value={now.weekday} onChange={(weekday) => { set({ weekday }) }} />
        </Setting>}</OnlyWhileOn>
        <OnlyWhileOn>{(back) => <Setting name="Cycles to plan ahead">
          <Picker returnTo={back} label="Cycles to plan ahead" look="plain" none="" caret side="bottom end" off={off}
            choices={Array.from({ length: 15 }, (_, i) => ({ id: i + 1, name: i === 0 ? '1 cycle' : `${String(i + 1)} cycles` }))}
            value={now.ahead} onChange={(ahead) => { set({ ahead }) }} />
        </Setting>}</OnlyWhileOn>
        <OnlyWhileOn><Setting name={CARRY}>
          <Switch label={CARRY} off={off} isSelected={now.carry ?? true} onChange={(carry) => { set({ carry }) }}>{''}</Switch>
        </Setting></OnlyWhileOn>
      </>}
    </Section>
  )
}
