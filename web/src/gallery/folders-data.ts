import type { FolderEntry, Folder, OpenTable, OutsideChange } from '../screens/folders/made-of.ts'
import type { Seen } from '../screens/folders/tree.tsx'
import { later } from '../parts/days.ts'
import { now, today } from './docs-data.ts'

// A made-up folder of the Mac for `gallery.html?only=folders`.

const MIN = 60_000
const DAY = 24 * 60 * MIN

export const notes: Folder = { id: 1, name: 'Notes', path: '~/Documents/Notes', write: true, agents: 'no', agents_see_keys: false, project: null, away: null }
export const oldNotes: Folder = { ...notes, id: 2, name: 'Old notes', path: '/Volumes/Blue disk/Old notes', away: { disk: 'Blue disk', seen_at: now - 8 * DAY } }

const entry = (path: string, kind: FolderEntry['kind'], daysAgo: number, count: number | null = null): FolderEntry => ({
  path, kind, count, at: now - daysAgo * DAY - 5 * MIN, name: path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, ''),
})
export const seen: Seen = {
  '': [entry('Daily', 'folder', 0, 31), entry('Work', 'folder', 0, 7), entry('Reading', 'folder', 9, 12), entry('Recipes', 'folder', 40, 96), entry('Read me first.md', 'note', 80)],
  Work: [
    entry('Work/Ideas for the phone.md', 'note', 0), entry('Work/What I told the others.md', 'note', 1), entry('Work/Colors.md', 'note', 17), entry('Work/costs.csv', 'table', 0, 14),
    entry('Work/count-words.js', 'text', 29), entry('Work/old-logo.png', 'picture', 57), entry('Work/keys.env', 'keys', 71),
  ],
}
/** What comes once somebody looks into them. */
export const unseen: Seen = {
  Daily: [entry('Daily/Monday.md', 'note', 1), entry('Daily/Old', 'folder', 90, 2)],
  'Daily/Old': [entry('Daily/Old/Tuesday.md', 'note', 90), entry('Daily/Old/Colors.md', 'note', 91)],
  Reading: [], Recipes: [entry('Recipes/Bread.md', 'note', 40)],
}
/** A script whose name turns its last letters around, so that it looks like a picture. */
export const turned: FolderEntry = entry('Work/photo\u202Egnp.js', 'text', 1)
/** A folder whose name has a line break in it: valid on a Mac, and no separator. */
export const withBreak: FolderEntry = entry('Work\nOld', 'folder', 2, 1)
export const unseenWithBreak: Seen = { 'Work\nOld': [entry('Work\nOld/Inside.md', 'note', 2)] }
export const seenOld: Seen = {
  '': [entry('Before 2024', 'folder', 300, 38), entry('How we chose the name.md', 'note', 255), entry('First sketches.md', 'note', 262), entry('What went wrong in spring.md', 'note', 213)],
}

const LOCKED = 'On the locked screen it says who asks, and never what.'
export const PRESS = 'One press answers, and the phone can stay locked.'
const ideasOf = (last: readonly string[]) =>
  [
    '---', 'tags: [phone, ideas]', `created: ${later(today, { days: -29 })}`, '---', '', 'What I want to do from the couch, without opening the Mac.', '',
    '# First', '', '- [x] Answer a question of an agent', '- [x] See who is stuck', '- [ ] Write down an idea by talking', '',
    '# Later', '', 'It should look like the Mac, see [[Colors]]. The list of issues can stay short: only what waits on me.', '', ...last.flatMap((one) => [one, '']),
  ].join('\n')
export const ideas = ideasOf([LOCKED])
/** After another program has taken out two lines, and the same with them. */
export const ideasOut = ideasOf([])
export const ideasWhole = ideasOf([LOCKED, PRESS])
export const out = { line: ideasOut.split('\n').length - 1, texts: [LOCKED, PRESS] }

export const code = [
  '// How many words does each note have?', 'import { readdir, readFile } from "node:fs/promises"', '', 'const folder = "Daily"', '', 'for (const name of await readdir(folder)) {',
  '  const text = await readFile(folder + "/" + name, "utf8")', '  const words = text.split(" ").length', '  show(name, words)', '}', '',
].join('\n')
export const keys = 'SERVICE=example\nPASSWORD=not-a-real-password\n'

export const costs: NonNullable<OpenTable['table']> = {
  heading: ['What', 'How much', 'How often', 'Since', 'Note'],
  rows: [
    ['Internet', '45', 'Each month', '2021', ''], ['Phone', '20', 'Each month', '2023', 'With the tablet'], ['Music', '11', 'Each month', '2019', 'Shared with two others'],
    ['Cloud storage', '3', 'Each month', '2022', ''], ['Coffee', '25', 'Each month', '2020', 'More in winter'], ['Backup disk', '89', 'Once', '2025', 'In the drawer'], ['Desk chair', '210', 'Once', '2023', ''],
    ['Desk lamp', '34', 'Once', '2024', ''], ['Headphones', '129', 'Once', '2024', 'One ear is quiet'], ['Keyboard', '75', 'Once', '2025', ''], ['Bike repair', '62', 'Once', '2025', ''],
    ['Printer ink', '38', 'Each year', '2022', 'Refill it next time'], ['Web address', '12', 'Each year', '2024', ''], ['Library card', '15', 'Each year', '2018', ''],
  ],
}
export const manyRows = (count: number): NonNullable<OpenTable['table']> => ({
  heading: costs.heading, rows: Array.from({ length: count }, (_, i) => [`Thing ${String(i + 1)}`, String(i % 97), 'Once', '2024', '']),
})

const change = (id: number, name: string, kind: FolderEntry['kind'], at: number, did: OutsideChange['did']): OutsideChange => ({ id, path: `Work/${name}`, name, kind, at, by: 'owner', did })
export const changes: OutsideChange[] = [
  change(9, 'Ideas for the phone', 'note', now - 4 * MIN, { lines_added: 2 }), change(8, 'costs.csv', 'table', now - 5 * MIN, { rows_changed: 1 }), change(7, 'Colors', 'note', now - 6 * MIN, { named: 'Colours' }),
  change(6, 'Old list', 'note', now - DAY, 'trashed'), change(5, 'What I told the others', 'note', now - DAY - 73 * MIN, { ticked: 3 }),
]
export const manyChanges = (count: number): OutsideChange[] =>
  Array.from({ length: count }, (_, i) => change(count - i, `Note ${String(i + 1)}`, 'note', now - (i + 1) * 60 * MIN, { lines_added: 1 }))
export const manyEntries = (count: number): FolderEntry[] =>
  Array.from({ length: count }, (_, i) => ({ path: `Work/Note ${String(i + 1)}.md`, name: `Note ${String(i + 1)}`, kind: 'note', at: now - DAY, count: null }))
