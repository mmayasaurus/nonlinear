import { priorities, type Priority } from '../../icons/marks.tsx'
import type { Basics } from '../../wire/Basics.ts'
import type { IssueTemplate } from '../../wire/IssueTemplate.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { LabelView } from '../../wire/LabelView.ts'
import type { NewIssue } from '../../wire/NewIssue.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { isLimited } from '../crew/agent-draft.ts'
import { labelInFull, pickedLabels } from '../issues/edits.ts'
import { isOfTeam } from '../issues/of-team.ts'

/** Word-keyed overrides from the default ticks of a pasted list (`on`: ticked despite `[x]`,
    `off`: unticked despite default). Kept in `picks` so ticks survive close, reload and edits. */
export interface ListTicks {
  readonly on: readonly string[]
  readonly off: readonly string[]
}

/** What was written and not filed yet. The window keeps it as it is, spaces and all. */
export interface IssueDraft {
  /** The end of its key in the preferences: `draft.<id>`. */
  id: string
  /** The team's prefix. */
  team: string
  fields?: readonly string[]
  template?: number | undefined
  github?: { url: string; label: string; parents: string[] }
  feedback?: { page: number; words: string }
  title: string
  description: string
  /** Each line has an `id` of its own, so that the keyboard stays in it. */
  doneMeans: readonly { id: string; text: string }[]
  cycle?: number | null
  /** On the scale of its team. */
  estimate?: number | undefined
  /** The number of a `ProjectView`. */
  project: number | null
  /** The number of one of that project's milestones. */
  milestone?: number | undefined
  /** The ID of the issue that it is a part of. */
  parent: string | null
  /** The number of a `StatusView`. None is what the server takes by itself. */
  status: number | null
  priority: Priority
  /** The numbers of `LabelView`s. */
  labels: readonly number[]
  /** As in `IssueRow`: crew by name, and `owner`. */
  owners: readonly string[]
  startsOn: string | null
  dueOn: string | null
  /** Optional type (e.g. "bug", "feature") chosen under More. */
  kind?: string | null | undefined
  /** Optional area chosen under More. */
  area?: string | null | undefined
  /** Sent already, see `Saved`. */
  files: readonly { sha: string; name: string }[]
  /** When set, `description` holds a pasted list of issues, and this names which field it was
      pasted into so "Write one instead" puts it back there. */
  list?: 'title' | 'description' | undefined
  /** Saved tick choices for a pasted list, keyed by each line's words rather than its position. */
  listTicks?: ListTicks | undefined
  /** How often the owner has wanted the list once more after it was added. See `listRequest`. */
  round?: number | undefined
}

/** One line in the list of drafts. */
export interface DraftLine {
  id: string
  /** `null`: just now, and the server hasn't said yet when it got it. */
  savedAt: number | null
  /** '' if it has none yet. */
  title: string
  /** How its text begins, for one without a title. */
  begins?: string | undefined
  /** The name of its project. */
  project?: string | undefined
  /** It is no issue, but the owner's text for one, which wasn't taken. */
  lost?: { issue: string; keptBy?: string | undefined } | undefined
  /** It was sent, and the server didn't file it: why, in the server's own words. */
  refused?: string | undefined
  /** It was sent, and nobody knows whether the server filed it. */
  isUnclear?: boolean | undefined
}

/** A new one, where the last issue was filed and as urgent as that was. "Create another" is
    for several of a kind. */
export function emptyDraft(id: string, { team, project, priority = 0, parent = null, cycle }: { team: string; project: number | null; priority?: Priority; parent?: string | null; cycle?: number | null }): IssueDraft {
  // Only the starting choices: `last` may be the whole draft that was sent.
  return { id, team, project, priority, parent, ...(cycle && { cycle }), title: '', description: '', doneMeans: [], status: null, labels: [], owners: [], startsOn: null, dueOn: null, files: [] }
}

/** What is said of one that was sent and has no clear answer. */
export const UNCLEAR = 'Nonlinear can’t confirm yet whether the issue was created.'

/** `owner` in the lists of the server: whoever sits here. */
export const YOU = 'owner'

/** Who can own an issue of this team: crew that works in every team, or in this one. */
export function crewOf<C extends Pick<CrewView, 'teams' | 'teams_in_trash'>>(crew: readonly C[], team: string): C[] {
  return crew.filter((one) => !isLimited(one) || one.teams.includes(team))
}

/** Nothing in it would have to be written again. Then it needn't be kept. */
export function isEmpty({ title, description, doneMeans, files, fields, github }: IssueDraft): boolean {
  return !github && [title, description, ...doneMeans.map(({ text }) => text)].every((text) => text.trim() === '') && files.length === 0 && !fields?.length
}

/** The same draft in another team. A project belongs to one team. A label may belong to all of
    them, and a status has the same kind there. An owner who doesn't work in that team is
    taken off: the list there doesn't have them, so nobody could. */
