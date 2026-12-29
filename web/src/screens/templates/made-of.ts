// The core has nothing of templates yet. These are the forms that its plan names for it, as the
// window would get them. Once they are in `src/wire/`, whoever connects the screens takes them
// from there and changes this one file.

/** Who gets a template without asking for one. */
export type DefaultFor = 'nobody' | 'owner' | 'agents' | 'both'

/** What an issue begins with. What stands in [square brackets] in its texts is filled in each time. */
export interface IssueShape {
  title: string
  description: string
  kind: string | null
  priority: number
  /** Each as `non` writes it: "Database", or "Kind › Bug" for one of a group. */
  labels: readonly string[]
  project: number | null
  estimate: number | null
  proof_level: string | null
  done_means: readonly string[]
  /** Its sub-issues. */
  parts: readonly IssueShape[]
  fields: readonly (readonly [string, string])[]
  owner: string | null
  status: string | null
  /** So many days after it is made. */
  due_in: number | null
}

/** `only_text` asks nothing: it says something between the questions. */
export type AskKind = 'text' | 'long_text' | 'date' | 'only_text' | { one_of: readonly string[] } | { some_of: readonly string[] }

/** Where an answer goes: into the text of the issue, or into that field of it. */
export type Fills = 'text' | 'title' | 'priority' | 'due_on' | 'type' | { label_of: string }

export interface Ask {
  /** The question. */
  name: string
  kind: AskKind
  needed: boolean
  help: string
  fills: Fills
}

export interface ProjectShape {
  name: string
  goal: string
  agreement: string
  /** Each with the days after the start. */
  steps: readonly (readonly [string, number | null])[]
  /** Each with the number of its step. */
  issues: readonly (readonly [IssueShape, number | null])[]
}

export type TemplateBody = { issue: IssueShape } | { form: { asks: readonly Ask[] } } | { project: ProjectShape }

export interface TemplateView {
  id: number
  name: string
  body: TemplateBody
  default_for: DefaultFor
  /** How many issues or projects were made with it. */
  used: number
}

/** What somebody has answered in a form so far, by the question. A day is one like "2026-12-31". */
export type Answers = Readonly<Record<string, string | readonly string[]>>

/** A form that is being filled in. The window keeps it, as every draft of an issue. */
export interface FormDraft {
  id: string
  template: number
  /** What was answered in each form, the one that was written in last at the end. Each has its
      own: what somebody does in one changes nothing in another. `kept`: earlier choices for a
      question that had no place in it any more when somebody chose something else. */
  answers: readonly { template: number; answers: Answers; kept?: Answers }[]
  /** Sent already. */
  files: readonly { sha: string; name: string }[]
}

