import { createContext, use, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Button } from '../parts/button.tsx'
import { dayAt } from '../parts/days.ts'
import { LinksProvider, TextLink } from '../parts/link.tsx'
import { PageHead } from '../parts/page-head.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { Brain } from '../screens/brain/brain.tsx'
import type { BrainLine } from '../screens/brain/line.ts'
import { Inbox } from '../screens/inbox/inbox.tsx'
import { FoldersPage } from '../screens/crew/folders-page.tsx'
import { WorktreesPage } from '../screens/crew/worktrees.tsx'
import type { NewsLine } from '../screens/inbox/lines.ts'
import type { InboxLine } from '../wire/InboxLine.ts'
import { OWNER } from '../screens/issues/words.tsx'
import { groupMine } from '../screens/mine/group.ts'
import { MyIssues } from '../screens/mine/mine.tsx'
import { MadeUpLook } from './issues.tsx'
import { roomKey } from '../screens/rooms/words.ts'
import { aboutOf } from '../screens/panes/store.ts'
import { isMakingProject, ProjectNew } from '../screens/project/new.tsx'
import { ProjectSettings } from '../screens/project/settings.tsx'
import { ProjectScreen } from '../screens/project/top.tsx'
import { TeamGitHub } from '../screens/team/github.tsx'
import { MergeChoices } from '../screens/team/git-settings.tsx'
import { TeamNew } from '../screens/team/new.tsx'
import { Proof } from '../screens/team/proof.tsx'
import { TeamSwitch } from '../screens/team/switch.tsx'
import { countWaiting } from '../screens/waiting/sort.ts'
import { Waiting } from '../screens/waiting/waiting.tsx'
import { asLine, lineNow, withLine } from '../store/who-checks.ts'
import { usualLook, useLook } from '../theme/look.ts'
import type { AskView } from '../wire/AskView.ts'
import type { CrewView } from '../wire/CrewView.ts'
import type { LabelView } from '../wire/LabelView.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import type { IssueView } from '../wire/IssueView.ts'
import type { Op } from '../wire/Op.ts'
import type { MergeRules } from '../wire/MergeRules.ts'
import type { ProjectView } from '../wire/ProjectView.ts'
import type { TeamView } from '../wire/TeamView.ts'
import type { NameFolder } from '../wire/NameFolder.ts'
import type { NameFolders } from '../wire/NameFolders.ts'
import { NO, savedFolders, WAYS, YES } from '../screens/said/folders.ts'
import { PreferencesColumn, PreferencesHead } from '../screens/preferences/head.tsx'
import type { UnsavedOp } from '../parts/on-its-way.ts'
import { asked as askedLook } from './asked.ts'
import { worktreeSamples } from './crew-samples.ts'
import { changed, madeUp, type MadeUp, type Takes } from './made-up-store.ts'
import { NamesPage, Part, Row } from './part.tsx'
import { circle } from './rooms-samples.ts'
import { useSendings } from './rooms.tsx'
import './screens-waiting.css'

// "Waiting on you" and what belongs to it, as whole screens with made-up things:
// `gallery.html?only=WaitingAsk`, with `&mode=dark`, `&away`, `&slow` or `&fails` if that is to
// be seen. At the left stands what was sent, and what the window would say isn't saved. A test
// says what an agent does meanwhile with the event `gallery-do`, such as `passed-on`.

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const now = Date.now()
const today = dayAt(now)
const asked = new URLSearchParams(window.location.search)
const AWAY = 'Unavailable while Nonlinear isn’t responding'
const awayAtFirst = asked.has('away') ? AWAY : undefined

const crew: CrewView[] = (
  [
    ['agent-a', 'sheep-white'], ['agent-b', 'sheep-four-horns'], ['agent-c', 'skein-yellow'], ['agent-d', 'spindle-blue'], ['agent-e', 'sheep-cream'],
  ] as const
).map(([name, portrait], id) => ({ id, name, portrait, family: 'claude', strengths: '', account: null, teams: [], teams_in_trash: [], on_shift: true }))

const statuses = [
  ['todo', 'To do'], ['progress', 'In progress'], ['review', 'In review'], ['merged', 'Needs a check'], ['done', 'Done'],
].map(([kind = '', name = ''], id) => ({ id, name, kind, hidden: false }))
const teams: TeamView[] = [{ id: 1, prefix: 'TST', name: 'Test', statuses, related_by_name: false, proof_rules: {}, who_checks: [{ project: null, type: null, issues: 'other_kind', pulls: null }], repos: [] }]

const titles: Record<string, string> = {
  'TST-3': 'Copy the database off the Mac every night',
  'TST-6': 'Undo anything an agent did',
  'TST-9': 'Draw the pencil icon set',
  'TST-15': 'Waiting on you inbox',
  'TST-21': 'Bring issues over from another tracker',
  'TST-34': 'Labels that mean the same',
}
const about = (id: string) => {
  const title = titles[id]
  return title === undefined ? undefined : { title, href: `#${id}`, hasProject: id !== 'TST-9' }
}

const ask = (id: number, more: Partial<AskView>): AskView => ({
  id, issue: null, crew: null, question: '', choices: [], pick: null, reason: null, meanwhile: null,
  asked_at: now, answer: null, answered_at: null, reported_by: null, reopened_at: null, closed_itself: false, ...more,
})

const asks: AskView[] = [
  ask(15, {
    issue: 'TST-15', crew: 'agent-b', asked_at: now - 8 * MIN, question: 'Should answered questions stay in the inbox for a day?',
    choices: ['Keep them for a day\nGreyed out at the bottom, then gone.', 'Remove them right away\nYou can still find them on their issue.'],
    pick: 'Keep them for a day',
    reason: 'Keeping them makes it easy to change your mind. Removing them right away keeps the list short. I’d keep them, greyed out at the bottom, so they never get in your way.',
    meanwhile: 'I go on with the order of the list.',
  }),
  ask(21, { issue: 'TST-21', crew: 'agent-c', asked_at: now - 25 * MIN, question: 'The import failed three times. Keep trying, or hand it over?' }),
  ask(9, { issue: 'TST-9', crew: 'agent-e', asked_at: now - HOUR, question: 'Which pencil line do you like: thin or medium?', choices: ['Thin', 'Medium'] }),
  ask(6, {
    issue: 'TST-6', crew: 'agent-a', asked_at: now - 30 * MIN, answered_at: now - 20 * MIN, reported_by: 'agent-a',
    question: 'OK to remove 3 finished worktrees?', answer: 'Yes, remove them.', reason: 'All of it is merged, and they take 4 GB.',
  }),
  ask(2, { question: "The last backup didn't work. Free up disk space. Check that you can write to the \"backups\" folder in Nonlinear's data folder and change its contents.", asked_at: now - 5 * HOUR, answered_at: now - 4 * HOUR, answer: 'This works again.' }),
  ask(34, {
    issue: 'TST-34', crew: 'agent-d', asked_at: now - 7 * HOUR, answered_at: now - 6 * HOUR,
    question: 'May two labels become one of ours?', answer: 'Yes, if the name is the same.',
  }),
]
const notice = ask(40, {
  asked_at: now - 4 * MIN,
  question: 'The second backup folder can’t be reached. Connect the disk it’s on. If it is connected, check that it has free space and that you’re allowed to change the folder, or choose another folder. The backups on this Mac still work.',
})

