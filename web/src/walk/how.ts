import type { CheckSaid } from '../wire/CheckSaid.ts'
import type { Fail } from '../wire/Fail.ts'
import type { Step } from '../wire/Step.ts'
import type { Walk } from '../wire/Walk.ts'

/** Which page of a walk is open. `half`: it was stopped, and somebody opened it again. */
export type WalkPage = { on: 'before' } | { on: 'half' } | { on: 'step'; step: string } | { on: 'sheet' } | { on: 'done' }

/** Where the walk stopped, and when if known. */
export type Stopped = { step: string; at?: number }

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
  probably: 'Nonlinear doesn’t recognize this response.',
  try_first: 'Check again in a minute.',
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

/** A text as it really is: each sign that shows as nothing, or turns the writing around, by its
    number, as `Markdown` shows those that were written by theirs. For a text of which it says that
    nothing is left out. The joiners and the forms of emoji stay as they are: real words need them. */
export function withNumbers(text: string): string {
  return text.replace(hidden, (sign) => `&#x${(sign.codePointAt(0) ?? 0).toString(16).toUpperCase()};`)
}
const hidden = /(?!\n|\t|\u200c|\u200d|\p{Variation_Selector})[\p{Cf}\p{Cc}\p{Default_Ignorable_Code_Point}]/gu

/** What the company said, if it said anything. */
export function theirsIn(said: CheckSaid | undefined): string | undefined {
  const theirs = typeof said === 'object' && 'failed' in said ? said.failed.theirs : null
  return theirs === null || theirs.trim() === '' ? undefined : theirs
}

/** Why nothing else can be started now. A look in the middle of putting something up could report
    a failure that is none. */
export function busy({ looking, doing }: { looking: readonly string[]; doing: string | null }): string | undefined {
  if (doing !== null) return 'Not while Nonlinear is working on a step'
  return looking.length > 0 ? 'Not while Nonlinear is looking' : undefined
}

/** What only the person can say after the last look, such as "I took the key away". It doesn't
    hold anything up, so it stands on the last page, below what works. */
export function atTheEnd({ steps }: Walk): Step[] {
  const last = steps.findLastIndex(({ check }) => 'looks' in check)
  return last === -1 ? [] : steps.slice(last + 1)
}

/** The steps with a page of their own. */
export function inTheMiddle(walk: Walk): Step[] {
  const end = atTheEnd(walk)
  return walk.steps.filter((one) => !end.includes(one))
}

/** The page that is really shown. The names of steps stand in a file that a new version of the app
    may change, and what was kept can name one that is gone. Then it goes on at the first step that
    isn't done, and from the beginning if none is. */
export function pageNow(
  walk: Walk, page: WalkPage, stopped: Stopped | undefined, soFar: SoFar,
): { page: WalkPage; stopped: Stopped | undefined } {
  const isThere = (id: string | undefined) => walk.steps.some((one) => one.id === id)
  const asked = page.on === 'step' ? page.step : page.on === 'half' ? stopped?.step : undefined
  if ((page.on !== 'step' && page.on !== 'half') || isThere(asked)) return { page, stopped }
  if (!walk.steps.some((one) => isDone(howIs(one, soFar)))) return { page: { on: 'before' }, stopped }
  const open = inTheMiddle(walk).find((one) => !isDone(howIs(one, soFar)))
  if (!open) return { page: { on: 'done' }, stopped }
  if (page.on === 'step') return { page: { on: 'step', step: open.id }, stopped }
  const times = Object.values(soFar.done)
  const at = stopped?.at ?? (times.length ? Math.max(...times) : undefined)
  return { page, stopped: { step: open.id, at } }
}

export function pageAfter(walk: Walk, step: string): WalkPage {
  const next = walk.steps[walk.steps.findIndex(({ id }) => id === step) + 1]
  return next === undefined || atTheEnd(walk).includes(next) ? { on: 'done' } : { on: 'step', step: next.id }
}

export function pageBefore({ steps }: Walk, step: string): WalkPage {
  const before = steps[steps.findIndex(({ id }) => id === step) - 1]
  return before === undefined ? { on: 'before' } : { on: 'step', step: before.id }
}
