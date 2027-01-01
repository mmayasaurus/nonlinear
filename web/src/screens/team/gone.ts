import type { LabelView } from '../../wire/LabelView.ts'
import { aboutOf } from '../panes/store.ts'

const GROUP = 'name of the group '
/** Another name for a group is a draft of its team under this name. */
export const nameDraft = (group: string) => `${GROUP}${group}`

/** Where a name was being written whose place isn't on the page of any team any more, for
    `YouWereWriting`. Nothing for a draft that still has its field. Nobody can say any more which
    team a label belonged to that has gone, so every team has those. */
export function nameOfGone({ about, name, text }: { about: string; name: string; text: string }, team: string, labels: readonly LabelView[], repos: readonly string[] = []): string | null {
  if (/^label-\d+$/.test(about)) {
    return name !== 'name' || labels.some(({ id }) => aboutOf({ label: id }) === about) ? null : 'as the name of a label that isn’t here any more'
  }
  if (about !== aboutOf({ team })) return null
  const repo = /^(\S+\/\S+) (disposable|lock_files)$/.exec(name)?.[1]
  if (repo) return repos.some((one) => one.toLowerCase() === repo) ? null : 'as names to ignore in ' + repo + ', which isn’t linked any more'
  if (!name.startsWith(GROUP)) return null
  const group = name.slice(GROUP.length)
  const its = labels.filter((one) => one.team === null || one.team === team)
  // A group that is called so by now has the name.
  if (its.some((one) => one.group === group || one.group === text.trim())) return null
  return `as another name for the group ${group}, which isn’t here any more`
}
