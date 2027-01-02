import { priorities, type Priority } from '../../icons/marks.tsx'
import type { Draft } from '../../store/store.ts'
import { oneLine, type IssueDraft } from './draft.ts'

// How a new issue that isn't filed yet is kept: as four drafts of the store, all about the same
// `new-<id>`. Two windows can write in the same one. Then the store puts the two texts of a part
// together, line by line, and people read them in "Not saved". So each part is made of plain
// lines, and any number of such texts below each other can still be read here.

export const parts = ['title', 'description', 'done_means', 'picks'] as const
export type Part = (typeof parts)[number]
export type Texts = Readonly<Record<Part, string>>

const NEW = 'new-'
/** What the drafts of a new issue are about, by its `id`. */
export const aboutNew = (id: string) => NEW + id
/** The `id` of the new issue that a draft belongs to. Nothing if it is about something else. */
export const idOfNew = (about: string) => (about.startsWith(NEW) ? about.slice(NEW.length) : undefined)

/** What an issue has before anybody writes: where the last one was filed, or what it is a part of. */
export type Begins = Pick<IssueDraft, 'team' | 'project' | 'priority' | 'parent' | 'cycle'> & Partial<Pick<IssueDraft, 'status' | 'dueOn' | 'milestone' | 'owners'>>

const LINE = '- '
export const linesOut = (lines: IssueDraft['doneMeans']) => lines.map(({ text }) => LINE + text).join('\n')

// The core keeps the file as long as the draft. After a reload the window looks for the same
// line as `file_in` in crates/core/src/prefs.rs, with the name as well as the hash.
export const fileLine = ({ sha, name }: { sha: string; name: string }) => `file ${sha} ${name.replace(/[\r\n]+/g, ' ')}`

/** What is picked, one thing on each line. What comes last on a line can have spaces in it. */
function picksOf({ team, github, feedback, cycle, estimate, template, project, milestone, parent, status, priority, labels, owners, startsOn, dueOn, kind, area, fields, files, list, listTicks, round }: IssueDraft): string {
  return [
    `team ${team}`,
    github !== undefined && `github ${JSON.stringify(github)}`,
    feedback !== undefined && `feedback ${JSON.stringify(feedback)}`,
    template !== undefined && `template ${String(template)}`,
    cycle != null && `cycle ${String(cycle)}`,
    estimate !== undefined && `estimate ${String(estimate)}`,
    project !== null && `project ${String(project)}`,
    milestone !== undefined && `milestone ${String(milestone)}`,
    parent !== null && `parent ${parent}`,
    status !== null && `status ${String(status)}`,
    priority !== 0 && `priority ${String(priority)}`,
    startsOn !== null && `start ${startsOn}`,
    dueOn !== null && `due ${dueOn}`,
    kind != null && `kind ${kind}`,
    area != null && `area ${area}`,
    list !== undefined && `list ${list}`,
    round !== undefined && `round ${String(round)}`,
    ...(listTicks?.on.map((key) => `tick ${key}`) ?? []),
    ...(listTicks?.off.map((key) => `untick ${key}`) ?? []),
    ...(fields ?? []).map((line) => `field ${line}`),
    ...labels.map((label) => `label ${String(label)}`),
    ...owners.map((owner) => `owner ${owner}`),
    ...files.map(fileLine),
  ].filter((line) => line !== false).join('\n')
}

/** A draft as it is kept. A part with nothing in it is `''`. */
export function textsOf(draft: IssueDraft): Texts {
  return {
    title: draft.title,
    description: draft.description,
    done_means: linesOut(draft.doneMeans),
    picks: picksOf(draft),
  }
}

/** What a description has in `from` if it is a list that was pasted into the title. */
export const FROM_TITLE = 'title'

/** The last of the texts that the store has put below each other. */
const lastOf = (picks: string) => picks.trim().split(/\n\s*\n/).at(-1) ?? ''

/** While a pasted list goes from the title into the description, or back, its words stand in both:
    neither is cleared before the other one is saved. What was picked says which one counts, and this
    is the other. Nobody has to read it, and it goes as soon as all is saved. */
export function leftOver(drafts: Readonly<Record<string, Draft>>): 'title' | 'description' | undefined {
  const { title, description, picks } = drafts
  if (!title || !description || title.text === '' || description.text === '') return undefined
  if (/^list title$/m.test(lastOf(picks?.text ?? ''))) return title.text === oneLine(description.text) ? 'title' : undefined
  return description.from === FROM_TITLE ? 'description' : undefined
}

export function textsIn(drafts: Readonly<Record<string, Draft>>): Texts {
  const left = leftOver(drafts)
  const of = (part: Part) => (part === left ? '' : drafts[part]?.text ?? '')
  return { title: of('title'), description: of('description'), done_means: of('done_means'), picks: of('picks') }
}

/** Whether nothing at all is kept. */
export const isNothing = (texts: Texts) => parts.every((part) => texts[part] === '')

export const isSameText = (one: Texts, other: Texts) => parts.every((part) => one[part] === other[part])

const number = (text: string) => (/^\d+$/.test(text) ? Number(text) : undefined)
const once = <T>(all: readonly T[]) => [...new Set(all)]

/** The lines of "Done means". Each has the `id` of the one that stood there `before`, as far as
    somebody added or took away none: by it the keyboard stays in its line. */
