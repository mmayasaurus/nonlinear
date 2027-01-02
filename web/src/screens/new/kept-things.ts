import { nameOfChange } from '../../store/named.ts'
import { isWhole, readPlace } from '../canvas/marks.ts'
import type { DraftLine as Kept, SharedBasics } from '../../store/store.ts'
import type { Field } from '../../wire/Field.ts'
import type { What } from '../../wire/What.ts'
import { namedOf, readWhom, WHOM } from '../house-rules/who.tsx'
import { SETTINGS } from '../settings/table.ts'
import { isAccountDraft } from '../crew/account-draft.ts'
import { agentOfDraft } from '../crew/agent-draft.ts'
import { read as readAutomation } from '../rules/draft.ts'
import { sentence } from '../rules/words.ts'
import type { NoteView } from '../../wire/NoteView.ts'
import { OUTPUT_COMMENT } from '../../parts/drafts.ts'
import { CODE_QUOTES_DRAFT, composeWithQuotes, quoteLabel, quotesIn } from '../../parts/side-tabs/code-quote.ts'
import { parseChatFiles } from '../chats/live.tsx'
import { KEY_FORM, keptIn } from '../keys/kept-form.ts'
import { roomExtras, WORDS } from '../rooms/write.tsx'
import { initiativeWords } from '../initiatives/words.ts'
import { scheduleDraftWords } from '../repeats/words.ts'
import { readField } from '../table/field-draft.ts'
import type { HowFar } from '../welcome/how-far.ts'
import { isEmpty } from './draft.ts'
import { scaleOf, sizeName } from '../estimates/scale.ts'
import { typedSize } from '../estimates/size.tsx'
import { voteOfDraft } from '../votes/drafts.ts'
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

function updateField(name: string) {
  return /^(?:update(?: health)?(?: \d+)?|correction \d+(?: health)?)$/u.test(name) ? name.replace(' health', '') : undefined
}

/** The form that a draft is a part of. Nothing if it stands for itself. */
function formOf({ about, name }: Kept): string | undefined {
  if (/^page-\d+$/.test(about) && name.startsWith('page note ')) return name.replace(/ for$/, '')
  const decision = /^(become [mc]\d+)(?: project)?$/.exec(name)
  if (decision) return decision[1]
  if (/^canvas-\d+$/.test(about) && ['note', 'note for', 'note place'].includes(name)) return 'note'
  if ((about.startsWith('room-') || isIssue(about)) && (name === WORDS || Object.hasOwn(roomExtras, name))) return WORDS
  if (isIssue(about) && name === 'link title') return 'web link'
  if (isIssue(about)) return name.startsWith('code note') ? 'code note' : voteOfDraft(name) ? name.replace(/ \w+$/, '') : undefined
  if (about === 'welcome' && name === 'prefix') return 'team'
  if (about === 'add-team') return 'team'
  if (/^rule-(new|\d+)$/.test(about)) return 'words'
  if (about.startsWith('initiative-')) return 'initiative'
  if (about.startsWith('team-') && name.startsWith('new project ')) return 'new project'
  if (about.startsWith('team-') && name.startsWith('new status ')) return 'new status'
  if (about.startsWith('team-') && name.startsWith('new label ')) return 'new label'
  if (about.startsWith('project-')) return updateField(name) ?? /^(new milestone|milestone \d+) /.exec(name)?.[1]
  if (about === 'crew' && name.startsWith('account ')) return 'account'
  if (/^chat-\d+$/.test(about) && (name === 'words' || name === 'picks' || name === CODE_QUOTES_DRAFT)) return 'message'
  const agent = about === 'crew' ? agentOfDraft(name) : undefined
  return agent && `agent ${agent.id === undefined ? 'new' : String(agent.id)}`
}

export const isIssue = (about: string) => /^[A-Z][A-Z0-9]*-\d+$/.test(about)

/** Drafts of the automations of a team that run on a schedule, each by the number of its automation. */
export const isSchedule = (about: string) => /^rules-\d+-schedule$/.test(about)

