import { useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { colorName, LabelDot, pickedColors, priorities, PriorityMark, priorityName } from '../../icons/marks.tsx'
import { Day } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { DayRange } from '../../parts/day-pick.tsx'
import { Field } from '../../parts/field.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { LabelView } from '../../wire/LabelView.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { Screen } from '../panes/panes.tsx'
import { Problem, useSending, type Drafts } from '../panes/sending.tsx'
import { LeadPick, MarkPick } from './pieces.tsx'

type Changed = 'name' | 'goal' | 'color' | 'state' | 'priority' | 'labels' | 'starts_on' | 'due_on' | 'lead' | 'shown_name'
/** One field: what stood there, and what should. As `Change` in `web/src/wire/`, but typed. The
    labels are all that it has now, by their numbers. */
export type ProjectChange = { [F in Changed]: { field: F; from: ProjectView[F]; to: ProjectView[F] } }[Changed]

export interface ProjectSettingsProps extends Drafts {
  project: ProjectView
  crew: readonly CrewView[]
  /** Those of its team, and those of every team. */
  labels: readonly LabelView[]
  /** Several at once belong together: a beginning and an end. */
  onChange: (changes: ProjectChange[]) => Promise<void>
  /** Asks first. */
  onTrash: () => void
  off?: string | undefined
}

interface Range {
  from: string | null
  to: string | null
}

const states = [
  { id: 'planned', name: 'Planned' },
  { id: 'started', name: 'Started' },
  { id: 'paused', name: 'Paused' },
  { id: 'completed', name: 'Completed' },
  { id: 'canceled', name: 'Canceled' },
] as const

const rows = ['name', 'goal', 'color', 'state', 'priority', 'labels', 'days', 'lead', 'shown_name'] as const
type Row = (typeof rows)[number]

/** A project's settings. Each change is saved at once, and a text when its field is left. */
export function ProjectSettings({ project, crew, labels, onChange, onTrash, off, drafts, onDraft }: ProjectSettingsProps) {
  const { send, stateOf } = useSending()
  const keyOf = (row: Row) => `project-${String(project.id)}-${row}`
  // The end is chosen right after the beginning, maybe before the server has that one.
  const [picked, setPicked] = useState<Range | null>(null)
  const days = picked ?? { from: project.starts_on, to: project.due_on }
  const pickDays = (now: Range) => {
    const changes: ProjectChange[] = []
    if (now.from !== days.from) changes.push({ field: 'starts_on', from: days.from, to: now.from })
    if (now.to !== days.to) changes.push({ field: 'due_on', from: days.to, to: now.to })
    if (changes.length === 0 || off !== undefined) return
    setPicked(now)
    const known = () => {
      setPicked((last) => (last === now ? null : last))
    }
    send(keyOf('days'), () => onChange(changes).finally(known), undefined, true)
  }
  const change = (row: Row, ...changes: ProjectChange[]) => {
    if (off === undefined) send(keyOf(row), () => onChange(changes), undefined, true)
  }
  const says = rows.some((row) => stateOf(keyOf(row)).isSending)
    ? 'Saving…'
    : rows.some((row) => stateOf(keyOf(row)).problem !== undefined || drafts[keyOf(row)] !== undefined)
      ? 'Not everything is saved'
      : 'Everything is saved'
  const isSaved = says === 'Everything is saved'
  const color = pickedColors.find((one) => one === project.color)

  /** A text that is saved when its field is left, or with Enter. Until then it is a draft. */
  const text = (field: 'name' | 'goal' | 'shown_name', label: string, more: { placeholder?: string; width?: number }) => {
    const key = keyOf(field)
    const saved = project[field] ?? ''
    const now = drafts[key] ?? saved
    const isMissing = field === 'name' && now.trim() === ''
    const save = () => {
      if (drafts[key] === undefined || isMissing || off !== undefined) return
      const to = now.trim()
      if (to === saved) {
        onDraft(key, null)
        return
      }
      const changes: ProjectChange =
        field === 'shown_name' ? { field, from: project.shown_name, to: to === '' ? null : to } : { field, from: saved, to }
      send(key, () => onChange([changes]), () => {
        onDraft(key, null)
      })
    }
    return (
      <Field
        label={label}
        hideLabel
        look="medium"
        {...more}
        value={now}
        off={off}
        isReadOnly={stateOf(key).isSending}
        error={isMissing ? 'A project needs a name. Until it has one, the old one stays.' : undefined}
        onChange={(typed) => {
          onDraft(key, typed)
        }}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === 'Enter') save()
          else event.continuePropagation()
        }}
      />
    )
  }
  const line = (name: string, inside: ReactNode, ...of: Row[]) => (
    <Line name={name} problems={of.map((row) => ({ row, problem: stateOf(keyOf(row)).problem }))}>{inside}</Line>
  )

  return (
    <Screen
      title={`Settings of ${project.name}`}
      right={
        <p role="status" className="settings-saved">
          {isSaved && <Icon name="check" size={15} />}
          {says}
        </p>
      }
    >
      <Scroller label="Settings" className="settings">
        <div className="settings-lines">
          {line('Name', text('name', 'Name', { width: 300 }), 'name')}
          {line('What it is for', text('goal', 'What it is for', {}), 'goal')}
          {line(
            'Mark',
            <div className="settings-row">
              <MarkPick value={project.color} off={off} onChange={(to) => { change('color', { field: 'color', from: project.color, to }) }} />
              <span className="settings-word">{color ? colorName(color) : 'None yet'}</span>
            </div>,
            'color',
          )}
          {line(
            'State',
            <Segments
              label="State"
              choices={states}
              value={states.find(({ id }) => id === project.state)?.id ?? 'planned'}
              off={off}
              onChange={(to) => { change('state', { field: 'state', from: project.state, to }) }}
            />,
            'state',
          )}
          {line(
            'Priority, labels',
            <div className="settings-row">
              <Picker
                label="Priority"
                none="No priority"
                off={off}
                choices={priorities.map((level) => ({ id: level, name: priorityName(level), icon: <PriorityMark level={level} size={14} silent /> }))}
                value={priorities.find((level) => level === project.priority) ?? 0}
                onChange={(to) => { change('priority', { field: 'priority', from: project.priority, to }) }}
              />
              <Picker
                label="Labels"
                none="Label"
                icon="plus"
                several
                search="Find a label"
                nothing="There is no such label. A team’s labels are made in its settings."
                off={off}
                choices={labels.map(({ id, name, group, color: of }) => ({ id, name, icon: <LabelDot color={of} />, ...(group !== null && { group }) }))}
                value={project.labels}
                onChange={(to) => { change('labels', { field: 'labels', from: project.labels, to: to.toSorted((a, b) => a - b) }) }}
              />
            </div>,
            'priority', 'labels',
          )}
          {line(
            'From, to',
            <DayRange
              label="From, to"
              {...days}
              onChange={pickDays}
              // It has a width of its own, so what hangs on it stays where it is while the words change.
              button={
                <Button icon="calendar" size="medium" off={off}>
                  <span className="unseen">From, to: </span>
                  <span className="settings-days"><Days {...days} /></span>
                </Button>
              }
            />,
            'days',
          )}
          {line(
            'Who leads it',
            <>
              <div className="settings-row">
                <LeadPick crew={crew} value={project.lead} off={off} onChange={(to) => { change('lead', { field: 'lead', from: project.lead, to }) }} />
                {project.lead !== null && project.lead === project.orchestrator && (
                  <>
                    <span className="settings-word">called here</span>
                    {text('shown_name', 'What it is called here', { placeholder: project.lead, width: 190 })}
                  </>
                )}
              </div>
              {project.lead !== null && project.lead === project.orchestrator && (
                <p className="opened-note">It can have a name that is used only in this project. If this is empty, it keeps its own.</p>
              )}
            </>,
            'lead', 'shown_name',
          )}
          {line('Trash', <Button icon="trash" off={off} onPress={onTrash}>Put this project in the trash…</Button>)}
        </div>
      </Scroller>
    </Screen>
  )
}

function Line({ name, problems, children }: { name: string; problems: { row: Row; problem: string | undefined }[]; children: ReactNode }) {
  return (
    <div className="settings-line">
      <h2>{name}</h2>
      <div>
        {children}
        {problems.map(({ row, problem }) => <Problem key={row}>{problem}</Problem>)}
      </div>
    </div>
  )
}

/** "December 1 to December 30", or what of it there is. */
function Days({ from, to }: Range) {
  if (from === null) return to === null ? 'No days yet' : <>Until <Day on={to} form="plain" /></>
  return <><Day on={from} form="plain" />{to === null ? ', no end yet' : <> to <Day on={to} form="plain" /></>}</>
}
