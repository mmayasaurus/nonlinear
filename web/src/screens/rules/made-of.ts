import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'

// The core has nothing of rules yet. These are the forms that its plan names for it, as the
// window would get them. Once they are in `src/wire/`, whoever connects the screen takes them
// from there and changes this one file.

/** What a rule can ask about an issue that comes into Triage. */
export const conditionKinds = ['type', 'label', 'area', 'project', 'priority', 'filed_by'] as const
export type RuleBy = (typeof conditionKinds)[number]

/** Who filed it: `owner`, `agents` for any of them, `outside`, or one of the crew as
    "crew agent-a". Whoever was imported is `outside`, also with a name of the crew, and never
    one of the `agents`. */
export type RuleValue = string | number | null

/** One condition, as in a filter: it is one of `any`, or it is none of them. */
export interface RuleCondition {
  by: RuleBy
  is: boolean
  any: readonly RuleValue[]
}

/** What a rule does. `set` takes what a change of an issue takes as its `to`, and
    `leave_triage` the name of a status of the team. */
export type Effect =
  | { set: { field: 'type' | 'project' | 'priority' | 'labels' | 'owners'; to: JsonValue } }
  | { to_team: string }
  | { leave_triage: { to: string } }
  | { comment: string }

/** Why Nonlinear switched a rule off by itself. `circle`: it and a rule of another team kept
    handing the same issue to each other. `said`: anything else, in the server's words. */
export type WhyOff = { circle: { issue: string; team: string; rule: string; times: number } } | { said: string }

export interface RuleView {
  id: number
  name: string
  /** All of them have to be so. */
  only_if: readonly RuleCondition[]
  then: readonly Effect[]
  on: boolean
  /** How often it has changed something. */
  times: number
  /** Only if Nonlinear did it, and nobody has switched it on since. */
  switched_off: { at: number; why: WhyOff } | null
}

/** A rule while it is made or changed. */
export interface RuleDraft {
  /** `null`: a new one. */
  id: number | null
  name: string
  only_if: readonly RuleCondition[]
  then: readonly Effect[]
  /** The rule that it has to stand above. `null`: it stays where it is, and a new one comes last. */
  before: number | null
  /** What stood there when the change began, and nothing for a new one. A draft that is gone on
      with later still says that, so nothing is written over that came meanwhile. */
  from: RuleWords | null
}

/** What somebody sets of a rule. */
export interface RuleWords extends Pick<RuleView, 'name' | 'only_if' | 'then' | 'on'>, Pick<RuleDraft, 'before'> {}

/** What a rule would have done with the last ones that came in. */
export interface Tried {
  /** How many were looked at. */
  of: number
  changed: readonly { id: string; title: string }[]
}
