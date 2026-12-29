import type { IssueDraft } from '../../../screens/new/draft.ts'

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** A new issue that is taken back comes into the draft again, and the phone has only one. So all
    that was written stays: what comes back first, and then what was begun since. A value that was
    picked since counts, and else the one that comes back. `untouched`: that draft as it was before
    anybody wrote in it. */
export function together(back: IssueDraft, now: IssueDraft, untouched: IssueDraft): IssueDraft {
  const hasTitle = now.title.trim() !== ''
  const pick = <K extends 'project' | 'status' | 'priority' | 'labels' | 'owners' | 'dueOn'>(key: K) => (same(now[key], untouched[key]) ? back[key] : now[key])
  // A project, a status and most labels belong to one team, and go by number. In a draft of
  // another team those numbers would be wrong, so there these three stay as that draft has them.
  const isSameTeam = back.team === now.team
  const pickOfTeam = <K extends 'project' | 'status' | 'labels'>(key: K) => (isSameTeam ? pick(key) : now[key])
  return {
    ...now,
    title: hasTitle ? now.title : back.title,
    description: [hasTitle ? back.title : '', back.description, now.description].filter((text) => text.trim() !== '').join('\n\n'),
    doneMeans: [...back.doneMeans, ...now.doneMeans],
    files: [...back.files, ...now.files],
    project: pickOfTeam('project'), status: pickOfTeam('status'), labels: pickOfTeam('labels'), priority: pick('priority'), owners: pick('owners'), dueOn: pick('dueOn'),
  }
}