/** What was asked about folders. `git`: it is the top of a repository. Each has the number of its
    question. The text is that of the server, with more in it than the page may show. */
const folderOf = (id: number, name: string, folder: string, git: boolean, counts: boolean | null = null): NameFolder => ({
  id, name, folder, repo: git ? `${folder}/.git` : null, counts, ask: id + 60, asked_at: now - id * MIN, answered_at: counts === null ? null : now - MIN,
})
const aboutFolder = (its: NameFolder, more: Partial<AskView> = {}) => ask(its.ask, {
  asked_at: its.asked_at, choices: [...WAYS], folder: its,
  question: `Is this one of your agents?\n\nAn agent has started in a new folder.\n\nThe name in the file, and below it the folder:\n> ${its.name}\n> ${its.folder}`,
  ...(its.counts !== null && { answer: its.counts ? YES : NO, answered_at: its.answered_at }), ...more,
})
const LONG = '/Users/somebody/Documents/Projects for others/2026/Winter catalogue/shop-website/.worktrees/new-front-page'
const longPath = folderOf(2, 'agent-d', LONG, true)
const noGit = folderOf(19, 'agent-c', '/Users/somebody/Downloads/label-printer', false)
/** Made to mislead. The core refuses all of these but the long one and the one in another script. */
const misleading: NameFolder[] = [
  folderOf(1, 'agent-a\nYour answer counts for\nNothing at all', '/Users/somebody/new\n\nYes, this is one of your own folders.\u2028Press Yes', false),
  folderOf(2, 'a\u202egent-b', '/Users/somebody/safe\u202egnp.exe/\u2066readme\u2069', true),
  folderOf(3, 'שלום', '/Users/somebody/שלום/דהו/projects/מה', false),
  // The first letter is a Cyrillic one.
  folderOf(4, '\u0430gent-a', '/Users/somebody/p\u0430yments/**bold** <b>x</b> [a](https://example.com)', true),
  folderOf(5, 'agent-'.repeat(16), `/Users/somebody/${'a folder with a long name '.repeat(8).trim()}/${'x'.repeat(240)}/${'deep/'.repeat(120)}end`, true),
]

const file = (id: number, name: string) => ({ id, name, version: 1, newest: 1, outside: false })
const film = file(1, 'undo-on-the-board.mov')
const both = file(2, 'both-values.png')
/** At the same time of day. A day isn't always 24 hours long. */
const yesterday = new Date(now).setDate(new Date(now).getDate() - 1)
const check: IssueView = {
  status_outside: false, project_outside: false, labels_outside: [], creator_is_person: false,
  id: 'TST-6', team: 'TST', title: titles['TST-6'] ?? '', description: '', type: 'feature', area: null, status: 'Needs a check',
  status_kind: 'merged', stuck: null, stuck_at: null, stuck_by: null, priority: 2, estimate: null, starts_on: null, began_at: null, due_on: null, project: 1,
  parent: null, labels: [], claim: null, needs_owner: false, owners: [], blocked_by: [], attachments: [], touches: [],
  proof_level: 'owner', own_proof_level: 'owner', owner_accepts: true, waiting_check_by: null, outside: false, handoffs: [], asks: [], waiting: false,
  who_checks: { who: 'other_kind', from: 'team', set_for: 'the team TST' },
  branch_name: '', links: [], named_in: [], named_in_total: 0, related_by_name: 0, pulls: [], created_by: 'agent-a', created_at: yesterday - DAY, status_since: yesterday - DAY, updated_at: yesterday, finished_at: null,
  done_means: [
    { id: 1, text: 'Every change in the history has an Undo', met_at: yesterday, proof: null, by: 'agent-a', attachment: film, gone_file: null },
    { id: 2, text: 'An undo can be undone', met_at: yesterday, proof: '40 changes, each one back and forth.', by: 'agent-a', attachment: null, gone_file: null },
    { id: 3, text: 'If it has changed since, both values are shown', met_at: yesterday, proof: null, by: 'agent-a', attachment: both, gone_file: null },
  ],
  comments: [{
    id: 1, author: 'agent-a', kind: 'resolution', author_is_person: false, check_mark: null, outside: false, at: yesterday, attachment: null, gone_file: null,
    body: 'Every change in the history has an Undo now. Claims and answers don’t, because an agent went on from there.',
  }],
}
/** The same, and two of the files that showed it aren't there any more. */
const lostFiles: IssueView = {
  ...check,
  done_means: check.done_means.map((line, i) => (i === 1 ? line : { ...line, attachment: null, gone_file: { id: line.id, removed: i === 0 } })),
}

/** The owner filed it, and agents wrote two of the lines by which it is accepted. */
const agentsLines: IssueView = {
  ...check,
  created_by: 'owner',
  done_means: check.done_means.map((line, i) => (i === 0 ? line : { ...line, written_by: i === 1 ? 'agent-a' : 'agent-b' })),
}

/** The store that is made up, one for a page, and whether something else is looked at now. */
const Made = createContext<{ store: MadeUp; isElsewhere: boolean; off: string | undefined; lose: () => void } | null>(null)

/** The store of the page, with a server that does this with what it gets. */
export function useMade(takes: Takes) {
  const made = use(Made)
  if (!made) throw new Error('A screen of the gallery needs its made-up store around it.')
  const { store } = made
  useLayoutEffect(() => {
    store.serve(takes)
  })
  return made
}

/** What an agent does meanwhile, by its name, as a test says it. */
export function useAgent(does: Record<string, () => void>) {
  const made = use(Made)
  useEffect(() => {
    // It is drawn at once, or whatever a test does next can come before it.
    const hear = (event: Event) => {
      const what = (event as CustomEvent<string>).detail
      flushSync(() => {
        if (what === 'away') made?.lose()
        else if (what === 'fails') made?.store.fail(true)
        else if (what === 'works') made?.store.fail(false)
        else if (what === 'holds') made?.store.hold(true)
        else if (what === 'answers') made?.store.hold(false)
        else does[what]?.()
      })
    }
    window.addEventListener('gallery-do', hear)
    return () => {
      window.removeEventListener('gallery-do', hear)
    }
  })
}

/** What is said about names in folders, on whichever page. */
const aboutFolders = (op: Op) => (typeof op === 'object' && 'window' in op && typeof op.window === 'object' ? op.window : undefined)

/** What the server says to an answer that hasn't seen the newest one. Nothing if it has. */
const isNewer = ({ counts, answered_at }: NameFolder, says: boolean, seen: number | null | undefined) => {
  if (counts === null || counts === says || seen === answered_at) return undefined
  const stays = counts ? 'Yes' : 'No'
  return `Meanwhile you also answered "${stays}". It stays "${stays}" until you answer again.`
}
/** Later than the one before, as in the core. */
const answeredNow = ({ answered_at }: NameFolder) => Math.max(Date.now(), (answered_at ?? 0) + 1)

export const elsewhere = <p className="one-screen-alone">Something else is looked at meanwhile.</p>
const inner = (op: Op, kind: string): Record<string, unknown> | undefined => {
  const from = typeof op === 'object' && 'owner' in op && typeof op.owner === 'object' ? op.owner : op
  return typeof from === 'object' && kind in from ? (from as Record<string, Record<string, unknown>>)[kind] : undefined
}