/** A new issue that is on its way to the server is no draft now, and one with nothing but a team
    has nothing that anybody would write again. */
export function isLeftOut({ id, about, drafts }: KeptThing, creating: string | undefined, unsure: Readonly<Record<string, string>>): boolean {
  // The project choice alone can't reopen a decision.
  if (drafts.some(({ name }) => /^become [mc]\d+ project$/.test(name)) &&
      !drafts.some(({ name, text }) => /^become [mc]\d+$/.test(name) && text.trim() !== '')) return true
  // Somebody chose a place for a note and wrote nothing.
  if (drafts.some((one) => ['note', 'code note'].includes(formOf(one) ?? '')) && !drafts.some(({ name, text }) => (name === 'note' || name === 'code note') && text.trim() !== '')) {
    const place = readPlace(drafts.find((one) => one.name === 'note place')?.text)
    return !place || (!place.marks && (isWhole(place.mark) || !('strokes' in place.mark)))
  }
  if (idOfNew(about) === undefined) return drafts.every(({ name, text, from }) =>
    text.trim() === '' && (from.trim() === '' || (name === 'words' && /^chat-\d+$/.test(about))))
  if (id === creating || id in unsure) return true
  return isEmpty(draftIn(id, textsIn(Object.fromEntries(drafts.map((one) => [one.name, one]))), { team: '', project: null, priority: 0, parent: null }))
}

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
  /** The address of a line of the list of screens, what its parts stand for, and any words
      behind `?` that say which draft or thing to open. */
  at?: { screen: string; parts?: Record<string, string | number>; choices?: Record<string, string> } | undefined
  /** What it belongs to isn't there any more, as far as the window knows by itself. Of an issue
      only the server knows. */
  isGone?: true
}

type Known = Pick<SharedBasics, 'teams' | 'projects' | 'labels' | 'crew' | 'retired'> & {
  initiatives?: readonly { id: number; name: string }[] | undefined
  notes?: readonly NoteView[] | undefined
  templates?: readonly { id: number; name: string; team?: string | null }[] | undefined
}

/** Names of drafts that are no fields, and what stands before "TST-14". The third part says
    whether the issue page has a place to show the words (its own field, or "You were writing"
    once that place is gone). Without it "Copy it" stays in Drafts. */
const ofIssue: [RegExp, string, boolean][] = [
  [/^(web link|link title)$/, 'A web link on', true],
  [/^comment$/, 'A comment on', true],
  [/^comment \d+$/, 'A change to a comment on', true],
  [/^answer \d+$/, 'An answer to a question about', true],
  [/^check \d+$/, 'What you saw when you checked', true],
  [/^check$/, 'What you saw when you checked', false],
  [/^send back \d+$/, 'What is missing in', true],
  [/^(?:line \d+|new line(?: \d+)?)$/, 'A requirement for', true],
  [/^tick \d+$/, 'Proof for', true],
  [/^prove$/, 'Proof for', false],
  [/^vote \d+ (?:size|why)$/, 'Your vote on', true],
  [/^handoff$/, 'A handoff for', false],
  [/^resolve$/, 'What was found out about', false],
]
/** Fields of an issue whose draft the issue page shows itself. */
const shownIssueFields: readonly string[] = ['title', 'description', 'touches']
const fields: readonly string[] = ['title', 'description', 'area', 'touches', 'done_means', 'name', 'goal', 'agreement', 'strengths', 'text', 'body', 'family', 'account', 'shown_name'] satisfies Field[]

/** What each step of the first start keeps, by the title of that step and which step shows it. */
const ofStart: Readonly<Record<string, { title: string; step: HowFar }>> = {
  team: { title: 'Your first team', step: 'team' },
  prefix: { title: 'Your first team', step: 'team' },
  folder: { title: 'Second backup folder', step: 'backup' },
  agent: { title: 'Your first agent', step: 'agent' },
}

const GROUP_NAME = 'name of the group '

