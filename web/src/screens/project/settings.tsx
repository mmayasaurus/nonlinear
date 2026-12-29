import { useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { colorName, LabelDot, pickedColors, priorities, PriorityMark, priorityName } from '../../icons/marks.tsx'
import { Day } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { DayRange } from '../../parts/day-pick.tsx'
import { Field } from '../../parts/field.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Picker } from '../../parts/picker.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Settings, SettingsLine } from '../../parts/settings.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { Change } from '../../wire/Change.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { LabelView } from '../../wire/LabelView.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { onAndOff, pickedLabels } from '../issues/edits.ts'
import { useGoesOn } from '../panes/goes-on.ts'
import { Screen } from '../panes/panes.tsx'
import type { FromStore, Writing } from '../panes/store.ts'
import { LeadPick, MarkPick } from './pieces.tsx'

export interface ProjectSettingsProps extends Pick<FromStore, 'useField' | 'edit' | 'useUnsaved'> {
  project: ProjectView
  crew: readonly CrewView[]
  /** Those of its team, and those of every team. */
  labels: readonly LabelView[]
  /** Like "2026-12-26". Only for tests and pictures. */
  today?: string | undefined
  /** Asks first. */
  onTrash: () => void
  off?: string | undefined
}

interface Range {
  from: string | null
  to: string | null
}

export const states = [
  { id: 'planned', name: 'Planned' },
  { id: 'started', name: 'Started' },
  { id: 'paused', name: 'Paused' },
  { id: 'completed', name: 'Completed' },
  { id: 'canceled', name: 'Canceled' },
] as const

const sameDays = (a: Range, b: Range) => a.from === b.from && a.to === b.to
const sameList = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((one) => b.includes(one))

/** A project's settings. What somebody picks is saved at once. A text is saved when its field
    is left, or with Enter (⌘Enter where it can have several lines), and says what stood there when
    the writing began. What the server
    doesn't take, the window says by itself. */
export function ProjectSettings(props: ProjectSettingsProps) {
  // Another project begins anew: nothing is carried over, not an open field and not what was typed.
  return <Inside key={props.project.id} {...props} />
}

