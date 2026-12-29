import { nameOfChange } from '../../store/named.ts'
import type { DraftLine as Kept, SharedBasics } from '../../store/store.ts'
import type { Field } from '../../wire/Field.ts'
import type { What } from '../../wire/What.ts'
import { agentOfDraft } from '../crew/agent-draft.ts'
import { draftIn, idOfNew, textsIn, type Begins } from './kept.ts'

// Every draft that the store keeps, as things that somebody was writing: which belong together,
// what they are called, and where each one is written on.

/** Something that was written and not sent, with all that is kept of it. A form such as "New
    issue" has several drafts, and they go and come back together. */
export interface KeptThing {
  /** Stays the same as long as it is kept. Of a new issue it is the `id` of its draft. */
  id: string
  about: string
  drafts: readonly Kept[]
  /** When the server got the last of it. `null`: it is about to. */
  at: number | null
}

/** The form that a draft is a part of. Nothing if it stands for itself. */
function formOf({ about, name }: Kept): string | undefined {
  if (isIssue(about)) return undefined
  if (about === 'welcome' && name === 'prefix') return 'team'
  if (name.startsWith('new project ')) return 'new project'
  if (name.startsWith('account ')) return 'account'
  const agent = agentOfDraft(name)
  return agent && `agent ${agent.id === undefined ? 'new' : String(agent.id)}`
}

export const isIssue = (about: string) => /^[A-Z][A-Z0-9]*-\d+$/.test(about)

/** All that is kept, the one that was written last first, as the store has them. */
export function keptThings(all: readonly Kept[]): KeptThing[] {
  const things = new Map<string, Kept[]>()
  for (const one of all) {
    const id = idOfNew(one.about) ?? `${one.about} ${formOf(one) ?? one.name}`
    things.set(id, [...(things.get(id) ?? []), one])
  }
  return [...things].flatMap(([id, drafts]) => {
    const [first] = drafts
    return first ? [{ id, about: first.about, drafts, at: first.at }] : []
  })
}

/** What a thing is called, what somebody wrote, and the screen where it is written on. */
export interface Said {
  title: string
  /** Below that: the words, as they begin. */
  words: string
  /** The address of a line of the list of screens, and what its parts stand for. */
  at?: { screen: string; parts?: Record<string, string | number> } | undefined
  /** What it belongs to isn't there any more, as far as the window knows by itself. Of an issue
      only the server knows. */
  isGone?: true
}

type Known = Pick<SharedBasics, 'teams' | 'projects' | 'labels' | 'crew' | 'retired'>

/** Names of drafts that are no fields, and what stands before "TST-14". */
const ofIssue: [RegExp, string][] = [
  [/^comment$/, 'A comment on'],
  [/^comment \d+$/, 'A change to a comment on'],
  [/^answer \d+$/, 'An answer to a question about'],
  [/^check(?: \d+)?$/, 'What you saw when you checked'],
  [/^send back \d+$/, 'What is missing in'],
  [/^(?:line \d+|new line(?: \d+)?)$/, 'A line of “Done means” of'],
  [/^(?:tick \d+|prove)$/, 'What shows that a line is met, for'],
  [/^handoff$/, 'A handoff for'],
  [/^resolve$/, 'What was found out about'],
]
const fields: readonly string[] = ['title', 'description', 'area', 'touches', 'done_means', 'name', 'goal', 'agreement', 'strengths', 'text', 'body', 'family', 'account', 'shown_name'] satisfies Field[]

/** What each step of the first start keeps, by the title of that step. */
const ofStart: Readonly<Record<string, string>> = { team: 'Your first team', prefix: 'Your first team', folder: 'A second backup folder', agent: 'Your first agent' }

/** What `draftAbout` of the store made a name of. */
function whatOf(about: string): What | undefined {
  if (isIssue(about)) return { issue: about }
  const [, kind, name = ''] = /^(project|team|status|label|crew|fact|comment)-(.+)$/.exec(about) ?? []
  if (kind === undefined) return undefined
  return kind === 'team' ? { team: name } : ({ [kind]: Number(name) } as What)
}

