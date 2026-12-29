import type { IssueDraft } from '../../../screens/new/draft.ts'

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** A new issue that is taken back comes into the draft again, and the phone has only one. So all
    that was written stays: what comes back first, and then what was begun since. A value that was
    picked since counts, and else the one that comes back. `untouched`: that draft as it was before
    anybody wrote in it. */
export function together(back: IssueDraft, now: IssueDraft, untouched: IssueDraft): IssueDraft {
  const hasTitle = now.title.trim() !== ''
  const pick = <K extends 'project' | 'status' | 'priority' | 'labels' | 'owners' | 'dueOn'>(key: K) => (same(now[key], untouched[key]) ? back[key] : now[key])
  return {
    ...now,
    title: hasTitle ? now.title : back.title,
    description: [hasTitle ? back.title : '', back.description, now.description].filter((text) => text.trim() !== '').join('\n\n'),
    doneMeans: [...back.doneMeans, ...now.doneMeans],
    files: [...back.files, ...now.files],
    project: pick('project'), status: pick('status'), priority: pick('priority'), labels: pick('labels'), owners: pick('owners'), dueOn: pick('dueOn'),
  }
}