function Inside({ project, crew, labels, today, onTrash, off, useField, edit, useUnsaved }: ProjectSettingsProps) {
  const what = { project: project.id }
  const unsaved = useUnsaved(what)
  // If the project goes while somebody writes here, the page has the focus, and the keys rest.
  const box = useGoesAway<HTMLDivElement>()
  const name = useField(what, 'name', project.name)
  const goal = useField(what, 'goal', project.goal)
  const shownName = useField(what, 'shown_name', project.shown_name ?? '')
  // A second choice right after the first goes on from what was sent, not from what shows.
  const color = useGoesOn(project.color)
  const state = useGoesOn(project.state)
  const priority = useGoesOn(project.priority)
  const lead = useGoesOn(project.lead)
  const has = useGoesOn<readonly number[]>(project.labels, sameList)
  const days = useGoesOn<Range>({ from: project.starts_on, to: project.due_on }, sameDays)
  const send = (changes: Change[], over: () => void) => {
    // If the server says no, the window says so and why, and the page shows what is there.
    edit([{ what, changes }]).then(over, over)
  }
  const pick = <V extends string | number | null>(one: { now: V; sent: (to: V) => () => void }, field: Change['field'], to: V) => {
    if (off !== undefined || one.now === to) return
    const from = one.now
    send([{ field, from, to }], one.sent(to))
  }
  const pickLabels = (to: readonly number[]) => {
    const next = pickedLabels(labels, to, has.now)
    const { add, remove } = onAndOff(has.now, next)
    if (off !== undefined || add.length + remove.length === 0) return
    // Only what changes: so two who add a label at once both keep theirs. What was shown goes
    // along: a label of the same group that came meanwhile is asked about.
    send([{ field: 'labels', from: { add: [...has.now], remove: [] }, to: { add, remove } }], has.sent(next))
  }
  const pickDays = (to: Range) => {
    const changes: Change[] = []
    if (to.from !== days.now.from) changes.push({ field: 'starts_on', from: days.now.from, to: to.from })
    if (to.to !== days.now.to) changes.push({ field: 'due_on', from: days.now.to, to: to.to })
    if (changes.length === 0 || off !== undefined) return
    send(changes, days.sent(to))
  }
  const isSaving = unsaved.some((one) => one.state === 'saving')
  const says = isSaving ? 'Saving…' : unsaved.length > 0 || [name, goal, shownName].some(({ isWritten }) => isWritten) ? 'Not everything is saved' : 'Everything is saved'
  const mark = pickedColors.find((one) => one === color.now)
  const hasName = project.orchestrator !== null && lead.now === project.orchestrator

  return (
    <Screen
      title={`Settings of ${project.name}`}
      right={
        <p role="status" className="project-saved">
          {says === 'Everything is saved' && <Icon name="check" size={15} />}
          {says}
        </p>
      }
    >
      <div ref={box} className="project-settings">
        <YouWereWriting
          drafts={shownName.isWritten ? { shown_name: { from: project.shown_name ?? '', text: shownName.value } } : {}}
          gone={() => hasName ? null : 'a name for the lead of this project'}
          write={(_, text) => { shownName.onChange(text) }}
          throwAway={shownName.reset}
        />
        <Settings label={`Settings of ${project.name}`}>
          <SettingsLine name="Name">
            <Text label="Name" writing={name} must="A project needs a name. Until it has one, the old one stays." width={300} off={off} isSaving={isSaving} />
          </SettingsLine>
          <SettingsLine name="What it is for">
            <Text label="What it is for" lines={1} writing={goal} off={off} isSaving={isSaving} />
          </SettingsLine>
          <SettingsLine name="Mark">
            <div className="project-set-row">
              <MarkPick value={color.now} off={off} onChange={(to) => { pick<string | null>(color, 'color', to) }} />
              <span className="project-set-word">{mark ? colorName(mark) : 'None yet'}</span>
            </div>
          </SettingsLine>
          <SettingsLine name="State">
            <Segments
              label="State"
              choices={states}
              value={states.find(({ id }) => id === state.now)?.id ?? 'planned'}
              off={off}
              onChange={(to) => { pick<string>(state, 'state', to) }}
            />
          </SettingsLine>
          <SettingsLine name="Priority, labels">
            <div className="project-set-row">
              <Picker
                label="Priority"
                none="No priority"
                off={off}
                choices={priorities.map((level) => ({ id: level, name: priorityName(level), icon: <PriorityMark level={level} size={14} silent /> }))}
                value={priorities.find((level) => level === priority.now) ?? 0}
                onChange={(to) => { pick<number>(priority, 'priority', to) }}
              />
              <Picker
                label="Labels"
                none="Label"
                icon="plus"
                several
                search="Find a label"
                nothing="There is no such label. A team’s labels are made in its settings."
                off={off}
                choices={labels.map(({ id, name: of, group, color: dot }) => ({ id, name: of, icon: <LabelDot color={dot} />, ...(group !== null && { group }) }))}
                value={[...has.now]}
                onChange={pickLabels}
              />
            </div>
          </SettingsLine>
          <SettingsLine name="From, to">
            <DayRange
              label="From, to"
              {...days.now}
              today={today}
              onChange={pickDays}
              // It has a width of its own, so what hangs on it stays where it is while the words change.
              button={
                <Button icon="calendar" size="medium" off={off}>
                  <span className="unseen">From, to: </span>
                  <span className="project-set-days"><Days {...days.now} /></span>
                </Button>
              }
            />
          </SettingsLine>
          <SettingsLine name="Who leads it">
            <div className="project-set-row">
              {/* Whom to ask. Who gives out its work is another choice, and isn't made here. */}
              <LeadPick crew={crew} value={lead.now} off={off} onChange={(to) => { pick<string | null>(lead, 'lead', to) }} />
              {hasName && (
                <>
                  <span className="project-set-word">called here</span>
                  <Text label="What it is called here" writing={shownName} placeholder={project.orchestrator ?? ''} width={190} off={off} isSaving={isSaving} />
                </>
              )}
            </div>
            {hasName && <p className="opened-note">It can have a name that is used only in this project. If this is empty, it keeps its own.</p>}
          </SettingsLine>
          <SettingsLine name="Trash">
            <div className="project-set-row">
              <Button icon="trash" off={off} onPress={onTrash}>Put this project in the trash…</Button>
            </div>
          </SettingsLine>
        </Settings>
      </div>
    </Screen>
  )
}

interface TextProps {
  label: string
  /** It can have several lines: this many at first. Then Enter makes a new one, and ⌘Enter saves. */
  lines?: number
  writing: Writing
  /** Why it can't be empty. Without it, it can. */
  must?: string
  placeholder?: string
  width?: number
  off: string | undefined
  /** Something of this project is on its way. */
  isSaving: boolean
}

/** A text that is saved when its field is left, or with Enter. Until the server has it, it is
    a draft. One that was left half written says so, with the way to save it. */
function Text({ label, lines, writing, must, placeholder, width, off, isSaving }: TextProps) {
  const [isIn, setIn] = useState(false)
  const isMissing = must !== undefined && writing.value.trim() === ''
  return (
    <div
      className="project-set-text"
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || (lines !== undefined && !event.metaKey)) return
        event.preventDefault()
        if (!isMissing && off === undefined) writing.saveShown()
      }}
    >
      <Field
        label={label}
        hideLabel
        look="medium"
        {...(lines !== undefined && { lines })}
        {...(placeholder !== undefined && { placeholder })}
        {...(width !== undefined && { width })}
        value={writing.value}
        off={off}
        error={isMissing ? must : undefined}
        onChange={writing.onChange}
        onFocus={() => {
          setIn(true)
        }}
        onBlur={() => {
          setIn(false)
          if (!isMissing && off === undefined) writing.saveTyped()
        }}
      />
      {writing.isWritten && !isIn && !isMissing && !isSaving && (
        <p className="project-set-unsaved">
          This isn’t saved yet.
          <Button look="text" size="small" off={off} onPress={writing.saveShown}>Save it</Button>
        </p>
      )}
    </div>
  )
}

/** "December 1 to December 30", or what of it there is. */
function Days({ from, to }: Range) {
  if (from === null) return to === null ? 'No days yet' : <>Until <Day on={to} form="plain" /></>
  return <><Day on={from} form="plain" />{to === null ? ', no end yet' : <> to <Day on={to} form="plain" /></>}</>
}
