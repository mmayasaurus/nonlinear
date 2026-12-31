import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'

import type { Automation } from '../../wire/Automation.ts'

export type Options = Pick<Automation, 'when' | 'minute' | 'hour' | 'why' | 'stopped_at'>
export const defaults: Options = { when: 'enters_triage', minute: 200, hour: 10, why: null, stopped_at: null }

/** What a rule can ask about an issue that comes into Triage. */
export const conditionKinds = ['type', 'label', 'area', 'project', 'priority', 'filed_by'] as const
export type RuleBy = (typeof conditionKinds)[number] | import('../issues/view.ts').OwnBy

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
  | { own: number; value: string | number | boolean | number[] | null; typed?: string; wrong?: string }
  | { to_team: string }
  | { leave_triage: { to: string; id?: number } }
  | { comment: string }
  | { tell: string }
  | { trash: true }
  | { wake: true }
  | { accept: string }
  | { field: Extract<import('../../wire/Effect.ts').Effect, { set: unknown }> }

/** Why Nonlinear switched a rule off by itself. `circle`: it and a rule of another team kept
    handing the same issue to each other. `said`: anything else, in the server's words. */
export type WhyOff = { circle: { issue: string; team: string; rule: string; times: number } } | { said: string }

export interface RuleView {
  nextAt?: number | null
  options?: Options | undefined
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
  options?: Options | undefined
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
export interface RuleWords extends Pick<RuleView, 'name' | 'only_if' | 'then' | 'on' | 'options'>, Pick<RuleDraft, 'before'> {}

/** What a rule would have done with the last ones that came in. */
export interface Tried {
  /** How many were looked at. */
  of: number
  unknown?: number
  problem?: string | undefined
  changed: readonly { id: string; title: string }[]
}
