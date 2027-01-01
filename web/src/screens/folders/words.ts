import type { IconName } from '../../icons/icons.ts'
import { dayInWords, isDay } from '../../parts/ago.tsx'
import { whoIs } from '../docs/words.ts'
import { plainName } from '../files/kinds.ts'
import { counted } from '../said/said.ts'
import type { EntryKind, Folder, FolderEntry, OutsideChange } from './made-of.ts'

export const iconOf: Record<EntryKind, IconName> = {
  folder: 'folder', note: 'file', table: 'table', text: 'text', picture: 'proof', other: 'clip', keys: 'key',
}

const kinds: Record<EntryKind, string> = {
  folder: 'Folder', note: 'Note', table: 'Table', text: 'Text', picture: 'Picture', other: 'File', keys: 'May hold passwords',
}

/** "Table, 14 rows", "Folder, 38 inside" */
export function kindInWords({ kind, count }: FolderEntry): string {
  if (count === null) return kinds[kind]
  if (kind === 'folder') return `${kinds[kind]}, ${count.toLocaleString('en')} inside`
  return kind === 'table' ? `${kinds[kind]}, ${counted(count, 'row')}` : kinds[kind]
}

/** An entry with its name as it can be shown. The core refuses a name with letters that turn others
    around, but a file on the disk has the name that it has. */
export function plainEntry<E extends { name: string }>(entry: E): E {
  const name = plainName(entry.name)
  return name === entry.name ? entry : { ...entry, name }
}

/** What Nonlinear did to a file, and who had it done. */
export function changeInWords({ by, did }: OutsideChange): string {
  const who = whoIs(by)
  if (did === 'edited') return `${who} edited it`
  if (did === 'unconfirmed') return 'Nonlinear couldn’t confirm the save. Check the file before restoring.'
  if (did === 'made') return `${who} made it`
  if (did === 'trashed') return `${who} moved it to your Mac’s Trash`
  if (did === 'put_back') return `${who} restored it`
  if ('lines_added' in did) return `${who} added ${counted(did.lines_added, 'line')}`
  if ('lines_gone' in did) return `${who} removed ${counted(did.lines_gone, 'line')}`
  if ('lines_changed' in did) return `${who} changed ${counted(did.lines_changed, 'line')}`
  if ('rows_changed' in did) return `${who} changed ${counted(did.rows_changed, 'row')}`
  if ('ticked' in did) return `${who} ticked ${counted(did.ticked, 'box', 'boxes')}`
  return `${who} renamed it from “${plainName(did.named)}”`
}

export const agentsInWords: Record<Folder['agents'], string> = {
  no: 'Agents don’t see this folder.', read: 'Agents can read it.', write: 'Agents can read and write here.',
}

/** The folder that something lies in, and '' for the one that was added. */
export const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')))

/** The folders on the way to something, from the outside in: "Work", "Work/Old". */
export function waysTo(path: string): string[] {
  const steps = path.split('/')
  return steps.map((_, i) => steps.slice(0, i + 1).join('/')).slice(0, -1)
}

/** What is written above the text of a note, between two lines of three dashes, as other programs
    keep its tags there. Only what is one line, or a short list, is shown as such. The rest is shown
    as it was written: nobody may think that it isn't there. */
export function propertiesOf(text: string, today: string): { above: number; properties: { name: string; value: string }[] } {
  const lines = text.split('\n').map((line) => line.replace(/\r$/, ''))
  const end = lines[0] === '---' ? lines.indexOf('---', 1) : -1
  if (end < 0) return { above: 0, properties: [] }
  const properties: { name: string; value: string }[] = []
  for (const line of lines.slice(1, end)) {
    const [, name, value = ''] = /^([^\s:#-][^:]*):(?:\s+(.*))?$/.exec(line) ?? []
    const last = properties.at(-1)
    if (name !== undefined) properties.push({ name: name.trim(), value: plainValue(value, today) })
    else if (line.trim() === '') continue
    else if (last && last.name !== '' && !line.trimStart().startsWith('#') && (/^\s/.test(line) || /^-\s+/.test(line))) {
      const point = plainValue(line.trim().replace(/^-\s+/, ''), today)
      last.value = last.value === '' ? point : `${last.value}, ${point}`
    } else {
      properties.push({ name: '', value: line.trim() })
    }
  }
  // The empty lines below it aren't a part of the text either.
  let above = end + 1
  while (above < lines.length && lines[above] === '') above++
  return { above, properties }
}

/** What stands between the commas of a list. A comma between quotes is one of the words. */
function pointsOf(list: string): string[] {
  const points = ['']
  let quote = ''
  for (const letter of list) {
    const point = points.at(-1) ?? ''
    if (letter === ',' && quote === '') {
      points.push('')
      continue
    }
    if (quote !== '') quote = letter === quote ? '' : quote
    else if (point.trim() === '' && (letter === '"' || letter === "'")) quote = letter
    points[points.length - 1] = point + letter
  }
  return points
}

function plainValue(value: string, today: string): string {
  const list = /^\[(.*)\]$/.exec(value.trim())?.[1]
  if (list !== undefined) return pointsOf(list).map((point) => plainValue(point, today)).join(', ')
  const plain = value.trim().replace(/^(["'])(.*)\1$/, '$2')
  return isDay(plain) ? dayInWords(plain, today, 'plain') : plain
}
