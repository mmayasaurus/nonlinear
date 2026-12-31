import { LabelDot, priorities, PriorityMark, priorityName, ProjectMark, type Priority } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import type { PickerChoice } from '../../parts/picker.tsx'
import type { Basics } from '../../wire/Basics.ts'
import { crewOf, YOU } from './draft.ts'
import { isOfTeam } from '../issues/of-team.ts'

// What can be picked for a new issue, in the big window and in the small one.

export const NO_PROJECT = 0

export const projectChoices = (projects: Basics['projects'], team: string): PickerChoice<number>[] =>
  projects.filter((one) => isOfTeam(one, team)).map(({ id, name, color }) => ({ id, name, icon: <ProjectMark color={color} size={15} /> }))

export const priorityChoices = (): PickerChoice<Priority>[] =>
  priorities.map((level) => ({ id: level, name: priorityName(level), icon: <PriorityMark level={level} size={14} silent /> }))

export const ownerChoices = (crew: Basics['crew'], team: string): PickerChoice<string>[] => [
  { id: YOU, name: 'You', icon: <Portrait name="You" owner size={18} silent /> },
  ...crewOf(crew, team).map(({ name, portrait }) => ({ id: name, name, icon: <Portrait name={name} face={portrait} size={18} silent /> })),
]

export const labelChoices = (labels: Basics['labels'], team: string): PickerChoice<number>[] =>
  labels
    .filter((one) => one.team === null || one.team === team)
    .map(({ id, name, color, group }) => ({ id, name, icon: <LabelDot color={color} />, ...(group !== null && { group }) }))
