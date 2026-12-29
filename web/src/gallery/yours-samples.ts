import type { Emoji, FilledIn, OwnField, Snoozed } from '../screens/yours/made-of.ts'

// Made-up data for the pages that make Nonlinear one's own. Nobody and nothing in here is real.

/** At this hour of a day so many days from now. */
export const dayAway = (days: number, hour = 8): number => {
  const then = new Date()
  then.setDate(then.getDate() + days)
  return then.setHours(hour, 0, 0, 0)
}

/** A few of them. The app gets all, with their names, from a file that it brings along. */
export const emoji: readonly Emoji[] = [
  { emoji: '🐑', name: 'Ewe', words: ['sheep', 'wool', 'animal'] },
  { emoji: '🐏', name: 'Ram', words: ['sheep', 'horns', 'animal'] },
  { emoji: '🚀', name: 'Rocket', words: ['ship', 'fast', 'space'] },
  { emoji: '🧶', name: 'Yarn', words: ['wool', 'knit', 'ball'] },
  { emoji: '🧵', name: 'Thread', words: ['sew', 'needle'] },
  { emoji: '🎂', name: 'Birthday cake', words: ['party', 'sweet'] },
  { emoji: '✨', name: 'Sparkles', words: ['shiny', 'new', 'star'] },
  { emoji: '🤔', name: 'Thinking face', words: ['hmm', 'wonder'] },
  { emoji: '💯', name: 'Hundred points', words: ['100', 'perfect'] },
  { emoji: '🐢', name: 'Turtle', words: ['slow', 'animal'] },
  { emoji: '🔥', name: 'Fire', words: ['hot', 'flame'] },
  { emoji: '👏', name: 'Clapping hands', words: ['applause', 'bravo'] },
]

const field = (id: number, name: string, kind: OwnField['kind'], agents_may_set: boolean, choices: OwnField['choices'] = []): OwnField => ({
  id, team: 'TST', name, kind, choices, agents_may_set, position: id,
})

export const fields: readonly OwnField[] = [
  field(1, 'How much it helps', 'one_of', true, [
    { id: 11, name: 'A lot', color: 'done', position: 1 },
    { id: 12, name: 'Some', color: 'rev', position: 2 },
    { id: 13, name: 'A little', color: 'mut', position: 3 },
  ]),
  field(2, 'Hours saved', 'number', true),
  field(3, 'Show me first', 'yes_no', false),
  field(4, 'Where to read more', 'link', true),
  field(5, 'Who asked for it', 'text', false),
]

/** The two kinds that the drawing has no example of. */
export const moreFields: readonly OwnField[] = [
  field(6, 'Try it on', 'date', true),
  field(7, 'Good for', 'some_of', true, [
    { id: 71, name: 'New people', color: 'prog', position: 1 },
    { id: 72, name: 'The phone', color: 'rev', position: 2 },
    { id: 73, name: 'Big teams', color: 'check', position: 3 },
  ]),
]

export const filled: FilledIn = {
  2: { value: 4, by: 'agent-b' },
  3: { value: true, by: 'owner' },
  4: { value: 'https://example.com/how-claims-work', by: 'owner' },
}

export const asleep = (): [string, Snoozed][] => [
  ['TST-17', { until: dayAway(5) }],
  ['TST-36', { until: dayAway(7) }],
  ['TST-13', { until: null }],
  ['TST-16', { until: null }],
  ['TST-25', { until: dayAway(19) }],
]