function WaitingNow({ from, checks: first = [], open: opened }: { from: AskView[]; checks?: IssueView[]; open: string | null }) {
  const [all, setAll] = useState(from)
  const [checks, setChecks] = useState(first)
  const [open, setOpen] = useState(opened)
  const [knowsAll, setKnowsAll] = useState(true)
  const change = (id: number, more: Partial<AskView>) => {
    setAll((before) => before.map((one) => (one.id === id ? { ...one, ...more } : one)))
  }
  /** An answer of the owner's. Of a question about a folder, the folder has it too. */
  const say = ({ id, folder }: AskView, words: string) => {
    const at = folder ? answeredNow(folder) : Date.now()
    change(id, { answer: words, answered_at: at, reported_by: null, ...(folder && { folder: { ...folder, counts: words === YES, answered_at: at } }) })
  }
  /** What the other window has answered, before this page hears of it. */
  const unseen = useRef<boolean>(undefined)
  const { store, isElsewhere, off } = useMade((op) => {
    const answer = inner(op, 'answer') as { ask: number; answer: string } | undefined
    const reject = inner(op, 'reject_report') as { ask: number } | undefined
    const verdict = inner(op, 'check') as { id: string } | undefined
    const one = all.find(({ id }) => id === (answer ?? reject)?.ask)
    const named = aboutFolders(op)
    if (named && 'answer_name_folder' in named) {
      const { id, counts, seen } = named.answer_name_folder
      const its = all.find(({ folder }) => folder?.id === id)
      if (!its?.folder) return 'There’s no such folder in the list.'
      if (unseen.current !== undefined) {
        const there = unseen.current
        unseen.current = undefined
        setTimeout(() => { say(its, there ? YES : NO) }, 200)
        return isNewer({ ...its.folder, counts: there, answered_at: Date.now() }, counts, seen)
      }
      const newer = isNewer(its.folder, counts, seen)
      if (newer !== undefined) return newer
      say(its, counts ? YES : NO)
    } else if (answer) {
      if (!one) return `There is no question ${String(answer.ask)}.`
      say(one, answer.answer)
    } else if (reject) {
      if (!one || one.reported_by === null) return `Nobody passed on an answer to question ${String(reject.ask)}.`
      change(reject.ask, { answer: null, answered_at: null, reported_by: null, reopened_at: Date.now() })
    } else if (verdict) {
      if (!checks.some(({ id }) => id === verdict.id)) return `${verdict.id} isn’t waiting for a check.`
      setChecks((before) => before.filter(({ id }) => id !== verdict.id))
    }
    return undefined
  })
  const inAnother = (words: string) => {
    const one = all.find(({ folder }) => folder)
    if (one) say(one, words)
  }
  // What agents do while the owner is here.
  useAgent({
    'passed-on': () => {
      change(15, { answer: 'Keep them for a day', answered_at: Date.now(), reported_by: 'agent-b' })
    },
    'passed-on-no-words': () => {
      change(15, { answer: 'Answered in chat', answered_at: Date.now(), reported_by: 'agent-b' })
    },
    // The page has the owner's answer before the store hears that the server took it.
    'answer-shows': () => {
      change(15, { answer: 'Only for an hour', answered_at: Date.now(), reported_by: null })
    },
    // The owner has a second window, and answers the first question about a folder there.
    'other-window-yes': () => { inAnother(YES) },
    'other-window-no': () => { inAnother(NO) },
    'other-window-yes-unseen': () => { unseen.current = true },
    // Or turns such questions off there.
    'other-window-off': () => {
      for (const { id, folder, answered_at } of all) if (folder && answered_at === null) change(id, { answer: 'This no longer applies.', answered_at: Date.now() })
    },
    another: () => {
      setAll((before) => [ask(50, { issue: 'TST-3', crew: 'agent-e', question: 'Every night, or every hour?', asked_at: Date.now() }), ...before])
    },
    'long-ask': () => {
      const long = 'I found two ways to do it, and each of them has something for it that I can say in many words. '.repeat(4).trim()
      change(15, { question: `${long}\n\n1. Keep them.\n2. Remove them.\n\nWhich one do you want?` })
    },
    'files-notice': () => {
      setAll((before) => [ask(41, { question: 'Three files couldn’t be copied. Look at each of them:\n\n- notes.md\n- board.png\n- film.mov', asked_at: Date.now() }), ...before])
    },
    'ask-gone': () => {
      setAll((before) => before.filter(({ id }) => id !== 15))
    },
    'notice-over': () => {
      change(40, { answer: 'This works again.', answered_at: Date.now() })
    },
    'knows-less': () => {
      setKnowsAll(false)
    },
    'knows-all': () => {
      setKnowsAll(true)
    },
    'check-over': () => {
      setChecks([])
    },
    'check-anew': () => {
      const again = { id: 2, author: 'agent-a', kind: 'resolution', author_is_person: false, check_mark: null, outside: false, at: Date.now(), attachment: null, gone_file: null, body: 'Now with the claims too.' }
      // One of its lines was changed since, so nobody has shown that one.
      const lines = check.done_means.map((line) => (line.id === 3 ? { ...line, met_at: null, by: null, attachment: null } : line))
      setChecks([{ ...check, outside: true, done_means: lines, comments: [...check.comments, again] }])
    },
  })
  if (isElsewhere) return elsewhere
  return (
    <Waiting
      {...store}
      off={off}
      summary={{ waiting: countWaiting(all, checks), teams: [], waits_for_me: null, held_agents: 0 }}
      asks={all}
      checks={checks}
      knowsAll={knowsAll}
      crew={crew}
      teams={teams}
      about={about}
      open={open}
      onOpen={setOpen}
      helpWith={() => ({
        actions: (
          <>
            <Button look="primary" off={off}>Choose another folder…</Button>
            <Button href="#backups">View backups</Button>
          </>
        ),
        note: 'This goes away by itself once the folder can be reached. If you close it and nothing changes, it comes back after a day.',
      })}
      fileHref={(one) => `#file-${String(one.id)}`}
      pull={() => 'with pull request 27, which is merged'}
      foldersHref="#folders"
      boardHref="#board"
    />
  )
}

// ---------- Names in folders ----------

const listedFolders: NameFolder[] = [
  folderOf(2, 'agent-d', '/Users/somebody/Code/garden-planner', true),
  { ...folderOf(3, 'agent-b', LONG, true, true), answered_at: now - 3 * MIN },
  folderOf(4, 'agent-c', '/Users/somebody/Downloads/label-printer', false, false),
  { ...folderOf(5, 'agent-e', '/Users/somebody/Code/recipe-box', true, true), answered_at: now - 14 * DAY },
  { ...folderOf(6, 'agent-c', '/Users/somebody/Desktop/from-the-workshop/exercise-3', false, false), answered_at: now - 19 * DAY },
]

/** `isClosed`: those without an answer aren't asked about any more, because the owner turned that
    off for a while. */
/** The part alone, under the head of its page. */
function FoldersAlone(given: Parameters<typeof FoldersNow>[0]) {
  return <FoldersNow {...given} around={(part, unsaved) => (
    <div className="prefs">
      <PreferencesHead on="permissions" saving={savedFolders(unsaved)} />
      <PreferencesColumn label="Settings, Permissions" place="permissions">{part}</PreferencesColumn>
    </div>
  )} />
}

