import type { Draft } from '../../parts/drafts.ts'
import type { Change } from '../../wire/Change.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { NewCrew } from '../../wire/NewCrew.ts'
import { stateOf } from './account-state.tsx'
import { agentChanges } from './agent-changes.ts'
import type { AccountView } from '../../wire/AccountView.ts'

// What the form about an agent keeps while somebody writes in it, and what it sends.
//
// Everything that is written or chosen there is a draft of the page, so that "Cancel", Esc and a
// link inside of the form lose nothing. A draft is a text, so what is chosen is kept as one too.

/** "No account yet", chosen on purpose. It can't be the name of an account: such a name has
    no space at its ends. */
export const NO_ACCOUNT = ' none'

/** What is kept of the form. `was` is the agent as it stood when the writing began. */
export type FormPart = 'name' | 'strengths' | 'portrait' | 'account' | 'teams' | 'was'
/** What somebody wrote or chose. */
export const WRITTEN = ['name', 'strengths', 'portrait', 'account', 'teams'] as const satisfies readonly FormPart[]

/** The name of a draft: `new name` for an agent that isn't there yet, `agent 3 name` for the
    one with the number 3. */
export function agentDraft(id: number | undefined, part: FormPart): string {
  return `${id === undefined ? 'new' : `agent ${String(id)}`} ${part}`
}

/** Which agent a draft is about, and what of it. Nothing for a draft of something else. */
export function agentOfDraft(name: string): { id: number | undefined; part: FormPart } | undefined {
  const [, number, part] = /^(?:new|agent (\d+)) (name|strengths|portrait|account|teams|was)$/.exec(name) ?? []
  if (part === undefined) return undefined
  return { id: number === undefined ? undefined : Number(number), part: part as FormPart }
}

/** Whether somebody has begun to write about this agent. Without a number: about a new one. */
export function isWritingAbout(drafts: Readonly<Record<string, Draft>>, id: number | undefined): boolean {
  return WRITTEN.some((part) => drafts[agentDraft(id, part)] !== undefined)
}

/** The agent as it stood when the writing about it began, which is kept among the drafts as
    `was`. That counts only while something is written: one that was left lying after the words
    were thrown away says nothing about the next writing. Else it is the agent as it is now. */
export function asItWas(drafts: Readonly<Record<string, Draft>>, now: CrewView): CrewView {
  const text = isWritingAbout(drafts, now.id) ? drafts[agentDraft(now.id, 'was')]?.text : undefined
  if (text === undefined) return now
  try {
    const one = JSON.parse(text) as Partial<CrewView> | null
    // What an older page kept doesn't say which teams were in the trash.
    return one && typeof one.id === 'number' && typeof one.name === 'string' && Array.isArray(one.teams) ? ({ teams_in_trash: [], ...one } as CrewView) : now
  } catch {
    return now
  }
}

/** The account that a new agent begins with: the first that is signed in with a plan, or works
    with a key from one. Never one that costs money with each request, and never one that can't
    start. Somebody has to choose those. */
export function firstAccount(accounts: readonly AccountView[]): AccountView | undefined {
  return accounts.find((one) => ['plan', 'own'].includes(stateOf(one).is))
}

/** What the form shows. */
export interface Shown {
  name: string
  strengths: string
  /** Nothing if every face is taken. */
  face: string | null
  /** The name of an account, `NO_ACCOUNT`, or nothing while none is chosen. */
  account: string | null
  /** It may work in some teams only. */
  isLimited: boolean
  only: string[]
}

/** Whether an agent may work in some teams only. If all of those are in the trash, none shows,
    and it can work nowhere: that isn't the same as everywhere. */
export const isLimited = ({ teams, teams_in_trash }: Pick<CrewView, 'teams' | 'teams_in_trash'>) => teams.length > 0 || teams_in_trash.length > 0

/** The teams of the form as the text of a draft. */
export const teamsDraft = (limited: boolean, only: readonly string[]) => (limited ? ['only', ...only].join(' ') : 'every')

/** How each part of the form stands as a text, if nobody has written or chosen anything. */
export function unwritten(was: CrewView | undefined, { faces, accounts }: { faces: readonly string[]; accounts: readonly AccountView[] }) {
  return {
    name: was?.name ?? '',
    strengths: was?.strengths ?? '',
    portrait: (was ? faces.find((one) => one === was.portrait) : faces[0]) ?? null,
    account: was ? (was.account ?? NO_ACCOUNT) : (firstAccount(accounts)?.label ?? null),
    teams: was ? teamsDraft(isLimited(was), was.teams) : 'every',
  }
}

/** What the form shows: what somebody wrote or chose, or else what is there. `faces` are those
    that nobody else has. A face that somebody else took meanwhile isn't chosen any more. */
export function shownOf(
  drafts: Readonly<Record<string, Draft>>,
  was: CrewView | undefined,
  given: { faces: readonly string[]; accounts: readonly AccountView[] },
): Shown {
  const kept = (part: FormPart) => drafts[agentDraft(was?.id, part)]?.text
  const usual = unwritten(was, given)
  const face = kept('portrait')
  const teams = kept('teams') ?? usual.teams
  return {
    name: kept('name') ?? usual.name,
    strengths: kept('strengths') ?? usual.strengths,
    face: face !== undefined && given.faces.includes(face) ? face : usual.portrait,
    account: kept('account') ?? usual.account,
    isLimited: teams.startsWith('only'),
    only: teams.split(' ').slice(1).filter((one) => one !== ''),
  }
}

/** What goes to the server: a new agent as a whole, or for one that is there only what is
    different from `was`, the agent as it stood when the writing began. So nothing is put back
    that somebody else changed meanwhile, and the server can tell if it was the same thing. */
export function toSend(shown: Shown, was: CrewView | undefined, accounts: readonly AccountView[]): { agent: NewCrew; changes: Change[] | null } {
  const label = shown.account === NO_ACCOUNT ? null : shown.account
  const account = accounts.find((one) => one.label === label)
  // Whoever runs on an account is of its family. That follows only when the account is chosen
  // here: saving other words doesn't change what somebody set by hand.
  const follows = was === undefined || label !== was.account
  const agent: NewCrew = {
    name: shown.name.trim(),
    family: (follows ? account?.family : undefined) ?? was?.family ?? '',
    portrait: shown.face ?? was?.portrait ?? null,
    strengths: shown.strengths.trim(),
    account_label: label,
    teams: shown.isLimited ? [...shown.only] : [],
  }
  return { agent, changes: was ? agentChanges(was, agent, !shown.isLimited) : null }
}
