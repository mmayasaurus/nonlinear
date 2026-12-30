import type { NewProject } from '../../wire/NewProject.ts'
import { markColors } from './pieces.tsx'

// Several projects out of one pasted text. Nothing here adds one: that is for the owner to press.

export interface Listed {
  name: string
  goal: string
}

/** Two names are the same project to the owner if only capitals or blanks differ. The server lets a
    team have two of one name, so nobody else looks. */
export const nameKey = (name: string) => name.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean).join(' ')

const LONGEST = 100
const letters = (name: string) => Array.from(name).length

/** What is wrong with a name, in the server's rules, or nothing. Said before the first one is added,
    so that no list is half done because of a name further down. */
export function wrongWith(name: string): string | undefined {
  if (letters(name) > LONGEST) return `This name has ${String(letters(name))} letters. It can have ${String(LONGEST)} at most.`
  if (name.includes('\t')) return 'There is a tab in this name. Put a blank in its place.'
  // Marks of control, line breaks that don't look like any, and characters without a width.
  if (/[\p{Cc}\u2028\u2029\u200B\u2060\uFEFF\u202A-\u202E\u2066-\u2069]/u.test(name)) return 'There is something in this name that can’t be seen. Write it by hand.'
  return undefined
}

/** Whether this can't be meant as a name: a sentence, or longer than any name. */
const isGoal = (line: string) => /[.!?]$/.test(line) || letters(line) > LONGEST

/** Each part between two empty lines is a project: its name, and below it what it is for. Without
    an empty line in between, each line is a name, unless the ones below the first are no names.
    Empty lines at the end say nothing. A name that comes twice counts once. */
export function projectsIn(text: string): Listed[] {
  const lines = text.replace(/\r\n?/g, '\n').trimEnd().split('\n').map((line) => line.trim())
  const parts: string[][] = [[]]
  for (const line of lines) {
    if (line !== '') parts.at(-1)?.push(line)
    else if (parts.at(-1)?.length !== 0) parts.push([])
  }
  const [first = [], ...others] = parts
  const isOne = others.length > 0 || first.slice(1).some(isGoal)
  const all = isOne
    ? parts.filter((part) => part.length > 0).map(([name = '', ...goal]) => ({ name, goal: goal.join('\n') }))
    : first.map((name) => ({ name, goal: '' }))
  return all.filter(({ name }, at) => all.findIndex((other) => nameKey(other.name) === nameKey(name)) === at)
}

/** As they are made. The marks take turns, so that one tells them apart in the sidebar. */
export function asNew(team: string, listed: readonly Listed[]): NewProject[] {
  return listed.map(({ name, goal }, at) => ({
    team, name, goal, color: markColors[at % markColors.length] ?? null, state: null, priority: 0, lead: null, starts_on: null, due_on: null,
  }))
}
