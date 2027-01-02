import { useRef, type ReactNode } from 'react'
import { ProjectMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import { DayRange } from '../../parts/day-pick.tsx'
import { Leads } from '../../parts/link.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Picker } from '../../parts/picker.tsx'
import { Title } from '../../parts/title.tsx'
import { useGoesOn } from '../panes/goes-on.ts'
import { dueWords, isOver } from '../planning/words.ts'
import { OWNER, whoName } from '../issues/words.tsx'
import type { OverviewProps } from './overview.tsx'
import { states } from './settings.tsx'

/** Something that is chosen here and saved at once. `now` is what counts, also while it is on its
    way. The change says what stood there when its choices opened, or what an earlier change in the
    same window sent. */
function useChoice<V>(shown: V, isSame?: (a: V, b: V) => boolean) {
  const { now, sent } = useGoesOn(shown, isSame)
  const seen = useRef<{ value: V } | null>(null)
  return {
    now,
    onOpenChange: (isOpen: boolean) => { seen.current = isOpen ? { value: now } : null },
    choose: (to: V, send: (from: V) => Promise<unknown>) => {
      if ((isSame ?? Object.is)(to, now)) return
      const over = sent(to)
      const from = seen.current ? seen.current.value : now
      const next = { value: to }
      if (seen.current) seen.current = next
      send(from).then(over, () => {
        over()
        if (seen.current === next) seen.current = null
      })
    },
  }
}

const sameList = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((one) => b.includes(one))
const NOBODY = ' nobody'

interface Range {
  starts_on: string | null
  due_on: string | null
}
const sameDays = (a: Range, b: Range) => a.starts_on === b.starts_on && a.due_on === b.due_on

export type AboutProps = Pick<OverviewProps, 'planned' | 'others' | 'projects' | 'crew' | 'today' | 'projectHref' | 'onState' | 'onLead' | 'onDays' | 'onWaitsFor' | 'off'>

/** What is set for a project, and what it waits for. */
export function About({ planned: { project, due_by, waits_for }, others, projects = others.map((one) => one.project), crew, today, projectHref, onState, onLead, onDays, onWaitsFor, off }: AboutProps) {
  const state = useChoice(project.state)
  const lead = useChoice(project.lead)
  /** They belong together: a beginning after the end takes the end away, and both go in one change. */
  const days = useChoice<Range>({ starts_on: project.starts_on, due_on: project.due_on }, sameDays)
  /** One that is over holds nobody back. What is set for it stays as it is, and isn't shown. */
  const over = new Set(projects.filter((one) => isOver({ project: one })).map((one) => one.id))
  const choices = projects.filter((one) => one.id !== project.id && !over.has(one.id))
  const waits = useChoice<readonly number[]>(waits_for.filter((id) => !over.has(id)), sameList)
  const dependencies = projects.filter(({ id }) => waits.now.includes(id))
  const waiting = others.filter((one) => one.waits_for.includes(project.id) && !isOver(one)).map((one) => one.project)
  /** Its choices open beside the column, so that its lines stay in sight. */
  const side = 'left top'
  const day = (label: string, which: 'from' | 'to', words: string) => (
    <DayRange
      label="Dates"
      begin={which}
      from={days.now.starts_on}
      to={days.now.due_on}
      today={today}
      side={side}
      onOpenChange={days.onOpenChange}
      onChange={({ from, to }) => { days.choose({ starts_on: from, due_on: to }, (was) => onDays({ starts_on: from, due_on: to }, was)) }}
      button={<Button look="plain" size="small" off={off}><span className="unseen">{label}: </span>{words}</Button>}
    />
  )
  const plain = (on: string | null) => (on === null ? 'No date' : dueWords(on, 'day', today))
  return (
    <dl className="project-facts">
      <Fact name="State">
        <Picker label="State" look="plain" none={project.state} side={side} off={off} choices={states} value={states.find(({ id }) => id === state.now)?.id ?? null}
          onOpenChange={state.onOpenChange} onChange={(to) => { state.choose(to, (from) => onState(to, from)) }} />
      </Fact>
      <Fact name="Lead">
        <Picker label="Lead" look="plain" none={lead.now ?? 'No lead'} side={side} off={off} search={crew.length > 8 ? 'Find a crew member' : undefined}
          choices={[
            { id: NOBODY, name: 'No lead', icon: 'nobody' },
            { id: OWNER, name: whoName(OWNER), icon: <Portrait name={whoName(OWNER)} owner size={20} silent /> },
            ...crew.map(({ name, portrait }) => ({ id: name, name, icon: <Portrait name={name} face={portrait} size={20} silent /> })),
          ]}
          // Whoever has left isn't among the choices any more, and still leads it.
          value={lead.now === null ? NOBODY : lead.now === OWNER || crew.some(({ name }) => name === lead.now) ? lead.now : null}
          onOpenChange={lead.onOpenChange}
          onChange={(name) => {
            const to = name === NOBODY ? null : name
            lead.choose(to, (from) => onLead(to, from))
          }} />
      </Fact>
      <Fact name="Start date">{day('Start date', 'from', plain(days.now.starts_on))}</Fact>
      {/* A day that was picked here is just that day, until the server says more. */}
      <Fact name="End date">{day('End date', 'to', days.now.due_on === null || days.now.due_on !== project.due_on ? plain(days.now.due_on) : dueWords(days.now.due_on, due_by, today))}</Fact>
      <Fact name="Depends on">
        <Picker several label="Depends on" look="plain" none="None" side={side} off={off} search={choices.length > 8 ? 'Find a project' : undefined}
          choices={choices.map(({ id, name, color, team }) => {
            const isCircle = waiting.some((one) => one.id === id)
            return { id, name, icon: <ProjectMark color={color} />, note: isCircle ? `${team} · Blocks` : team, isDisabled: isCircle }
          })}
          value={waits.now} says={dependencies.length ? 'Edit…' : undefined}
          onOpenChange={waits.onOpenChange}
          onChange={(to) => {
            const changed = [...to.filter((id) => !waits.now.includes(id)), ...waits.now.filter((id) => !to.includes(id))]
            waits.choose(to, () => Promise.all(changed.map((id) => onWaitsFor(id, to.includes(id)))))
          }} />
        <ProjectLinks others={dependencies} projectHref={projectHref} />
      </Fact>
      <Fact name="Blocks">
        {waiting.length === 0 && <span className="project-facts-none">None</span>}
        <ProjectLinks others={waiting} projectHref={projectHref} />
      </Fact>
    </dl>
  )
}

function ProjectLinks({ others, projectHref }: { others: NonNullable<AboutProps['projects']>; projectHref: AboutProps['projectHref'] }) {
  const list = useNextLine()
  if (others.length === 0) return null
  return (
    <ul ref={list}>
      {others.map(({ id, name, color }) => (
        <li key={id} data-key={id}><Leads href={projectHref(id)} className="project-facts-other"><ProjectMark color={color} /><Title lines={1}>{name}</Title></Leads></li>
      ))}
    </ul>
  )
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return <div><dt>{name}</dt><dd>{children}</dd></div>
}