/** What `draftAbout` of the store made a name of. */
function whatOf(about: string): What | undefined {
  if (isIssue(about)) return { issue: about }
  const [, kind, name = ''] = /^(project|team|status|label|crew|fact|comment)-(.+)$/.exec(about) ?? []
  if (kind === undefined) return undefined
  return kind === 'team' ? { team: name } : ({ [kind]: Number(name) } as What)
}

/** "L", and below that the reason. */
function voteWords(issue: string, drafts: readonly Kept[], known: Known): string {
  const textOf = (kind: 'size' | 'why') => drafts.find(({ name }) => voteOfDraft(name)?.kind === kind)?.text.trim() ?? ''
  const size = typedSize(textOf('size'))
  const scale = scaleOf(known, issue.slice(0, issue.lastIndexOf('-')))
  return [size !== null && scale ? sizeName(size, scale) : textOf('size'), textOf('why')].filter((text) => text !== '').join('\n')
}

export function saidOf({ about, drafts }: KeptThing, known: Known, begins: Begins, welcome?: HowFar, copy = false): Said {
  const textOf = (name: string) => drafts.find((one) => one.name === name)?.text.trim() ?? ''
  const withQuotes = (body: string) => {
    const quotes = quotesIn(textOf(CODE_QUOTES_DRAFT))
    return copy ? composeWithQuotes(quotes, body) : [body, ...quotes.map(quoteLabel)].filter(Boolean).join('\n')
  }
  const [first] = drafts
  const name = first?.name ?? ''
  const all = (names: readonly string[]) => names.map(textOf).filter((text) => text !== '').join('\n')
  const id = idOfNew(about)
  if (id !== undefined) {
    const { title, description, doneMeans, list } = draftIn(id, textsIn(Object.fromEntries(drafts.map((one) => [one.name, one]))), begins)
    return {
      title: title.trim() || (list !== undefined ? 'A list of new issues' : 'Untitled issue'),
      words: [description.trim(), ...doneMeans.map(({ text }) => text)].filter((text) => text !== '').join('\n'),
      at: { screen: '/new' },
    }
  }
  if (/^initiative-\d+$/.test(about)) return {
    title: about === 'initiative-0' ? 'New initiative' : 'Edit initiative',
    words: initiativeWords(Object.fromEntries(drafts.map((one) => [one.name, one])), known),
    at: { screen: '/roadmap', choices: { initiative: about.slice(11) } },
  }
  if (about === 'add-team') {
    return { title: 'A new team', words: all(['name', 'prefix']) || 'Something that you chose', at: { screen: '/teams/new' } }
  }
  if (first && about === 'crew') {
    if (name.startsWith('talk ')) return {
      title: 'Talk between agents', words: first.text.trim(), at: { screen: '/crew', choices: { talk: 'change' } },
    }
    if (/^model \d+$/.test(name)) return { title: 'Model settings', words: first.from, at: { screen: SETTINGS, parts: { page: 'models' } } }
    if (name.startsWith('monthly ')) return {
      title: `Monthly plan price for ${first.from || name.slice(8)}`,
      words: first.text.trim(),
      at: { screen: '/usage/:page?', choices: { plan: name.slice(8) } },
    }
    if (name.startsWith('account ')) return { title: 'A new AI account', words: all(['account name']), at: { screen: SETTINGS, parts: { page: 'accounts' } } }
    if (isAccountDraft(name)) return { title: `Another name for the account ${first.from}`, words: first.text.trim(), at: { screen: SETTINGS, parts: { page: 'accounts' } } }
    const agent = agentOfDraft(name)
    if (agent) {
      const its = known.crew.find((one) => one.id === agent.id)
      const written = drafts.filter((one) => ['name', 'strengths'].includes(agentOfDraft(one.name)?.part ?? '')).map(({ text }) => text.trim()).filter((text) => text !== '')
      return {
        title: agent.id === undefined ? 'A new agent' : `A change to ${its?.name ?? 'an agent'}`,
        words: written.join('\n') || 'Something that you chose',
        at: { screen: '/crew' },
        ...(agent.id !== undefined && !its && { isGone: true }),
      }
    }
  }
  const words = first?.text.trim() ?? ''
  if (about === 'sidebar') return { title: 'A sidebar section name', words }
  if (name === 'view-name' && /^saved-\d+$/.test(about)) {
    return { title: 'A saved view', words, at: { screen: '/view/:view', parts: { view: about.slice(6) } } }
  }
  if (name === 'long chat tokens' || name === 'long chat percent' || name === 'long chat after') {
    const title = name === 'long chat after' ? 'Times the context must be shortened' : name === 'long chat tokens' ? 'Context in tokens' : 'Context in percent'
    if (about === 'owner') return { title, words, at: { screen: SETTINGS, parts: { page: 'chats' } } }
    if (about.startsWith('crew-')) return { title, words, at: { screen: '/crew', choices: { agent: about.slice(5) } } }
    if (about.startsWith('chat-')) return { title, words, at: { screen: '/chats', choices: { chat: about.slice(5) } } }
    if (about.startsWith('project-')) return { title, words, at: { screen: '/project/:project/settings', parts: { project: about.slice(8) } } }
  }
  if (about === 'owner' && name === 'name') return { title: 'Your name', words, at: { screen: SETTINGS } }
  if (about === 'owner' && name === 'waits_for_me') return { title: 'The limit on new work', words, at: { screen: '/waiting' } }
  if (about === 'owner' && name.startsWith('finding.')) return { title: 'Search settings', words, at: { screen: SETTINGS, parts: { page: 'search' }, choices: { setting: name } } }
  if (about === 'crew' && name.startsWith(KEY_FORM)) {
    const { customName, address } = keptIn(words) ?? {}
    return {
      title: 'A new API key', words: [customName, address].filter(Boolean).join('\n') || 'Something that you chose',
      at: { screen: SETTINGS, parts: { page: 'accounts' } },
    }
  }
  if (about === 'welcome') {
    const start = ofStart[name]
    const canGo = start !== undefined && (welcome === undefined || welcome === start.step)
    return {
      title: start?.title ?? 'Something about your first start',
      words: all(['team', 'prefix', 'folder', 'agent']) || words,
      ...(canGo && { at: { screen: '/welcome' } }),
    }
  }
  if (/^ask-\d+$/.test(about)) {
    const canGo = /^answer \d+$/.test(name)
    return {
      title: 'An answer to something that Nonlinear told you',
      words,
      ...(canGo && { at: { screen: '/waiting', choices: { open: about } } }),
    }
  }
  if (/^chat-\d+$/.test(about)) {
    const at = { screen: '/chats', choices: { chat: about.slice(5) } } as const
    if (name === 'words' || name === 'picks' || name === CODE_QUOTES_DRAFT) {
      const written = textOf('words')
      const files = parseChatFiles(textOf('picks')).map(({ name: fileName }) => fileName)
      return {
        title: written === '' && files.length > 0 ? 'Files waiting to send in a chat' : 'A message in a chat',
        words: withQuotes([written, files.join(', ')].filter(Boolean).join('\n')),
        at,
      }
    }
    if (name === 'name') return { title: 'A new name for a chat', words, at }
    if (name === 'instructions') return { title: 'Instructions for a chat', words, at }
    if (name === 'handoff correction') return { title: 'A handoff correction', words, at }
    if (name.startsWith('line ')) return { title: `A setting in a chat (${name.slice(5)})`, words, at }
    return { title: 'Something in a chat', words, at }
  }
  if (/^folder-\d+$/.test(about)) {
    const path = name.replace(/^(file|create|rename) /, '')
    const title = name.startsWith('create ') ? 'New file' : name.startsWith('rename ') ? `Rename ${path}` : path
    const action = /^(create|rename) /.exec(name)?.[1]
    return { title, words: first?.text ?? '', at: { screen: '/docs', choices: { folder: about.slice(7), path, ...(action && { draft: action }) } } }
  }
  if (/^page-\d+$/.test(about)) {
    if (name.startsWith('page note ')) {
      const body = drafts.find(({ name }) => !name.endsWith(' for'))
      return { title: `Note on page ${about.slice(5)}`, words: body?.text ?? '', at: { screen: '/docs', choices: { doc: about.slice(5), note: name.replace(/ for$/, '') } } }
    }
    const place = name === 'name' ? 'Page name' : name === 'how' || name === 'wrong' ? 'Page review' : 'Page text'
    return { title: `${place} for page ${about.slice(5)}`, words: first?.text ?? '' }
  }
  if (/^canvas-\d+$/.test(about)) {
    const canvas = about.slice(7)
    const at = { screen: '/canvas/:canvas', parts: { canvas } } as const
    if (name.startsWith('hand ')) return { title: 'Edits to a screen on canvas ' + canvas, words: copy ? textOf(name) : 'Choose Resume edits… on the canvas.', at }
    if (name.startsWith('part ')) return { title: 'Screen text on canvas ' + canvas, words: first?.text ?? '', at }
    return { title: 'Note on canvas ' + canvas, words: textOf('note'), at }
  }
  if (/^note-\d+$/.test(about)) {
    const note = about.slice(5)
    const pin = known.notes?.find(({ id }) => String(id) === note)?.pin
    return {
      title: 'Reply to note ' + note, words,
      ...(pin ? { at: 'canvas' in pin
        ? { screen: '/canvas/:canvas', parts: { canvas: pin.canvas.canvas }, choices: { note } }
        : 'page' in pin
          ? { screen: '/docs', choices: { doc: String(pin.page.page), note } }
          : { screen: '/issue/:issue', parts: { issue: pin.lines.issue }, choices: { view: 'code', note } } }
        : known.notes && { isGone: true }),
    }
  }
  const template = /^template-(all|\d+)-(new|\d+)$/.exec(about)
  if (template) {
    const shared = template[1] === 'all'
    const team = shared ? known.teams[0] : known.teams.find(({ id }) => String(id) === template[1])
    const id = template[2] ?? ''
    const exists = id === 'new' || known.templates?.some((one) => String(one.id) === id && one.team === (shared ? null : team?.prefix))
    return {
      title: 'Issue template · ' + name, words,
      ...(team && exists ? { at: { screen: '/team/:team/settings/:page?', parts: { team: team.prefix, page: 'templates' }, choices: { scope: shared ? 'all' : 'team', template: id } } }
        : exists === false || !team ? { isGone: true } : {}),
    }
  }
  if (/^rules-\d+$/.test(about)) {
    const team = known.teams.find(({ id }) => about === `rules-${String(id)}`)
    const draft = readAutomation(words)
    const sentences = [...draft.others.map((one) => readAutomation(one).words), draft.words]
      .flatMap((one) => one ? [[one.name, sentence(one, known)].filter(Boolean).join('\n')] : [])
    return {
      title: name === 'new' ? 'New automation' : 'Changes to an automation',
      words: sentences.length ? sentences.join('\n\n') : words,
      ...(team && /^(new|\d+)$/.test(name) ? { at: { screen: '/team/:team/settings/:page?', parts: { team: team.prefix, page: 'automations' }, choices: { automation: name } } } : !team ? { isGone: true } : {}),
    }
  }
  if (first && isSchedule(about)) {
    const team = known.teams.find(({ id }) => about === `rules-${String(id)}-schedule`)
    const its = scheduleDraftWords(first, known.templates)
    return {
      title: `${name === 'new' ? 'New schedule' : its.name === undefined ? 'Schedule changes' : `Changes to schedule “${its.name}”`}${team ? ` · ${team.name}` : ''}`,
      words: its.words,
      ...(team ? { at: { screen: '/team/:team/settings/:page?', parts: { team: team.prefix, page: 'automations' } } } : { isGone: true }),
    }
  }
  if (/^rule-(new|\d+)$/.test(about)) {
    const forWhom = readWhom(textOf(WHOM)).map((key) => namedOf(key, known).name)
    const words = [textOf('words'), forWhom.length ? `For: ${forWhom.join(', ')}` : ''].filter(Boolean).join('\n')
    return { title: about === 'rule-new' ? 'A new rule for agents' : 'Changes to a rule for agents', words, at: { screen: SETTINGS, parts: { page: 'rules' } } }
  }
  if (/^room-(everyone|project-\d+|one-\d+|pair-\d+-\d+)$/.test(about) || (isIssue(about) && (name.startsWith('become ') || drafts.some((one) => Object.hasOwn(roomExtras, one.name))))) {
    const post = /^become ([mc]\d+)/.exec(name)?.[1]
    const message = post ? textOf(`become ${post}`) : withQuotes(textOf(WORDS))
    const project = about.startsWith('room-project-') ? Number(about.slice(13)) : undefined
    return {
      title: post ? 'Decision from a message' : 'Room message',
      words: post ? message : message || words,
      at: { screen: '/rooms', choices: { room: about, ...(post && { post, decision: 'resume' }) } },
      ...(project !== undefined && !known.projects.some(({ id }) => id === project) && { isGone: true }),
    }
  }
  const what = whatOf(about)
  if (!what) return { title: 'Something that you wrote', words }
  const isField = fields.includes(name)
  /** "The goal of Wool". */
  const ofField = isField ? nameOfChange({ edit: [{ what, changes: [{ field: name as Field, from: null, to: null }] }] }, known) : undefined
  if ('issue' in what) {
    const attached = /^file (\d+) version (\d+)$/.exec(name)
    if (attached?.[1] && attached[2]) return {
      title: `File on ${about}`, words,
      at: { screen: '/issue/:issue/file/:file', parts: { issue: about, file: attached[1] }, choices: { version: attached[2] } },
    }
    if (name === OUTPUT_COMMENT) return { title: `Comment on command output for ${about}`, words, at: { screen: '/issue/:issue', parts: { issue: about }, choices: { view: 'code' } } }
    if (name.startsWith('code note')) return { title: `Code note on ${about}`, words: textOf('code note'), at: { screen: '/issue/:issue', parts: { issue: about }, choices: { view: 'code' } } }
    const matched = ofIssue.find(([one]) => one.test(name))
    const canGo = shownIssueFields.includes(name) || matched?.[2] === true
    return {
      title: ofField ?? `${matched?.[1] ?? 'Something about'} ${about}`,
      words: name === 'web link' || name === 'link title' ? all(['link title', 'web link']) : voteOfDraft(name) ? voteWords(about, drafts, known) : words,
      ...(canGo && { at: { screen: '/issue/:issue', parts: { issue: about } } }),
    }
  }
  if ('project' in what) {
    const its = known.projects.find(({ id }) => id === what.project)
    if (name === 'view-name') return {
      title: 'A project view', words,
      at: { screen: '/project/:project/:page?', parts: { project: what.project, page: 'issues' } },
      ...(!its && { isGone: true }),
    }
    const [, kind] = /^new (rule|learned|decision)$/.exec(name) ?? []
    const called = its?.name ?? 'a project'
    const [milestone] = /^(new milestone|milestone \d+) /.exec(name) ?? []
    const update = updateField(name)
    if (update) {
      const [kind, id] = update.split(' ')
      return {
        title: kind === 'correction' ? `Changes to a project update for ${called}` : `A project update for ${called}`,
        words: textOf(update),
        at: { screen: '/project/:project/:page?', parts: { project: what.project }, choices: { way: 'updates', [kind === 'correction' ? 'correction' : 'draft']: id ?? '0' } },
        ...(!its && { isGone: true }),
      }
    }
    if (milestone !== undefined) return {
      title: `${milestone.startsWith('new') ? 'A new milestone' : 'A milestone'} of ${called}`,
      words: all([`${milestone}name`, `${milestone}note`]),
      at: { screen: '/project/:project/:page?', parts: { project: what.project } },
      ...((!its || (milestone.startsWith('milestone ') && !its.milestones?.some(({ id }) => milestone === `milestone ${String(id)} `))) && { isGone: true }),
    }
    const at: Said['at'] =
      name === 'agreement' || kind !== undefined
        ? { screen: '/project/:project/:page?', parts: { project: what.project, page: 'brain' } }
        : name === 'name' || name === 'goal' || name === 'shown_name'
          ? { screen: '/project/:project/settings', parts: { project: what.project } }
          : undefined
    return {
      title: ofField ?? (kind !== undefined ? `Something new for the shared brain of ${called}` : `Something about ${called}`),
      words,
      ...(at && { at }),
      ...(!its && { isGone: true }),
    }
  }
  if ('team' in what) {
    const its = known.teams.find(({ prefix }) => prefix === what.team)
    const inTeam = its ? ` in ${its.name}` : ''
    if (name === 'view-name') return {
      title: `A saved view${inTeam}`, words,
      at: { screen: '/team/:team/issues', parts: { team: what.team } },
      ...(!its && { isGone: true }),
    }
    if (name === 'new-field') return {
      title: `A custom field${inTeam}`, words: readField(words).name,
      at: { screen: '/team/:team/settings/:page?', parts: { team: what.team, page: 'issue-fields' }, choices: { setting: 'team-fields' } },
      ...(!its && { isGone: true }),
    }
    if (name.startsWith('new project ')) {
      return {
        title: `A new project${inTeam}`,
        words: all(['new project name', 'new project goal']),
        at: { screen: '/projects/new', choices: { team: what.team } },
        ...(!its && { isGone: true }),
      }
    }
    if (name.startsWith('new status ')) {
      return {
        title: `A new status${inTeam}`,
        words: all(['new status name']),
        at: { screen: '/team/:team/settings/:page?', parts: { team: what.team, page: 'issue-fields' }, choices: { setting: 'team-statuses' } },
        ...(!its && { isGone: true }),
      }
    }
    if (name.startsWith('new label ')) {
      return {
        title: `A new label${inTeam}`,
        words: all(['new label name', 'new label group']),
        at: { screen: '/team/:team/settings/:page?', parts: { team: what.team, page: 'issue-fields' }, choices: { setting: 'team-labels' } },
        ...(!its && { isGone: true }),
      }
    }
    if (name.startsWith(GROUP_NAME)) {
      return {
        title: `Another name for the group ${name.slice(GROUP_NAME.length)}${inTeam}`,
        words,
        at: { screen: '/team/:team/settings/:page?', parts: { team: what.team, page: 'issue-fields' }, choices: { setting: 'team-labels' } },
        ...(!its && { isGone: true }),
      }
    }
    return {
      title: ofField ?? `Something about ${its?.name ?? what.team}`,
      words,
      ...(name === 'name' && { at: { screen: '/team/:team/settings/:page?', parts: { team: what.team } } }),
      ...(!its && { isGone: true }),
    }
  }
  if ('fact' in what) {
    const [, project] = /^text\.(\d+)$/.exec(name) ?? []
    if (project !== undefined) {
      const id = Number(project)
      const its = known.projects.find((one) => one.id === id)
      return {
        title: its ? `A line of the shared brain of ${its.name}` : 'A line of the shared brain',
        words,
        at: { screen: '/project/:project/:page?', parts: { project: id, page: 'brain' } },
        ...(!its && { isGone: true }),
      }
    }
  }
  if ('status' in what && name === 'name') {
    const its = known.teams.find(({ statuses }) => statuses.some(({ id }) => id === what.status))
    return {
      title: ofField ?? 'The name of a status',
      words,
      ...(its ? { at: { screen: '/team/:team/settings/:page?', parts: { team: its.prefix, page: 'issue-fields' }, choices: { setting: 'team-statuses' } } } : { isGone: true }),
    }
  }
  if ('label' in what && name === 'name') {
    const its = known.labels.find(({ id }) => id === what.label)
    const team = its && (its.team === null ? known.teams[0]?.prefix : known.teams.find(({ prefix }) => prefix === its.team)?.prefix)
    const isGone = !its || (its.team !== null && team === undefined)
    return {
      title: ofField ?? 'The name of a label',
      words,
      ...(team !== undefined && { at: { screen: '/team/:team/settings/:page?', parts: { team, page: 'issue-fields' }, choices: { setting: 'team-labels' } } }),
      ...(isGone && { isGone: true }),
    }
  }
  return { title: ofField ?? 'Something that you wrote', words }
}
