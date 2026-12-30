import type { NewProject } from '../../wire/NewProject.ts'
import { markColors } from './pieces.tsx'

// Several projects out of one pasted text. Nothing here adds one: that is for the owner to press.

export interface Listed {
  name: string
  goal: string
}

/** Each part between two empty lines is a project: its name, and below it what it is for. Without
    an empty line each line is a name. A name that comes twice counts once. */
export function projectsIn(text: string): Listed[] {
  const lines = text.split(/\r\n?|\n/).map((line) => line.trim())
  const parts = lines.join('\n').trim().split(/\n{2,}/)
  const all = parts.length > 1
    ? parts.map((part) => part.split('\n')).map(([name = '', ...goal]) => ({ name, goal: goal.join('\n') }))
    : lines.filter((line) => line !== '').map((name) => ({ name, goal: '' }))
  return all.filter(({ name }, at) => all.findIndex((other) => other.name === name) === at)
}

/** As they are made. The marks take turns, so that one tells them apart in the sidebar. */
export function asNew(team: string, listed: readonly Listed[]): NewProject[] {
  return listed.map(({ name, goal }, at) => ({
    team, name, goal, color: markColors[at % markColors.length] ?? null, state: null, priority: 0, lead: null, starts_on: null, due_on: null,
  }))
}