export function linesIn(text: string, before: IssueDraft['doneMeans'] = []): IssueDraft['doneMeans'] {
  if (linesOut(before) === text) return before
  const lines = text.split('\n').filter((line) => line.trim() !== '')
  return lines.map((line, i) => ({
    id: (before.length === lines.length ? before[i]?.id : undefined) ?? `line-${String(i)}`,
    // The space at its end can be gone, if nothing else is in the line.
    text: line === LINE.trimEnd() ? '' : line.startsWith(LINE) ? line.slice(LINE.length) : line,
  }))
}

/** The draft in what is kept. Of what there can only be one of, the last text counts as a whole:
    "no project" is a line that isn't there. Of the others, all of them count. */
export function draftIn(id: string, texts: Texts, begins: Begins, before?: IssueDraft['doneMeans']): IssueDraft {
  const { title, description, done_means, picks } = texts
  const pairs = (text: string) =>
    text.split('\n').flatMap((line) => {
      // A field is read back after every letter, including the space before the next word.
      const [, name, value] = /^(\w+) (.+)$/s.exec(line.startsWith('field ') ? line : line.trim()) ?? []
      return name !== undefined && value !== undefined ? [{ name, value }] : []
    })
  const last = pairs(lastOf(picks))
  const one = (name: string) => last.findLast((pair) => pair.name === name)?.value
  const several = (name: string) => once(pairs(picks).filter((pair) => pair.name === name).map(({ value }) => value))
  const team = one('team')
  const source = one('github')
  let github: IssueDraft['github']
  if (source) {
    try {
      const saved = JSON.parse(source) as Partial<NonNullable<typeof github>> | null
      if (typeof saved?.url === 'string' && saved.url.startsWith('https://') && typeof saved.label === 'string'
        && Array.isArray(saved.parents) && saved.parents.every((id) => typeof id === 'string')) {
        github = { url: saved.url, label: saved.label, parents: saved.parents }
      }
    } catch {
      // Preserve the outside warning even if the source was damaged.
    }
    github ??= { url: '', label: 'GitHub comment unavailable', parents: [] }
  }
  const note = one('feedback')
  let feedback: IssueDraft['feedback']
  if (note) {
    try {
      const saved = JSON.parse(note) as Partial<NonNullable<typeof feedback>> | null
      if (typeof saved?.page === 'number' && typeof saved.words === 'string') feedback = { page: saved.page, words: saved.words }
    } catch {
      // If the link was lost, leave the page's draft alone.
    }
  }
  const files = several('file').flatMap((value) => {
    const [, sha, name] = /^([0-9a-f]{64}) (.+)$/.exec(value) ?? []
    return sha !== undefined && name !== undefined ? [{ sha, name }] : []
  })
  const kind = one('kind') ?? one('type')
  const area = one('area')
  const priority = priorities.find((level) => String(level) === one('priority'))
  const list = one('list')
  const tickOn = once(last.filter((pair) => pair.name === 'tick').map(({ value }) => value))
  const tickOff = once(last.filter((pair) => pair.name === 'untick').map(({ value }) => value))
  const listTicks = tickOn.length > 0 || tickOff.length > 0 ? { on: tickOn, off: tickOff } : undefined
  // The highest of all: a list that was added again is never taken for one that wasn't.
  const round = Math.max(0, ...several('round').flatMap((value) => number(value) ?? []))
  return {
    id,
    // Two windows, each with a title: the store puts them behind each other.
    title,
    description,
    doneMeans: linesIn(done_means, before),
    ...(feedback && { feedback }),
    ...(github && { github }),
    ...(one('template') && { template: number(one('template') ?? '') }),
    team: team ?? begins.team,
    ...(team === undefined && begins.cycle && { cycle: begins.cycle }),
    ...(one('cycle') && { cycle: number(one('cycle') ?? '') ?? null }),
    ...(one('estimate') !== undefined && Number.isFinite(Number(one('estimate'))) && { estimate: Number(one('estimate')) }),
    project: team === undefined ? begins.project : (number(one('project') ?? '') ?? null),
    priority: team === undefined ? begins.priority : (priority ?? (0 satisfies Priority)),
    parent: team === undefined ? begins.parent : (one('parent') ?? null),
    status: team === undefined ? begins.status ?? null : number(one('status') ?? '') ?? null,
    startsOn: one('start') ?? null,
    dueOn: team === undefined ? begins.dueOn ?? null : one('due') ?? null,
    ...(kind !== undefined ? { kind } : {}),
    ...(area !== undefined ? { area } : {}),
    ...(team === undefined && begins.milestone !== undefined && { milestone: begins.milestone }),
    ...(one('milestone') !== undefined && { milestone: number(one('milestone') ?? '') }),
    labels: several('label').flatMap((value) => number(value) ?? []),
    ...(several('field').length > 0 && { fields: several('field') }),
    owners: team === undefined ? begins.owners ?? [] : several('owner'),
    files,
    // Without its words it is no list: another window can have tidied up in the middle of a move.
    ...(description !== '' && (list === 'title' || list === 'description') ? { list } : {}),
    ...(listTicks !== undefined ? { listTicks } : {}),
    ...(round > 0 ? { round } : {}),
  }
}

/** The number under which the pasted list of a draft is added. Every window works it out alike,
    and the server does the same number once only: so whoever presses again, from wherever and
    with whatever ticks, never adds the list twice. Another `round` is another number, for an
    owner who wants the list once more. */
export function listRequest(id: string, round: number): string {
  const last = (parseInt(id.slice(-12), 16) + round) % 2 ** 48
  return id.replace(/^quick-/, '').slice(0, -12) + last.toString(16).padStart(12, '0')
}