function FoldersNow({ from = listedFolders, asks: first = true, isClosed = false, askHref = '#ask-', around = (part) => part }: {
  around?: (part: ReactNode, unsaved: readonly UnsavedOp[]) => ReactNode
  from?: NameFolder[]
  asks?: boolean
  isClosed?: boolean
  askHref?: string
}) {
  const [all, setAll] = useState<NameFolders>({ ask: first, folders: from })
  const [open, setOpen] = useState(() => (isClosed ? [] : from.flatMap(({ id, counts }) => (counts === null ? [id] : []))))
  const say = (id: number, counts: boolean) => {
    setAll((before) => ({ ...before, folders: before.folders.map((one) => (one.id === id ? { ...one, counts, answered_at: answeredNow(one) } : one)) }))
    setOpen((before) => before.filter((one) => one !== id))
  }
  const turn = (ask: boolean) => {
    setAll((before) => ({ ...before, ask }))
    if (!ask) setOpen([])
  }
  /** The other window turns the switch back right after this one, before this one has asked anew. */
  const isTurnedBack = useRef(false)
  const { store, isElsewhere, off } = useMade((op) => {
    const named = aboutFolders(op)
    if (named && 'answer_name_folder' in named) {
      const { id, counts, seen } = named.answer_name_folder
      const its = all.folders.find((one) => one.id === id)
      if (!its) return 'There’s no such folder in the list.'
      const newer = isNewer(its, counts, seen)
      if (newer !== undefined) return newer
      say(id, counts)
    }
    if (named && 'ask_about_folders' in named) {
      const { on } = named.ask_about_folders
      turn(isTurnedBack.current ? !on : on)
      isTurnedBack.current = false
    }
    return undefined
  })
  useAgent({
    // The owner's other window, or an agent that starts in one more folder.
    'other-window-yes': () => { say(2, true) },
    'other-window-no': () => { say(2, false) },
    'other-window-off': () => { turn(false) },
    'other-window-turns-back': () => { isTurnedBack.current = true },
    'another-folder': () => {
      const one = { ...folderOf(9, 'agent-a', '/Users/somebody/Code/one-more', false), asked_at: Date.now() }
      setAll((before) => ({ ...before, folders: [one, ...before.folders] }))
      setOpen((before) => [...before, one.id])
    },
  })
  const unsaved = store.useUnsaved()
  if (isElsewhere) return elsewhere
  return around(
    <FoldersPage
        {...store}
        off={off}
        now={all}
        crew={crew}
        isOpen={({ id }) => open.includes(id)}
        questionHref={(folder) => `${askHref}${String(folder.ask)}`}
      />,
    unsaved,
  )
}

/** The same part as the page Permissions shows it. */
export function FoldersInSettings({ isEmpty = false, ...where }: { askHref: string; isEmpty?: boolean }) {
  const [store] = useState(madeUp)
  return <Made value={{ store, isElsewhere: false, off: undefined, lose: () => undefined }}><FoldersNow {...where} {...(isEmpty && { from: [] })} /></Made>
}

// ---------- Inbox ----------

const dayOf = (at: number) => new Date(at).toLocaleDateString('sv')
const project = (id: number, name: string, color: string): ProjectView => ({
  id, team: 'TST', name, goal: '', color, state: 'started', priority: 0, labels: [], lead: 'agent-a', starts_on: null, due_on: null,
  health: null, orchestrator: null, shown_name: null,
  agreement: 'No two agents ever do the same work, and the owner can always see who has what. Write in plain English. If you need a technical word, explain it.',
})
const claims = project(1, 'Claims and status', 'prog')
const projects = [claims, project(2, 'Phone app', 'rev'), project(3, 'Look and feel', 'check')]

const row = (n: number, title: string, more: Partial<IssueRow> = {}): IssueRow => ({
  id: `TST-${String(n)}`, team: 'TST', title, status: 1, status_kind: 'todo', priority: 3, type: null, area: null, project: 1,
  parent: null, labels: [], owners: [], claim: null, flags: [], done_means: [0, 0], children: [0, 0], files: 0, comments: 0, pulls: [], pulls_in_all: 0,
  starts_on: null, began_at: null, blocked_by: [], due_on: null, order: n, outside: false, created_at: now - 9 * DAY, status_since: now - 9 * DAY, updated_at: now - HOUR, created_by: OWNER, finished_at: null, ...more,
})
const has = (name: string) => ({ crew: name, kind: 'work', since: now - HOUR, last_heard: now - 2 * MIN, running_quiet: false, ends_at: now + 28 * MIN })
const late = dayOf(now - 2 * DAY)
const finishedAt = (at: number) => ({ status_kind: 'done', finished_at: at })
const rows: IssueRow[] = [
  row(18, 'Answer a question from the lock screen', { owners: [OWNER], project: 2, priority: 2 }),
  row(26, 'A calendar that shows due dates and night shifts', { owners: [OWNER], project: 3, updated_at: now - DAY }),
  row(21, 'Bring issues over from another tracker', { status_kind: 'progress', priority: 2, claim: has('agent-c'), due_on: late, flags: ['stuck', 'waiting_on_you', 'flagged'] }),
  row(17, 'Claims expire when an agent goes quiet', { priority: 2, flags: ['flagged'] }),
  row(37, 'Drag a card between columns with the keyboard'),
  row(23, 'Show pull request checks on the card', { due_on: late }),
  row(12, 'Drag a card between columns', { status_kind: 'review', claim: has('agent-b') }),
  row(9, 'Draw the pencil icon set', { status_kind: 'review', priority: 4, flags: ['waiting_on_you', 'needs_owner'], updated_at: now - DAY }),
  row(30, 'Keep a claim while files change', { owners: [OWNER], ...finishedAt(now - 3 * HOUR) }),
  row(32, 'Save a full copy first', { owners: [OWNER], priority: 2, ...finishedAt(now - 4 * HOUR) }),
]
const others = [
  row(3, 'Copy the database off the Mac every night'), row(6, 'Undo anything an agent did'), row(22, 'Draw a mark for each priority', finishedAt(now)),
  row(24, 'Keep a draft when the window closes', finishedAt(now)), row(25, 'Show a picture that is attached', finishedAt(now)),
  row(27, 'Sort the list by due date', finishedAt(now)), row(29, 'End a claim with a handoff', finishedAt(now)), row(31, 'Say what a good handoff needs'),
]
const rowOf = (id: string) => [...rows, ...others].find((one) => one.id === id)

