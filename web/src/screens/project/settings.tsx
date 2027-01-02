import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { colorName, LabelDot, pickedColors, priorities, PriorityMark, priorityName } from '../../icons/marks.tsx'
import { Day } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { DayRange } from '../../parts/day-pick.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { TextLink } from '../../parts/link.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Segments } from '../../parts/segments.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { Change } from '../../wire/Change.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { LabelView } from '../../wire/LabelView.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { onAndOff, pickedLabels } from '../issues/edits.ts'
import { useGoesOn } from '../panes/goes-on.ts'
import { Screen } from '../panes/panes.tsx'
import { SavedText } from '../panes/saved-text.tsx'
import type { FromStore } from '../panes/store.ts'
import { More, Section, Setting } from '../settings/section.tsx'
import { addressOf } from '../shell/screen.ts'
import { TeamPage } from '../team/step.tsx'
import { LeadPick, MarkPick } from './pieces.tsx'

export interface ProjectSettingsProps extends Pick<FromStore, 'useField' | 'edit' | 'useUnsaved'> {
  permission?: ReactNode
  contextSettings?: ReactNode
  longChat?: ReactNode
  /** Who may review its work, and the way to the team's reviews. */
  reviews?: ReactNode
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

function Inside({ project, permission, contextSettings, longChat, reviews, crew, labels, today, onTrash, off, useField, edit, useUnsaved }: ProjectSettingsProps) {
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
  const isSaving = unsaved.some(({ state: is }) => is === 'saving' || is === 'said')
  const says = isSaving ? 'Saving…' : unsaved.length > 0 || [name, goal, shownName].some(({ isWritten }) => isWritten) ? 'Not everything is saved' : 'Everything is saved'
  const mark = pickedColors.find((one) => one === color.now)
  const hasName = project.orchestrator !== null && lead.now === project.orchestrator

  return (
    <Screen
      title={`${project.name} settings`}
      right={<>
        <TextLink href={addressOf('/project/:project/:page?', { project: project.id })}>Back to project</TextLink>
        <p role="status" className="project-saved">
          {says === 'Everything is saved' && <Icon name="check" size={15} />}
          {says}
        </p>
      </>}
    >
      <div ref={box} className="project-settings">
        <YouWereWriting
          drafts={shownName.isWritten ? { shown_name: { from: project.shown_name ?? '', text: shownName.value } } : {}}
          gone={() => hasName ? null : 'a name for the lead of this project'}
          write={(_, text) => { shownName.onChange(text) }}
          throwAway={shownName.reset}
        />
        <TeamPage place="project-settings">
          <Section name="Details">
            <Setting id="project-name" name="Name">
              <SavedText label="Name" writing={name} must="Enter a project name. Until then, the current name won’t change." width={300} off={off} isSaving={isSaving} />
            </Setting>
            <Setting id="project-description" name="Description" wide>
              <SavedText label="Description" lines={1} writing={goal} off={off} isSaving={isSaving} />
            </Setting>
            <Setting id="project-state" name="State">
              <Segments
                label="State"
                choices={states}
                value={states.find(({ id }) => id === state.now)?.id ?? 'planned'}
                off={off}
                onChange={(to) => { pick<string>(state, 'state', to) }}
              />
            </Setting>
            <Setting id="project-dates" name="Dates">
              <DayRange
                label="Dates"
                {...days.now}
                today={today}
                onChange={pickDays}
                // It has a width of its own, so what hangs on it stays where it is while the words change.
                button={
                  <Button icon="calendar" size="medium" off={off}>
                    <span className="unseen">Dates: </span>
                    <span className="project-set-days"><Days {...days.now} /></span>
                  </Button>
                }
              />
            </Setting>
            <Setting id="project-lead" name="Lead">
              {/* Whom to ask. Who gives out its work is another choice, and isn't made here. */}
              <LeadPick crew={crew} value={lead.now} off={off} onChange={(to) => { pick<string | null>(lead, 'lead', to) }} />
            </Setting>
            <More count={hasName ? 4 : 3} about={`Color, priority, ${hasName ? 'labels, and the project lead’s name' : 'and labels'}`} isBegun={shownName.isWritten}
              holds={['project-color', 'project-priority', 'project-labels', 'project-lead-name']}>
              <Setting id="project-color" name="Color">
                <MarkPick value={color.now} off={off} onChange={(to) => { pick<string | null>(color, 'color', to) }} />
                <span className="project-set-word">{mark ? colorName(mark) : 'None yet'}</span>
              </Setting>
              <Setting id="project-priority" name="Priority">
                <Picker
                  label="Priority"
                  none="No priority"
                  caret
                  side="bottom end"
                  off={off}
                  choices={priorities.map((level) => ({ id: level, name: priorityName(level), icon: <PriorityMark level={level} size={14} silent /> }))}
                  value={priorities.find((level) => level === priority.now) ?? 0}
                  onChange={(to) => { pick<number>(priority, 'priority', to) }}
                />
              </Setting>
              <Setting id="project-labels" name="Labels">
                <Picker
                  label="Labels"
                  none="Label"
                  icon="plus"
                  several
                  side="bottom end"
                  search="Find a label"
                  nothing="No matching labels. Create labels in Team settings > Issue fields > Labels."
                  off={off}
                  choices={labels.map(({ id, name: of, group, color: dot }) => ({ id, name: of, icon: <LabelDot color={dot} />, ...(group !== null && { group }) }))}
                  value={[...has.now]}
                  onChange={pickLabels}
                />
              </Setting>
              {hasName && <Setting id="project-lead-name" name="Lead’s name in this project" hint="Give the agent a name for this project only. Leave it blank to keep the original name.">
                <SavedText label="Lead’s name in this project" writing={shownName} placeholder={project.orchestrator ?? ''} width={190} off={off} isSaving={isSaving} />
              </Setting>}
            </More>
          </Section>
          {permission && <Section name="Permissions" setting="project-permissions" bare>{permission}</Section>}
          {(contextSettings ?? longChat) && <Section name="Chats and memory" setting="project-chats" bare>{contextSettings}{longChat}</Section>}
          {reviews && <Section name="Reviews" setting="project-reviews">{reviews}</Section>}
          <Section name="Trash">
            <Setting id="project-trash" name="Move project to Trash" hint="You can restore it.">
              <Button icon="trash" off={off} onPress={onTrash}>Move project to Trash…</Button>
            </Setting>
          </Section>
        </TeamPage>
      </div>
    </Screen>
  )
}

/** "December 1 to December 30", or what of it there is. */
function Days({ from, to }: Range) {
  if (from === null) return to === null ? 'No days yet' : <>Until <Day on={to} form="plain" /></>
  return <><Day on={from} form="plain" />{to === null ? ', no end yet' : <> to <Day on={to} form="plain" /></>}</>
}
