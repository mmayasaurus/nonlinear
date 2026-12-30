import { faintColors, rainyColors } from '../theme/made-up.ts'
import { usualWhole } from '../screens/appearance/wear.ts'
import type { Emoji, Favorite, FavoriteFolder, FilledIn, OwnField, OwnFont, SavedLook, Snoozed, WholeLook } from '../screens/yours/made-of.ts'
import type { OnShiftAgent } from '../screens/shell/settings-find.ts'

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

export const folders: readonly FavoriteFolder[] = [
  { id: 1, name: 'Every morning', position: 1 },
  { id: 2, name: 'Ideas for later', position: 2 },
]

const favorite = (id: number, kind: Favorite['kind'], name: string, folder: number | null, position: number, more: Partial<Favorite> = {}): Favorite => ({
  id, kind, name, href: `/favorite/${String(id)}`, folder, position, ...more,
})

export const favorites: readonly Favorite[] = [
  favorite(1, 'view', 'Needs me today', 1, 1, { icon: 'sun', color: 'prog', count: 6 }),
  favorite(2, 'issue', 'Bring issues over from the old tracker', 1, 2, { status_kind: 'progress', flag: 'stuck' }),
  favorite(3, 'doc', 'How claims work', 1, 3, { color: 'rev' }),
  favorite(4, 'label', 'Import', 2, 1, { color: 'prog' }),
  favorite(5, 'crew', 'agent-a', 2, 2),
  favorite(6, 'project', 'Phone app', 2, 3, { color: 'rev' }),
  favorite(7, 'issue', 'Show who read a decision', 2, 4, { status_kind: 'todo' }),
]

export const onShift: readonly OnShiftAgent[] = [
  { id: 1, name: 'agent-a', portrait: 'sheep-white', state: 'Working', color: 'mut', loud: false, href: '/crew/1' },
  { id: 2, name: 'agent-b', portrait: 'sheep-brown', state: 'Working', color: 'mut', loud: false, href: '/crew/2' },
  { id: 3, name: 'agent-c', portrait: 'sheep-four-horns', state: 'Waiting on you', color: 'ask', loud: true, href: '/crew/3' },
  { id: 4, name: 'agent-d', portrait: 'skein-yellow', state: 'Stuck', color: 'stuck', loud: true, href: '/crew/4' },
  { id: 5, name: 'agent-e', portrait: null, state: 'Working', color: 'mut', loud: false, href: '/crew/5' },
]

const whole = (more: Partial<WholeLook>): WholeLook => ({ ...usualWhole, ...more })
export const rainy = whole({ own: { fleece: rainyColors } })
export const savedLooks: readonly SavedLook[] = [
  { id: 1, name: 'Rainy Sunday', look: rainy },
  { id: 2, name: 'Paper and ink', look: whole({ theme: 'black-sheep', fonts: { docs: { built: 'literata' } }, rows: 'compact' }) },
  { id: 3, name: 'Night shift', look: whole({ theme: 'indigo', icons: 'yarn' }) },
]
/** Three of its colors can't be read. */
export const faint = whole({ own: { fleece: faintColors } })
export const manyFonts = whole({
  fonts: { head: { built: 'shantell-sans' }, side: { built: 'nunito' }, docs: { built: 'literata' }, button: { built: 'lexend' } },
})
/** Drawn with a font that every Mac has, because no file of somebody's own is in here. */
export const ownFonts: readonly OwnFont[] = [{ id: 12, name: 'By hand', files: [{ sha: 'a1', weight: [400, 400], italic: false }] }]