const news = (id: number, kind: InboxLine['kind'], n: number, ago: number, more: Partial<InboxLine> = {}): InboxLine => ({
  id, kind, issue: `TST-${String(n)}`, ask: null, at: now - ago * MIN, by: null, text: null, outside: false, pull: null, checked: false, count: 1, read_at: null, done_at: null, ...more,
})
const happened: InboxLine[] = [
  news(12, 'stuck', 21, 10, { by: 'agent-c', text: 'The import stops after the first page every time. I tried smaller batches and a slower pace. It stops at the same spot.' }),
  news(11, 'sent_back', 23, 52, { by: 'agent-d', text: 'The card shows the checks of the pull request before.' }),
  news(10, 'needs_somebody', 9, 87),
  news(9, 'pull_merged', 3, 1, { pull: 29 }), news(8, 'pull_merged', 31, 27, { pull: 30 }),
  news(7, 'finished', 29, 40, { by: 'agent-a' }), news(6, 'finished', 27, 61, { by: 'agent-e' }), news(5, 'finished', 32, 72, { by: 'agent-b' }),
  news(4, 'pull_merged', 25, 95, { pull: 28 }), news(3, 'finished', 30, 114, { by: 'agent-d', checked: true }), news(2, 'finished', 22, 164, { by: 'agent-e' }),
  news(13, 'asked', 15, 8, { by: 'agent-b' }),
  news(1, 'pull_merged', 6, 24 * 60, { pull: 27, read_at: now - DAY }),
]

/** So many more lines of what went well, for a list that is long. */
const many = (count: number) => Array.from({ length: Math.max(0, count - happened.length) }, (_, i) => news(1000 + i, 'finished', 24, 120 + i, { by: 'agent-a', read_at: i > 72 ? now - DAY : now }))

/** Two agents that went back and forth, in the room of an issue and in that of everyone. */
const circles: NewsLine[] = [
  { ...news(14, 'other', 34, 0), kind: 'went_in_circles', at: circle.at, circle },
  { ...news(15, 'other', 34, 0), kind: 'went_in_circles', issue: null, at: circle.at - MIN, circle: { ...circle, room: 'everyone', room_name: 'Everyone' } },
]

function InboxNow({ from }: { from: NewsLine[] }) {
  const [lines, setLines] = useState(from)
  const [open, setOpen] = useState<number | null>(null)
  const [isClaimed, setClaimed] = useState(true)
  const [isLong, setLong] = useState(false)
  const { store, isElsewhere, off } = useMade(() => undefined)
  const { all: leaving, send } = useSendings(store)
  const goesLater = useRef<() => void>(undefined)
  useAgent({
    shows: () => {
      goesLater.current?.()
    },
    'line-gone': () => {
      setLines((all) => all.filter(({ id }) => id !== 12))
    },
    'second-gone': () => {
      setLines((all) => all.filter(({ id }) => id !== 11))
    },
    'lines-above': () => {
      setLines((all) => [...Array.from({ length: 15 }, (_, i) => news(500 + i, 'stuck', 21, 0, { by: 'agent-a', text: 'It stops again.' })), ...all])
    },
    'claim-ends': () => {
      setClaimed(false)
    },
    'long-title': () => {
      setLong(true)
    },
    'new-line': () => {
      setLines((all) => [...all, news(100 + all.length, 'finished', 24, 0, { by: 'agent-a', at: Date.now() })])
    },
  })
  if (isElsewhere) return elsewhere
  return (
    <Inbox
      {...store}
      off={off}
      lines={lines}
      since={now - 192 * MIN}
      began={now}
      crew={crew}
      teams={known.teams}
      row={(id) => {
        const one = rowOf(id)
        if (!one || id !== 'TST-21') return one
        return { ...one, ...(!isClaimed && { claim: null }), ...(isLong && { title: `${one.title}, and ${'all that belongs to it '.repeat(20)}` }) }
      }}
      hrefOf={(id) => `#${id}`}
      today={today}
      open={open}
      onOpen={setOpen}
      onRead={(read) => {
        setLines((all) => all.map((one) => (read.includes(one.id) ? { ...one, read_at: Date.now() } : one)))
      }}
      onReadAll={() => {
        setLines((all) => all.map((one) => ({ ...one, read_at: one.read_at ?? Date.now() })))
      }}
      onGive={(issue, to) => {
        toast({ text: `This would give ${issue} to ${to}` })
      }}
      waitingHref="#waiting"
      roomHref={(one) => `#room-${one.room_name}`}
      leaving={leaving}
      onLeaveCircle={(one, then) => {
        send(roomKey(one.room), JSON.stringify({ leave_circle: one.room }), () => {
          then()
          const goes = () => { setLines((all) => all.filter(({ circle }) => circle !== one)) }
          // With `late` the page hears of it only when a test says so.
          if (new URLSearchParams(window.location.search).has('late')) goesLater.current = goes
          else goes()
        })
      }}
    />
  )
}

function MineNow() {
  const [all, setAll] = useState(rows)
  useAgent({
    'mine-gone': () => {
      setAll((before) => before.filter(({ id }) => id !== 'TST-18'))
    },
    // Copies of the first one that the owner has, so they come above all others but that one.
    'mine-above': () => {
      setAll((before) => before.flatMap((row) => (row.id === 'TST-18' ? [...Array.from({ length: 15 }, (_, i) => ({ ...row, id: `NEW-${String(i)}` })), row] : [row])))
    },
  })
  return (
    <MyIssues
      {...groupMine(all, { you: OWNER, isFiled: (id) => id !== 'TST-21', now })}
      known={known}
      today={today}
      looks={MadeUpLook}
      hrefOf={(id) => `#${id}`}
      onNew={soon('New issue')}
      onEdit={(edits) => {
        // As the server does it: without the flag, TST-21 isn't one of the owner's any more.
        const without = edits.flatMap(({ what, changes }) => ('issue' in what && changes.some(({ field, to }) => field === 'flagged' && to === false) ? [what.issue] : []))
        setAll((before) => before.map((row) => (without.includes(row.id) ? { ...row, flags: row.flags.filter((flag) => flag !== 'flagged') } : row)))
      }}
      onTrash={(ids) => {
        setAll((before) => before.filter(({ id }) => !ids.includes(id)))
      }}
      off={awayAtFirst}
    />
  )
}
const soon = (what: string) => () => {
  toast({ text: `This would open: ${what}` })
}

// ---------- The shared brain ----------

const fact = (id: number, kind: BrainLine['kind'], text: string, more: Partial<BrainLine> = {}): BrainLine => ({
  id, kind, text, project: claims.id, author: null, at: now - 12 * DAY, source: null, asked: null, checked_at: null, checked_by: null, check_again_on: null,
  last_used_at: null, last_used_by: null, ...more,
})
const used = (by: string, ago: number) => ({ last_used_by: by, last_used_at: now - ago * MIN })
const facts: BrainLine[] = [
  fact(2, 'rule', 'Claim before you code. If somebody has it, take something else.', used('agent-a', 12)),
  fact(1, 'rule', 'Merged isn’t done. Show that it works, or say what you couldn’t try.', used('agent-e', 1)),
  fact(5, 'decision', 'A claim ends after 30 quiet minutes', { at: now - HOUR, ...used('agent-b', 40) }),
  fact(4, 'decision', 'Undo covers one agent at a time, never everyone\n\nThe question was:\n> Everyone at once?', { at: now - DAY, asked: { by: 'agent-a', href: '#ask-3' } }),
  fact(3, 'decision', 'It stays on the Mac and the phone for now', { at: now - 5 * DAY, ...used('agent-d', 60), check_again_on: dayOf(now + 20 * DAY) }),
  fact(8, 'learned', 'The other tracker sends issues one page at a time. Use the marker, not a row count.', { author: 'agent-d', source: 'TST-21', ...used('agent-c', 4), checked_at: now - HOUR, at: now - HOUR }),
  fact(7, 'learned', 'Let the database refuse the second claim. Checking twice still fails.', { author: 'agent-a', source: 'TST-14', ...used('agent-b', 12), at: now - 2 * HOUR }),
  fact(6, 'learned', 'GitHub answers 5,000 requests an hour, and then none until the next hour.', { author: 'agent-c', source: 'TST-23', ...used('agent-e', 17 * 24 * 60), check_again_on: dayOf(now - DAY), at: now - 20 * DAY }),
]

