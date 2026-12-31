import type { PlannedProject as Counted } from '../../wire/PlannedProject.ts'
import type { ProjectUpdate as Said } from '../../wire/ProjectUpdate.ts'
import type { PlannedProject, ProjectUpdate } from '../planning/made-of.ts'

// The overview of a project as the server gives it, in the form that the pages of planning share. Nothing is
// counted here.

/** The end of a project is a plain day: only a milestone can be due "in March". */
export const plannedOf = ({ milestones, ...rest }: Counted): PlannedProject => ({ ...rest, due_by: 'day', steps: milestones })

export const updateOf = ({ late, ...rest }: Said): ProjectUpdate => ({ ...rest, late_steps: late })
