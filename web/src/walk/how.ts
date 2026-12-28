import type { CheckSaid } from '../wire/CheckSaid.ts'
import type { Fail } from '../wire/Fail.ts'
import type { Step } from '../wire/Step.ts'
import type { Walk } from '../wire/Walk.ts'

/** Which page of a walk is open. `half`: it was stopped, and somebody opened it again. */
export type WalkPage = { on: 'before' } | { on: 'half' } | { on: 'step'; step: string } | { on: 'sheet' } | { on: 'done' }

/** How far a walk has come. */
export interface SoFar {
  /** The steps that are done, by their `id`, and when. */
  done: Readonly<Record<string, number>>
  /** What the last look at a step said. A step that nobody has looked at since the walk was
      opened isn't in it. */
  said: Readonly<Record<string, CheckSaid>>
}

/** How a step stands. `checked` is the only one that is ever green. `said`: the person said so. */
export type How = 'todo' | 'said' | 'checked' | 'failed' | 'cant_tell'

/** What only the person can know is never `checked`, whatever a look says. And where Nonlinear
    looks, the last look counts more than what worked before: the world went on meanwhile. */
export function howIs(step: Step, { done, said }: SoFar): How {
  const isDone = done[step.id] !== undefined
  if ('you_say' in step.check) return isDone ? 'said' : 'todo'
  const last = said[step.id]
  if (last === undefined) return isDone ? 'checked' : 'todo'
  if (last === 'not_yet') return 'todo'
  if ('works' in last) return 'checked'
  return 'failed' in last ? 'failed' : 'cant_tell'
}

export function isDone(how: How): boolean {
  return how === 'said' || how === 'checked'
}

const unplanned: Fail = {
  kind: 'other',
  words: 'It didn’t work.',
  probably: 'Nonlinear doesn’t know this answer.',
  try_first: 'Look again in a minute.',
}

/** What it says about a failure. One that nobody planned for is "other", the last one. */
export function failOf({ fails }: Step, kind: string): Fail {
  return fails.find((one) => one.kind === kind) ?? fails.at(-1) ?? unplanned
}

/** A text of a walk in its pieces: words, and signs that stood between two backticks. */
export function wordsOf(text: string): { is: 'words' | 'signs'; text: string }[] {
  return text
    .split(/(`[^`]+`)/)
    .map((piece, i) => (i % 2 === 1 ? { is: 'signs' as const, text: piece.slice(1, -1) } : { is: 'words' as const, text: piece }))
    .filter((piece) => piece.text !== '')
}

/** Where the first sentence ends. A point between two backticks ends nothing. */
function firstEnd(text: string): number {
  let isSigns = false
  for (let at = 0; at < text.length; at++) {
    const sign = text[at] ?? ''
    if (sign === '`') isSigns = !isSigns
    if (!isSigns && '.?!'.includes(sign) && /^\s/.test(text.slice(at + 1))) return at + 1
  }
  return text.length
}

/** The first sentence, which is the name of a step or of a failure. Without its point. */
export function nameOf(text: string): string {
  return text.slice(0, firstEnd(text)).replace(/\.$/, '')
}

/** What comes after the name. */
export function restOf(text: string): string {
  return text.slice(firstEnd(text)).trim()
}

/** What only the person can say after the last look, such as "I took the key away". It doesn't
    hold anything up, so it stands on the last page, below what works. */
export function atTheEnd({ steps }: Walk): Step[] {
  const last = steps.findLastIndex(({ check }) => 'looks' in check)
  return last === -1 ? [] : steps.slice(last + 1)
}

export function pageAfter(walk: Walk, step: string): WalkPage {
  const next = walk.steps[walk.steps.findIndex(({ id }) => id === step) + 1]
  return next === undefined || atTheEnd(walk).includes(next) ? { on: 'done' } : { on: 'step', step: next.id }
}

export function pageBefore({ steps }: Walk, step: string): WalkPage {
  const before = steps[steps.findIndex(({ id }) => id === step) - 1]
  return before === undefined ? { on: 'before' } : { on: 'step', step: before.id }
}
