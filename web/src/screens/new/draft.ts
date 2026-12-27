import type { Priority } from '../../icons/marks.tsx'
import type { LabelView } from '../../wire/LabelView.ts'
import type { NewIssue } from '../../wire/NewIssue.ts'
import type { TeamView } from '../../wire/TeamView.ts'

/** What was written and not filed yet. The window keeps it as it is, spaces and all. */
export interface IssueDraft {
  /** The end of its key in the preferences: `draft.<id>`. */
  id: string
  /** The team's prefix. */
  team: string
  title: string
  description: string
  /** Each line has an `id` of its own, so that the keyboard stays in it. */
  doneMeans: readonly { id: string; text: string }[]
  /** The number of a `ProjectView`. */
  project: number | null
  /** The number of a `StatusView`. None is what the server takes by itself. */
  status: number | null
  priority: Priority
  /** The numbers of `LabelView`s. */
  labels: readonly number[]
  /** As in `IssueRow`: crew by name, and `owner`. */
  owners: readonly string[]
  dueOn: string | null
  /** Sent already, see `Saved`. */
  files: readonly { sha: string; name: string }[]
}

/** One line in the list of drafts. */
export interface DraftLine {
  id: string
  savedAt: number
  /** '' if it has none yet. */
  title: string
  /** How its text begins, for one without a title. */
  begins?: string | undefined
  /** The name of its project. */
  project?: string | undefined
  /** It is no issue, but the owner's text for one, which wasn't taken. */
  lost?: { issue: string; keptBy: string } | undefined
}

/** A new one, where the last issue was filed. */
export function emptyDraft(id: string, last: { team: string; project: number | null }): IssueDraft {
  return {
    id, ...last, title: '', description: '', doneMeans: [], status: null, priority: 0, labels: [], owners: [], dueOn: null, files: [],
  }
}

/** Nothing in it would have to be written again. Then it needn't be kept. */
export function isEmpty({ title, description, doneMeans, files }: IssueDraft): boolean {
  return [title, description, ...doneMeans.map(({ text }) => text)].every((text) => text.trim() === '') && files.length === 0
}

/** The same draft in another team. A project belongs to one team. A label may belong to all of
    them, and a status has the same kind there. */
export function intoTeam(
  draft: IssueDraft,
  team: string,
  { teams, labels }: { teams: readonly TeamView[]; labels: readonly LabelView[] },
): IssueDraft {
  if (team === draft.team) return draft
  const statusesOf = (prefix: string) => teams.find((one) => one.prefix === prefix)?.statuses ?? []
  const kind = statusesOf(draft.team).find(({ id }) => id === draft.status)?.kind
  return {
    ...draft,
    team,
    project: null,
    status: statusesOf(team).find((one) => one.kind === kind)?.id ?? null,
    labels: draft.labels.filter((id) => labels.some((one) => one.id === id && (one.team === null || one.team === team))),
  }
}

/** As the server takes it. That has no place for the status, the owners, the day and the files:
    they have to follow as an `Edit` and as `Op::Attach`. */
export function toNewIssue(draft: IssueDraft, labels: readonly LabelView[]): NewIssue {
  return {
    team: draft.team,
    title: draft.title.trim(),
    description: draft.description,
    kind: null,
    area: null,
    priority: draft.priority,
    project: draft.project,
    parent: null,
    labels: labels
      .filter(({ id }) => draft.labels.includes(id))
      .map(({ group, name }) => (group === null ? name : `${group} › ${name}`)),
    done_means: draft.doneMeans.map(({ text }) => text.trim()).filter((text) => text !== ''),
    touches: [],
    outside: false,
  }
}

/** A title has no second line. What is pasted may have. */
export function oneLine(text: string): string {
  return text.replace(/\s*[\r\n]+\s*/g, ' ')
}
