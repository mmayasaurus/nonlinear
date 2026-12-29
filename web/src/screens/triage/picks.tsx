import type { ReactNode } from 'react'
import { LabelDot, priorities, PriorityMark, priorityName, ProjectMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Picker } from '../../parts/picker.tsx'
import type { Change } from '../../wire/Change.ts'
import { useAsSeen } from '../issue/as-seen.ts'
import { onAndOff, pickedLabels } from '../issues/edits.ts'
import { OWNER } from '../issues/words.tsx'
import type { Need } from './made-of.ts'
import type { ShownProps } from './shown.tsx'

/** "None" is a choice too, with a name that no other one has. */
const NONE = ' none'
const NO_PROJECT = 0

/** What the issue is set to, in the row of New issue. A change says what was shown when its
    choices opened, so that the server can ask if somebody else has changed it since. */
export function Picks({ issue, team, known, types, onEdit, off }: Pick<ShownProps, 'issue' | 'team' | 'known' | 'types' | 'onEdit' | 'off'>) {
  const { id, type, project, priority, labels, owners } = issue
  const seen = { type: useAsSeen(type), project: useAsSeen(project), priority: useAsSeen(priority) }
  const edit = (change: Change) => {
    onEdit([{ what: { issue: id }, changes: [change] }])
  }
  const pick = <T extends string | number | null>(field: 'type' | 'project' | 'priority', now: T, to: T) => {
    if (now !== to) edit({ field, from: seen[field].from, to })
  }
  const all = type === null || types.includes(type) ? types : [type, ...types]
  const ofTeam = <L extends { team: string | null }>(some: readonly L[]) => some.filter((one) => one.team === null || one.team === team.prefix)
  return (
    <div className="triage-picks">
      <Place need="type">
        <Picker
          label="Type"
          none="Type"
          icon="shape"
          off={off}
          choices={[{ id: NONE, name: 'No type' }, ...all.map((name) => ({ id: name, name, icon: 'shape' as const }))]}
          value={type}
          onOpenChange={seen.type.onOpenChange}
          onChange={(to) => {
            pick('type', type, to === NONE ? null : to)
          }}
        />
      </Place>
      <Place need="project">
        <Picker
          label="Project"
          none="Project"
          icon="folder"
          off={off}
          choices={[
            { id: NO_PROJECT, name: 'No project' },
            ...ofTeam(known.projects).map(({ id, name, color }) => ({ id, name, icon: <ProjectMark color={color} size={15} /> })),
          ]}
          value={project}
          onOpenChange={seen.project.onOpenChange}
          onChange={(to) => {
            pick('project', project, to === NO_PROJECT ? null : to)
          }}
        />
      </Place>
      <Picker
        label="Label"
        none="Label"
        icon="tag"
        several
        search="Find a label"
        off={off}
        choices={ofTeam(known.labels).map(({ id, name, color, group }) => ({ id, name, icon: <LabelDot color={color} />, ...(group !== null && { group }) }))}
        value={labels}
        onChange={(now) => {
          // What was shown goes along: a label of the same group that came meanwhile is asked about.
          edit({ field: 'labels', from: { add: labels, remove: [] }, to: onAndOff(labels, pickedLabels(known.labels, now, labels)) })
        }}
      />
      <Place need="priority">
        <Picker
          label="Priority"
          none="Priority"
          icon={<PriorityMark level={0} size={14} silent />}
          off={off}
          choices={priorities.map((level) => ({ id: level, name: priorityName(level), icon: <PriorityMark level={level} size={14} silent /> }))}
          value={priorities.find((level) => level === priority && level !== 0) ?? null}
          onOpenChange={seen.priority.onOpenChange}
          onChange={(to) => {
            pick('priority', priority, to)
          }}
        />
      </Place>
      <Picker
        label="Owner"
        none="Owner"
        icon="person"
        several
        off={off}
        choices={[
          { id: OWNER, name: 'You', icon: <Portrait name="You" owner size={18} silent /> },
          ...known.crew.map(({ name, portrait }) => ({ id: name, name, icon: <Portrait name={name} face={portrait} size={18} silent /> })),
        ]}
        value={owners}
        onChange={(now) => {
          edit({ field: 'owners', from: null, to: onAndOff(owners, now) })
        }}
      />
    </div>
  )
}

/** Where the focus goes if this is what is missing. */
function Place({ need, children }: { need: Need; children: ReactNode }) {
  return <span className="triage-pick" data-need={need}>{children}</span>
}