export function intoTeam(
  draft: IssueDraft,
  team: string,
  { teams, labels, crew }: { teams: readonly TeamView[]; labels: readonly LabelView[]; crew: readonly Pick<CrewView, 'name' | 'teams' | 'teams_in_trash'>[] },
): IssueDraft {
  if (team === draft.team) return draft
  const statusesOf = (prefix: string) => teams.find((one) => one.prefix === prefix)?.statuses ?? []
  const kind = statusesOf(draft.team).find(({ id }) => id === draft.status)?.kind
  return {
    ...draft,
    ...(draft.github && { parent: null }),
    team,
    template: undefined,
    area: undefined,
    ...(draft.cycle != null && { cycle: null }),
    // Another team can have another scale.
    estimate: undefined,
    project: null,
    milestone: undefined,
    status: statusesOf(team).find((one) => one.kind === kind)?.id ?? null,
    labels: draft.labels.filter((id) => labels.some((one) => one.id === id && (one.team === null || one.team === team))),
    owners: draft.owners.filter((name) => name === YOU || crewOf(crew, team).some((one) => one.name === name)),
  }
}

/** Keep the values that were there first and anything edited since. A draft reopened
    without the original snapshot keeps all its words, even if the template changed. */
export function withTemplate(draft: IssueDraft, one: IssueTemplate, known: Pick<Basics, 'labels' | 'crew' | 'projects'>, previous?: { before: IssueDraft; after: IssueDraft }) {
  const shape = one.shape
  const before = { ...draft }
  if (previous && previous.after.id === draft.id && previous.after.team === draft.team && previous.after.template === draft.template) {
    const { before: old, after } = previous
    if (draft.title === after.title) before.title = old.title
    if (draft.description === after.description) before.description = old.description
    if (draft.kind === after.kind) before.kind = old.kind
    if (draft.priority === after.priority) before.priority = old.priority
    if (draft.project === after.project) before.project = old.project
    before.labels = draft.labels.filter((id) => old.labels.includes(id) || !after.labels.includes(id))
    before.owners = draft.owners.filter((name) => old.owners.includes(name) || !after.owners.includes(name))
    before.doneMeans = draft.doneMeans.filter((line) => !after.doneMeans.some((added) => added.id === line.id && added.text === line.text && !old.doneMeans.some((kept) => kept.id === line.id)))
  }
  const labels = known.labels.filter((item) => (item.team === null || item.team === draft.team) && shape.labels.includes(labelInFull(item)))
  const extra = shape.done_means.filter((text) => !before.doneMeans.some((line) => line.text === text))
  const owner = shape.owner === YOU || crewOf(known.crew, draft.team).some((one) => one.name === shape.owner) ? shape.owner : null
  const ids = new Set(before.doneMeans.map((line) => line.id))
  let index = 0
  const added = extra.map((text) => {
    let id: string
    do {
      id = `template-${String(one.id)}-${String(index++)}`
    } while (ids.has(id))
    return { id, text }
  })
  const project = before.project ?? known.projects.find((item) => isOfTeam(item, draft.team) && item.id === shape.project)?.id ?? null
  const after: IssueDraft = {
    ...before, template: one.id,
    title: before.title || shape.title,
    description: before.description || shape.description,
    kind: before.kind ?? shape.kind ?? undefined,
    priority: before.priority || priorities.find((level) => level === shape.priority) || 0,
    project,
    ...(project !== draft.project && { milestone: undefined }),
    labels: before.labels.length ? before.labels : labels.map((item) => item.id),
    owners: before.owners.length || !owner ? before.owners : [owner],
    doneMeans: [...before.doneMeans, ...added],
  }
  return { before, after }
}

/** As the server takes it. All of it goes with this one call: nothing has to follow. */
export function toNewIssue(draft: IssueDraft, labels: readonly LabelView[], projects: readonly Pick<ProjectView, 'id' | 'milestones'>[]): NewIssue {
  const picked = pickedLabels(labels, draft.labels, [], draft.team)
  return {
    team: draft.team,
    ...(draft.fields?.length && { fields: [...draft.fields] }),
    title: draft.title.trim(),
    description: draft.github ? [draft.description, draft.github.url].filter(Boolean).join('\n\n') : draft.description,
    kind: draft.kind ?? null,
    area: draft.area ?? null,
    priority: draft.priority,
    ...(draft.cycle && { cycle: draft.cycle }),
    ...(draft.estimate !== undefined && { estimate: draft.estimate }),
    project: draft.project,
    // One that went to Trash since doesn't show in the form any more, so it isn't sent either.
    ...(projects.find(({ id }) => id === draft.project)?.milestones?.some(({ id }) => id === draft.milestone) && { milestone: draft.milestone }),
    parent: draft.parent,
    labels: labels
      .filter(({ id }) => picked.includes(id))
      .map(labelInFull),
    done_means: draft.doneMeans.map(({ text }) => text.trim()).filter((text) => text !== ''),
    touches: [],
    outside: draft.github !== undefined,
    status: draft.status,
    owners: [...draft.owners],
    ...(draft.startsOn !== null && { starts_on: draft.startsOn }),
    due_on: draft.dueOn,
    files: draft.files.map(({ name, sha }) => ({ name, sha })),
  }
}

/** What is pasted into a line of "Done means", as lines: a list is what people paste there. The
    sign of a list before a line goes: "- ", "* ", "1. " or "[ ] ". */
export function pastedLines(pasted: string): string[] {
  return pasted
    .split(/\r\n|\r|\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]\s+|\d+[.)]\s+)?(?:\[[ xX]?\]\s+)?/, '').trim())
    .filter((line) => line !== '')
}

/**
 * A title has no second line. What is pasted may have. Each stretch of space is looked at once: a
 * pattern with space on both sides of the line's end begins anew at every one of a hundred thousand.
 */
export function oneLine(text: string): string {
  return text.replace(/\s+/g, (space) => (/[\r\n]/.test(space) ? ' ' : space))
}
