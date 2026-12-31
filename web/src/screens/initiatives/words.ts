import type { Draft } from '../../parts/drafts.ts'

type Named = { id: number; name: string }

/** What was chosen stays a number in the draft, including for Undo. Only the names are shown and copied. */
export function initiativeWords(drafts: Readonly<Record<string, Draft>>, known: { initiatives?: readonly Named[] | undefined; projects: readonly Named[] }): string {
  const { name, goal, parent, projects } = drafts
  const words = [name?.text, goal?.text]
  if (parent) {
    const chosen = known.initiatives?.find(({ id }) => String(id) === parent.text)
    if (parent.text === '0') words.push('No parent initiative')
    else if (!known.initiatives) words.push('Parent initiative unavailable')
    else words.push(`Parent initiative: ${chosen?.name ?? 'an initiative that’s gone'}`)
  }
  if (projects) {
    const names = projects.text.split(' ').filter(Boolean).map((id) => known.projects.find((one) => String(one.id) === id)?.name ?? 'a project that’s gone')
    words.push(names.length ? `Projects: ${names.join(', ')}` : 'No projects')
  }
  return words.filter(Boolean).join('\n')
}