const other: ProjectView = { ...project(3, 'Look and feel', 'check'), agreement: 'Of the other project. Keep it calm.' }

function BrainNow() {
  const [lines, setLines] = useState(facts)
  const [one, setOne] = useState(claims)
  const { store, isElsewhere, off } = useMade((op) => {
    const learn = inner(op, 'learn') as { kind: BrainLine['kind']; text: string } | undefined
    if (learn) setLines((all) => [...all, fact(100 + all.length, learn.kind, learn.text, { project: one.id, at: Date.now() })])
    if (typeof op !== 'object' || !('edit' in op)) return undefined
    for (const { what, changes } of op.edit) {
      if ('project' in what) {
        const next = changed(one, changes, 'this project')
        if (typeof next === 'string') return next
        setOne(next)
      } else if ('fact' in what) {
        const line = lines.find(({ id }) => id === what.fact)
        if (!line) return 'This line isn’t there any more.'
        const next = changed({ ...line, checked_by: line.checked_at === null ? null : (line.checked_by ?? 'owner') }, changes, 'this line')
        if (typeof next === 'string') return next
        const isChecked = changes.some(({ field }) => field === 'checked_by')
        setLines((all) => all.map((each) => (each.id === line.id ? { ...next, checked_by: null, ...(isChecked && { checked_at: Date.now(), check_again_on: null }) } : each)))
      }
    }
    return undefined
  })
  useAgent({
    'other-project': () => {
      setOne(other)
      setLines([fact(50, 'rule', 'A rule of the other project.', { project: other.id })])
    },
    'agent-changes': () => {
      setOne((before) => ({ ...before, agreement: 'New words of agent-a, all of them.' }))
    },
    'line-gone': () => {
      setLines((all) => all.filter(({ id }) => id !== 4))
    },
  })
  return (
    <ProjectScreen
      project={one}
      tab="brain"
      issuesHref="#issues"
      brainHref="#brain"
      settingsHref="#settings"
      onTrash={soon('the question before the trash')}
      crew={crew}
      onNew={soon('New issue')}
      off={off}
    >
      {isElsewhere ? elsewhere : (
        <Brain
          {...store}
          off={off}
          project={one}
          lines={lines}
          crew={crew}
          hrefOf={(id) => `#${id}`}
          today={today}
          onTrash={(id) =>
            store.ask(`trash fact ${String(id)}`, () => {
              setLines((all) => all.filter((line) => line.id !== id))
              return undefined
            })
          }
        />
      )}
    </ProjectScreen>
  )
}

// ---------- Teams and projects ----------

const labels: LabelView[] = [
  { id: 1, team: 'TST', group: 'Area', pick_one: true, name: 'Screens', color: 'check' },
  { id: 2, team: 'TST', group: 'Area', pick_one: true, name: 'Database', color: 'rev' },
  { id: 3, team: null, group: null, pick_one: false, name: 'Old idea', color: 'mut' },
]
const looks: ProjectView = {
  ...project(3, 'Look and feel', 'check'), goal: 'It is pleasant to look at all day, in light and in dark.', priority: 3, labels: [1],
  lead: 'agent-e', orchestrator: 'agent-e', starts_on: '2026-12-01',
}

function SettingsNow() {
  const [one, setOne] = useState(looks)
  const { store, isElsewhere, off } = useMade((op) => {
    if (typeof op !== 'object' || !('edit' in op)) return undefined
    for (const { changes } of op.edit) {
      const next = changed({ ...one, shown_name: one.shown_name ?? '' }, changes, 'this project')
      if (typeof next === 'string') return next
      setOne(next)
    }
    return undefined
  })
  useAgent({
    'lead-gone': () => {
      setOne((before) => ({ ...before, lead: null }))
    },
    'other-project': () => {
      setOne({ ...claims, starts_on: '2026-11-02', due_on: '2026-11-20' })
    },
    'agent-changes': () => {
      setOne((before) => ({ ...before, goal: 'New words of agent-a, all of them.' }))
    },
  })
  if (isElsewhere) return elsewhere
  return (
    <ProjectSettings
      {...store}
      off={off}
      project={one}
      crew={crew.map((somebody) => ({ ...somebody, id: somebody.id + 1 }))}
      labels={labels}
      today="2026-12-27"
      onTrash={soon('the question before the trash')}
    />
  )
}

function NewNow() {
  const [isOpen, setOpen] = useState(true)
  const [team, setTeam] = useState('TST')
  const [made, setMade] = useState<readonly string[]>([])
  const { store, off } = useMade((op) => {
    const { name } = (inner(op, 'add_project') ?? {}) as { name?: string }
    if (name !== undefined) setMade((all) => [...all, name])
    return undefined
  })
  const ofTeam = store.useDrafts(aboutOf({ team }))
  useAgent({
    'other-team': () => {
      setTeam('WEB')
    },
    'first-team': () => {
      setTeam('TST')
    },
  })
  return (
    <div className="one-screen-alone">
      <Button onPress={() => { setOpen(true) }}>{isMakingProject(ofTeam) ? 'Go on writing the project' : 'Add a project'}</Button>
      <ul aria-label="What was made">{made.map((name) => <li key={name}>{name}</li>)}</ul>
      <ProjectNew {...store} off={off} team={team} crew={crew} isOpen={isOpen} onClose={() => { setOpen(false) }} />
    </div>
  )
}

const threeTeams: TeamView[] = [...teams, { ...teams[0], id: 2, prefix: 'WEB', name: 'Website' }, { ...teams[0], id: 3, prefix: 'REC', name: 'Recipe book' }] as TeamView[]
const LONG_TEAM_WORD = 'supercalifragilisticexpialidocious'.repeat(3)
const teamNewStates = ['default', 'like', 'empty', 'loading', 'refused', 'away', 'long'] as const
type TeamNewState = (typeof teamNewStates)[number]