export function saidOf({ about, drafts }: KeptThing, known: Known, begins: Begins): Said {
  const textOf = (name: string) => drafts.find((one) => one.name === name)?.text.trim() ?? ''
  const [first] = drafts
  const name = first?.name ?? ''
  const all = (names: readonly string[]) => names.map(textOf).filter((text) => text !== '').join('\n')
  const id = idOfNew(about)
  if (id !== undefined) {
    const { title, description, doneMeans } = draftIn(id, textsIn(Object.fromEntries(drafts.map((one) => [one.name, one]))), begins)
    return { title: title.trim() || 'A new issue without a title', words: [description.trim(), ...doneMeans.map(({ text }) => text)].filter((text) => text !== '').join('\n'), at: { screen: '/new' } }
  }
  if (first && !isIssue(about)) {
    if (name.startsWith('new project ')) return { title: 'A new project', words: all(['new project name', 'new project goal']), at: { screen: '/projects/new' } }
    if (name.startsWith('account ')) return { title: 'A new AI account', words: all(['account name']), at: { screen: '/crew/:page?', parts: { page: 'accounts' } } }
    const agent = agentOfDraft(name)
    if (agent) {
      const its = known.crew.find((one) => one.id === agent.id)
      const written = drafts.filter((one) => ['name', 'strengths'].includes(agentOfDraft(one.name)?.part ?? '')).map(({ text }) => text.trim())
      return {
        title: agent.id === undefined ? 'A new agent' : `A change to ${its?.name ?? 'an agent'}`,
        words: written.join('\n') || 'Something that you chose',
        at: { screen: '/crew/:page?' },
        ...(agent.id !== undefined && !its && { isGone: true }),
      }
    }
  }
  const words = first?.text.trim() ?? ''
  if (about === 'owner') return { title: 'Your name', words, at: { screen: '/preferences/:page?' } }
  if (about === 'welcome') return { title: ofStart[name] ?? 'Something about your first start', words: all(['team', 'prefix', 'folder', 'agent']), at: { screen: '/welcome' } }
  if (/^ask-\d+$/.test(about)) return { title: 'An answer to something that Nonlinear told you', words, at: { screen: '/waiting' } }
  const what = whatOf(about)
  if (!what) return { title: 'Something that you wrote', words }
  const isField = fields.includes(name)
  /** "The goal of Wool". */
  const ofField = isField ? nameOfChange({ edit: [{ what, changes: [{ field: name as Field, from: null, to: null }] }] }, known) : undefined
  if ('issue' in what) {
    const before = ofIssue.find(([one]) => one.test(name))?.[1]
    return { title: ofField ?? `${before ?? 'Something about'} ${about}`, words, at: { screen: '/issue/:issue', parts: { issue: about } } }
  }
  if ('project' in what) {
    const its = known.projects.find(({ id }) => id === what.project)
    const [, kind] = /^new (rule|learned|decision)$/.exec(name) ?? []
    const called = its?.name ?? 'a project'
    return {
      title: ofField ?? (kind !== undefined ? `Something new for the shared brain of ${called}` : `Something about ${called}`),
      words,
      at: kind !== undefined ? { screen: '/project/:project/:page?', parts: { project: what.project, page: 'brain' } } : { screen: '/project/:project/settings', parts: { project: what.project } },
      ...(!its && { isGone: true }),
    }
  }
  if ('team' in what) {
    const its = known.teams.find(({ prefix }) => prefix === what.team)
    return { title: ofField ?? `Something about ${its?.name ?? what.team}`, words, at: { screen: '/team/:team/settings/:page?', parts: { team: what.team } }, ...(!its && { isGone: true }) }
  }
  return { title: ofField ?? 'Something that you wrote', words }
}