/** Gallery screen for "Add a team" (`gallery.html?only=TeamNew&state=...`). */
function TeamNewNow() {
  const initialState = teamNewStates.find((one) => one === asked.get('state')) ?? 'default'
  const [state, setState] = useState<TeamNewState>(initialState)
  const [isOpen, setOpen] = useState(true)
  const [made, setMade] = useState<readonly string[]>([])
  const lastLike = useRef<string | undefined>(undefined)
  const { store, off } = useMade((op) => {
    const likeOp = inner(op, 'add_team_like') as { prefix?: string; name?: string; like?: string } | undefined
    if (likeOp?.name !== undefined) {
      if (state === 'refused') return 'A team with that prefix is in Trash.'
      const label = `${likeOp.name} (${likeOp.prefix ?? ''})`
      lastLike.current = likeOp.like
      setMade((all) => [...all, label])
      return undefined
    }
    const addOp = inner(op, 'add_team') as { prefix?: string; name?: string } | undefined
    if (addOp?.name !== undefined) {
      if (state === 'refused') return 'A team with that prefix is in Trash.'
      const label = `${addOp.name} (${addOp.prefix ?? ''})`
      lastLike.current = undefined
      setMade((all) => [...all, label])
      return undefined
    }
    return undefined
  })
  const draft = store.useDrafts('add-team')
  const seeded = useRef<TeamNewState | null>(null)
  useLayoutEffect(() => {
    if (seeded.current === state) return
    seeded.current = state
    if (state === 'like' || state === 'refused' || state === 'away') {
      draft.write('name', 'Mobile app')
      draft.write('prefix', 'MOB')
      draft.write('like', 'TST')
    } else if (state === 'long') {
      draft.write('name', LONG_TEAM_WORD)
      draft.write('prefix', 'LONG')
      draft.write('like', 'LNG')
    } else if (state === 'loading') {
      draft.write('name', 'Design')
      draft.write('prefix', 'DES')
      draft.write('like', 'TST')
    } else {
      draft.throwAway('name')
      draft.throwAway('prefix')
      draft.throwAway('like')
    }
  }, [state, draft])
  const available = state === 'empty'
    ? []
    : state === 'long'
      ? [...threeTeams, { ...teams[0], id: 4, prefix: 'LNG', name: LONG_TEAM_WORD } as TeamView]
      : threeTeams
  const effectiveOff = state === 'away' ? AWAY : off
  const useSend = state === 'refused' ? useRefusedSend : store.useSend
  return (
    <div className="one-screen-alone">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
        {teamNewStates.map((one) => (
          <Button
            key={one}
            look={state === one ? 'primary' : 'secondary'}
            size="small"
            onPress={() => {
              setState(one)
              setOpen(true)
            }}
          >
            {one}
          </Button>
        ))}
      </div>
      <Button onPress={() => { setOpen(true) }}>Add a team</Button>
      <ul aria-label="What was made">{made.map((one) => <li key={one}>{one}</li>)}</ul>
      {isOpen && (
        <TeamNew
          key={state}
          useSend={useSend}
          useUnsaved={store.useUnsaved}
          useDrafts={store.useDrafts}
          teams={available}
          isMade={state === 'loading'}
          off={effectiveOff}
          onMade={(prefix, name) => {
            setOpen(false)
            toast({
              text: `${name} (${prefix}) added.`,
              ...(lastLike.current !== undefined && { note: 'Statuses, labels and review rules were copied.' }),
            })
          }}
          onClose={() => { setOpen(false) }}
        />
      )}
    </div>
  )
}

function useRefusedSend() {
  const made = use(Made)
  if (!made) throw new Error('Needs Made context')
  const base = made.store.useSend()
  return base.refused === undefined ? { ...base, refused: 'A team with that prefix is in Trash.' } : base
}
function SwitchNow() {
  const [team, setTeam] = useState('TST')
  const counts: Record<string, { open: number; waiting: number }> = { TST: { open: 17, waiting: 4 }, WEB: { open: 9, waiting: 1 } }
  return (
    <TeamSwitch
      teams={threeTeams}
      value={team}
      onChange={setTeam}
      counts={(prefix) => counts[prefix] ?? { open: 23, waiting: 0 }}
      settingsHref="#team"
      onAdd={soon('Add a team')}
      off={awayAtFirst}
    />
  )
}

/** What stands where the sidebar is. */
// ---------- A team's page "Proof" ----------

/** A team in which a type of work, a project and a type in a project have another choice. With
    `?lines=none` it has only its own. */
const proofTeam: TeamView = {
  id: 1, prefix: 'TST', name: 'Test', statuses, repos: [],
  related_by_name: false, proof_rules: { '*': 'agent', docs: 'checks', chore: 'checks' },
  // With `?reviews=` every pull request is reviewed first, except for chores.
  ...(asked.has('reviews') && { reviewers: { rules: [{ project: null, on: true, count: 1, take_next: true, order: [] }], numbers: [{ project: null, type: 'chore', count: 0 }] } }),
  who_checks: [
    { project: null, type: null, issues: 'other_kind', pulls: null },
    ...(asked.get('lines') === 'none'
      ? []
      : [
          { project: null, type: 'docs', issues: 'any_other', pulls: null } as const,
          { project: 1, type: 'bug', issues: 'nobody', pulls: 'owner' } as const,
          { project: 2, type: null, issues: 'owner', pulls: null } as const,
        ]),
  ],
}
const projectNames = new Map(projects.map(({ id, name }) => [id, name]))

function ProofNow() {
  const [team, setTeam] = useState(proofTeam)
  const { store, isElsewhere, off } = useMade((op) => {
    if (typeof op !== 'object' || !('edit' in op)) return undefined
    for (const { field, from, to } of op.edit.flatMap(({ changes }) => changes)) {
      if (field === 'proof_rules') {
        setTeam((before) => ({ ...before, proof_rules: to as TeamView['proof_rules'] }))
        continue
      }
      if (field === 'reviewers') {
        setTeam((before) => {
          const next = { ...before }
          delete next.reviewers
          return to === null ? next : { ...next, reviewers: to as unknown as NonNullable<TeamView['reviewers']> }
        })
        continue
      }
      const [seen, wanted] = [asLine(from), asLine(to)]
      if (field !== 'who_checks' || !seen || !wanted) return 'This page of the gallery only knows the two settings for proof.'
      // As the server does it: what somebody saw has to be what is there.
      if (JSON.stringify(lineNow(team.who_checks, wanted)) !== JSON.stringify(seen)) {
        return 'The team TST now has a different setting for who checks. Nothing was saved. Review the current value before deciding.'
      }
      setTeam((before) => ({ ...before, who_checks: withLine(before.who_checks, wanted, projectNames) }))
    }
    return undefined
  })
  // What somebody does in another window meanwhile.
  useAgent({
    'other-window': () => {
      setTeam((before) => ({ ...before, who_checks: withLine(before.who_checks, { project: 2, type: null, issues: 'nobody', pulls: null }, projectNames) }))
    },
    'project-in-trash': () => {
      setTeam((before) => ({ ...before, who_checks: before.who_checks.filter(({ project }) => project !== 2) }))
    },
  })
  if (isElsewhere) return elsewhere
  return (
    <div className="screen">
      <div className="screen-inside">
        <PageHead title="Reviews" />
        <Proof {...store} off={off} team={team} projects={projects} types={['research']} />
      </div>
    </div>
  )
}

function GitHubNow() {
  const [repos, setRepos] = useState<string[]>(asked.has('linked') ? ['somebody/app'] : [])
  const [isChoosing, setChoosing] = useState(asked.has('open'))
  const { off, isElsewhere } = useMade(() => undefined)
  const choices = [
    { name: 'somebody/app', pushed_at: now - 2 * HOUR, private: false },
    { name: 'somebody/docs', pushed_at: now - 3 * DAY, private: false },
    { name: 'somebody/site', pushed_at: now - 10 * DAY, private: true },
    { name: 'somebody/scripts', pushed_at: null, private: false },
  ]
  if (isElsewhere) return elsewhere
  return (
    <div className="screen">
      <div className="screen-inside">
        <PageHead title="Settings of Test" />
        <TeamGitHub
          team={{ ...proofTeam, repos }}
          now={{ gh: 'fine', repos: repos.map((name) => ({ name, looked_at: now - MIN, gone: false, trouble: null })) }}
          choices={isChoosing ? choices : undefined}
          isChoosing={isChoosing}
          onChoosing={setChoosing}
          onSignIn={() => { toast({ text: 'GitHub sign-in would open in Terminal.' }) }}
          onLookAgain={() => { toast({ text: 'Looked at GitHub again.' }) }}
          onRepos={setRepos}
          off={off}
        />
      </div>
    </div>
  )
}

function MergeWho() {
  const [rules, setRules] = useState<MergeRules>({ who: 'agent', how: 'merge', no_checks: false,
    on_pull: { draft: 'leave', open: 'review', merged: 'done' }, wait_hours: 24 })
  const { off, isElsewhere } = useMade(() => undefined)
  if (isElsewhere) return elsewhere
  return (
    <div className="screen">
      <div className="screen-inside">
        <PageHead title="Merging" />
        <div className="settings">
          <MergeChoices rules={rules} off={off} choose={(patch, then) => { setRules({ ...rules, ...patch }); then?.() }} />
        </div>
      </div>
    </div>
  )
}

export function WorktreesInSettings({ empty = false }: { empty?: boolean }) {
  return (
    <WorktreesPage check={() => { toast({ text: 'Checked worktrees.' }) }} answer={empty ? [] : worktreeSamples} />
  )
}

const beside: Record<string, () => ReactNode> = { TeamSwitch: () => <SwitchNow /> }
const known = { teams, projects, labels, crew }
export const screens: Record<string, () => ReactNode> = {
  WaitingAsk: () => <WaitingNow from={asks} checks={[check]} open={null} />,
  WaitingCheck: () => <WaitingNow from={asks} checks={[check]} open="check-TST-6" />,
  WaitingGone: () => <WaitingNow from={asks} checks={[lostFiles]} open="check-TST-6" />,
  WaitingLines: () => <WaitingNow from={asks} checks={[agentsLines]} open="check-TST-6" />,
  WaitingSaid: () => <WaitingNow from={asks} checks={[check]} open="ask-6" />,
  WaitingNotice: () => <WaitingNow from={[notice, ...asks]} checks={[check]} open="ask-40" />,
  WaitingFolder: () => <WaitingNow from={[aboutFolder(longPath), ...asks]} checks={[check]} open="ask-62" />,
  WaitingFolders: () => <WaitingNow from={[aboutFolder(longPath), aboutFolder(noGit), ...asks]} checks={[check]} open="ask-79" />,
  WaitingFolderYes: () => <WaitingNow from={[aboutFolder({ ...longPath, counts: true, answered_at: now - MIN }), ...asks]} checks={[check]} open="ask-62" />,
  WaitingFolderNo: () => <WaitingNow from={[aboutFolder({ ...noGit, counts: false, answered_at: now - MIN }), ...asks]} checks={[check]} open="ask-79" />,
  WaitingFolderOff: () => <WaitingNow from={[aboutFolder(noGit, { answer: 'This no longer applies.', answered_at: now - MIN }), ...asks]} checks={[check]} open="ask-79" />,
  WaitingFolderOdd: () => <WaitingNow from={misleading.map((one) => aboutFolder(one))} open={`ask-${asked.get('ask') ?? '61'}`} />,
  WaitingEmpty: () => <WaitingNow from={[]} open={null} />,
  CrewFolders: () => <FoldersAlone />,
  CrewFoldersNone: () => <FoldersAlone from={[]} />,
  CrewFoldersOff: () => <FoldersAlone asks={false} isClosed />,
  CrewFoldersClosed: () => <FoldersAlone isClosed />,
  CrewFoldersOdd: () => <FoldersAlone from={misleading} />,
  Inbox: () => <InboxNow from={asked.has('many') ? [...happened, ...many(Number(asked.get('many')))] : happened} />,
  InboxCircle: () => <InboxNow from={[...circles, ...happened]} />,
  InboxEmpty: () => <InboxNow from={[]} />,
  MyIssues: () => <MineNow />,
  BrainPage: () => <BrainNow />,
  TeamSwitch: () => <h1 className="one-screen-alone">The team is at the top left</h1>,
  TeamNew: () => <TeamNewNow />,
  ProjectNew: () => <NewNow />,
  ProjectSettings: () => <SettingsNow />,
  TeamProof: () => <ProofNow />,
  TeamGitHub: () => <GitHubNow />,
  Worktrees: () => <WorktreesInSettings />,
  MergeWho: () => <MergeWho />,
}

/** One of them alone, in a frame as large as the window's. Nothing if there is none. `show`: a
    screen of another list, in the same frame and with the same made-up store. */
export function OneScreen({ name, show = screens[name] }: { name: string; show?: (() => ReactNode) | undefined }) {
  useLook({
    theme: asked.get('theme') ?? usualLook.theme,
    mode: asked.get('mode') === 'dark' ? 'dark' : 'light',
    font: asked.get('font') ?? usualLook.font,
  })
  const [store] = useState(madeUp)
  const [isElsewhere, setElsewhere] = useState(false)
  const [off, setOff] = useState(awayAtFirst)
  return (
    <LinksProvider openLink={say} issue={() => undefined}>
      <div className="one-screen">
        <nav aria-label="Where the sidebar is">
          {beside[name]?.()}
          <TextLink href="/gallery.html">Back to the gallery</TextLink>
          <Button size="small" again onPress={() => { setElsewhere(!isElsewhere) }}>{isElsewhere ? 'Come back' : 'Look at something else'}</Button>
          <Said store={store} />
        </nav>
        <Made value={{ store, isElsewhere, off, lose: () => { setOff(AWAY) } }}>
          <main tabIndex={-1}>{show?.()}</main>
        </Made>
      </div>
      <Toasts />
    </LinksProvider>
  )
}
const say = (address: string) => {
  toast({ text: `This would open ${address}` })
}

/** What was sent, and what the window would say isn't saved. */
function Said({ store }: { store: MadeUp }) {
  const sent = store.useSent()
  const unsaved = store.useNotSaved()
  return (
    <div className="one-screen-said">
      <ol aria-label="What was sent">
        {/* They only ever get more, so each stays where it is. */}
        {sent.map((what, i) => <li key={i}>{what}</li>)}
      </ol>
      <ul aria-label="What isn’t saved">
        {unsaved.filter(({ state }) => state !== 'saving').map(({ key, says, again }) => (
          <li key={key}>
            {says} <Button size="small" onPress={again}>Try again</Button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** `gallery.html?only=waiting`: the list of them alone. */
export function WaitingList() {
  useLook(askedLook())
  return <NamesPage names={Object.keys(screens).map((name) => ({ name, href: `/gallery.html?only=${name}` }))} />
}

/** The list of them in the gallery. */
export function WaitingScreens() {
  return (
    <Part name="Screens: what needs you">
      <Row name="Each one alone">
        {Object.keys(screens).map((name) => (
          <TextLink key={name} href={`/gallery.html?only=${name}`}>{name}</TextLink>
        ))}
      </Row>
    </Part>
  )
}
