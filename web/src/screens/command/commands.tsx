import { destinations } from '../../parts/actions/actions.tsx'
import type { FavoriteAction } from '../shell/around.ts'
import type { OpenTabs } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import type { ReactElement } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { PriorityMark, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { capsFor, type Does } from '../../keys.ts'
import { hasWords, plain } from '../../parts/plain.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { issueCopies } from '../copying.ts'
import { few } from '../issues/claim-question.tsx'
import { toFlagged } from '../issues/edits.ts'
import type { Changing } from '../issues/rows.ts'
import { issues as counted, listed, whoName } from '../issues/words.tsx'

/** One thing to do. */
export interface Command {
  /** Keep long lists of destinations out of the way until a search begins. */
  onlyTyped?: true
  /** One of its own in the whole menu. It says all that the line means: whose claim ends, and
      which way a flag goes. So a line that means something else now is another line. */
  id: string
  words: string
  icon: IconName | ReactElement
  /** Its shortcut, from `keys.ts`. */
  caps?: readonly string[]
  /** Why it can't be done now. */
  off?: string | undefined
  /** Smaller, below the words. */
  note?: string | undefined
  /** An issue in the ranked results keeps its flag and who has it. */
  row?: IssueRow | undefined
  /** Quiet note at the right of the line, such as a guide summary. */
  right?: string | undefined
  /** It changes something at once, with no choice and no question after it. Typing never
      marks such a line, and Enter does it only after an arrow or the pointer went to it. */
  changes?: true
  /** Another command ID that this line already covers while nothing is typed (such as an entry
      in "Go to" for the same address as a "Lately" line). */
  replaces?: string | undefined
  onDo: () => void
}

export interface CommandGroup {
  title: string
  /** Before the title: the mark of the issue that the lines are about. */
  icon?: ReactElement
  /** Shown only while nothing is typed (such as "Lately"). */
  onlyEmpty?: true
  commands: readonly Command[]
}

/** What somebody chose to do with one issue. It says whose claim it was and which way the flag
    goes, as the line said it. If that isn't so any more, do nothing. */
export type OnIssue = { issue: string } & (
  | { what: 'status' | 'priority' | 'label' | 'starts_on' | 'due_on' | 'estimate' | 'project' | 'owner' | 'look' | 'history' | 'move' | 'copy' | 'branch' | 'trash' }
  | { what: 'end-claim'; whose: string }
  | { what: 'flag'; on: boolean }
)

/** What can be done with an issue, on its page or in a list. Whatever the menu on its page has is
    here too, in the same words: a test holds the two together. `canLook` is for a line of a list
    that has looks. `off` is for what changes it.
    Ending a claim, the flag and the trash change it at once, so they are `changes`. Whoever
    wires this up may still ask first, as the page of an issue does before a claim ends. */
export function onIssue(
  issue: IssueRow,
  crew: readonly CrewView[],
  act: (does: OnIssue) => void,
  off?: string,
  { hasHistory = true, canMove = true, canLook = false, hasEstimate = false, tabs, pin, href, inList = false }: { inList?: boolean; tabs?: OpenTabs | undefined; pin?: FavoriteAction | undefined; href?: string | undefined; hasHistory?: boolean; canMove?: boolean; canLook?: boolean; hasEstimate?: boolean } = {},
): CommandGroup {
  const { id, title, claim, status_kind, priority, flags } = issue
  const one = (does: OnIssue, key: string, words: string, icon: Command['icon'], more: Partial<Command> = {}): Command => ({
    id: `${key} of ${id}`, words, icon, off, ...more,
    onDo: () => {
      act(does)
    },
  })
  const opens = (what: 'status' | 'priority' | 'label' | 'owner', words: string, icon: Command['icon']) =>
    one({ what, issue: id }, what, words, icon, { caps: capsFor(what) })
  const who = claim && crew.find(({ name }) => name === claim.crew)
  const isFlagged = flags.includes('flagged')
  const links = destinations(href ?? addressOf('/issue/:issue', { issue: id }), tabs, pin)
  return {
    title: `${id}, ${title}`,
    icon: <StatusMark kind={status_kind} size={15} silent />,
    commands: [
      ...(inList ? links : []),
      opens('status', 'Change status', <StatusMark kind={status_kind} size={17} silent />),
      opens('priority', 'Change priority', <PriorityMark level={priority} silent />),
      opens('label', 'Add a label', 'tag'),
      one({ what: 'project', issue: id }, 'project', 'Change project', <ProjectMark color={null} />),
      opens('owner', 'Change owner', 'person'),
      one({ what: 'starts_on', issue: id }, 'starts_on', 'Set start date…', 'calendar'),
      one({ what: 'due_on', issue: id }, 'due_on', 'Set due date…', 'calendar'),
      ...(hasEstimate ? [one({ what: 'estimate', issue: id }, 'estimate', 'Estimate…', 'number', { caps: capsFor('estimate') })] : []),
      ...(claim
        ? [
            one(
              { what: 'end-claim', issue: id, whose: claim.crew },
              `end-claim by ${claim.crew}`,
              `End ${claim.crew}’s claim`,
              <Portrait name={claim.crew} face={who?.portrait} size={18} silent />,
              { changes: true },
            ),
          ]
        : []),
      one({ what: 'flag', issue: id, on: !isFlagged }, isFlagged ? 'flag off' : 'flag on', isFlagged ? 'Remove flag' : 'Flag issue', 'flag', { changes: true }),
      ...(canLook ? [one({ what: 'look', issue: id }, 'look', 'Preview issue', 'text', { off: undefined, caps: capsFor('look') })] : []),
      ...(hasHistory ? [one({ what: 'history', issue: id }, 'history', 'Show history', 'away', { off: undefined })] : []),
      ...(canMove ? [one({ what: 'move', issue: id }, 'move', 'Move to another team…', 'folder')] : []),
      ...(!inList ? links : []),
      ...issueCopies([id]).slice(1),
      one({ what: 'copy', issue: id }, 'copy', 'Copy as Markdown', 'docs', { off: undefined }),
      one({ what: 'branch', issue: id }, 'branch', 'Copy branch name', 'pr', { off: undefined }),
      one({ what: 'trash', issue: id }, 'trash', claim ? 'Move to Trash…' : 'Move to Trash', 'trash', { changes: true }),
    ],
  }
}

/** What somebody chose to do with several issues. A `Changing` opens the menu of the bar for
    several, `trash` its question, and `flag-on` / `flag-off` go through its `ClaimQuestion`. */
export type OnSeveral = Changing | 'trash' | 'move' | 'flag-on' | 'flag-off' | 'copy' | 'none'

const changings: { what: Changing; words: string; icon: IconName | ReactElement; key?: Extract<Does, 'status' | 'priority' | 'label' | 'owner'> }[] = [
  { what: 'status', words: 'Change status', icon: <StatusMark kind="progress" size={17} silent />, key: 'status' },
  { what: 'priority', words: 'Change priority', icon: <PriorityMark level={2} silent />, key: 'priority' },
  { what: 'labels', words: 'Add a label', icon: 'tag', key: 'label' },
  { what: 'project', words: 'Change project', icon: <ProjectMark color={null} /> },
  { what: 'owners', words: 'Change owner', icon: 'person', key: 'owner' },
  { what: 'milestone', words: 'Set milestone…', icon: 'goal' },
  { what: 'starts_on', words: 'Set start date…', icon: 'calendar' },
  { what: 'due_on', words: 'Set due date…', icon: 'calendar' },
]

/** Who has some of them, as the bar for several says it. */
function claimsSaid(rows: readonly IssueRow[]): string | undefined {
  const by = new Map<string, string[]>()
  for (const { id, claim } of rows) if (claim) by.set(claim.crew, [...(by.get(claim.crew) ?? []), id])
  const claims = [...by].map(([crew, ids]) => ({ crew, ids }))
  if (claims.length === 0) return undefined
  const has = claims.length > 3
    ? `${String(claims.length)} agents have ${counted(claims.flatMap(({ ids }) => ids).length)} of these`
    : listed(claims.map(({ crew, ids }) => `${whoName(crew)} has ${ids.length > 3 ? counted(ids.length) : listed(ids)}`))
  const isOne = claims.length === 1 && claims[0]?.ids.length === 1
  return `${has}. You’re asked before ${isOne ? 'its' : 'a'} claim ends.`
}

/** What can be done with the issues that are selected: the same as their bar offers, with
    its words. Only the flag changes them at once. The others open a choice, or the bar's
    question about the trash. Which issues they are is part of each line, so the lines go
    when the selection changes while the menu is open. */
export function onSeveral(rows: readonly IssueRow[], act: (what: OnSeveral, ids: string[]) => void, off?: string, { canMove = true }: { canMove?: boolean } = {}): CommandGroup {
  const ids = rows.map(({ id }) => id)
  const claims = claimsSaid(rows)
  const putsFlagOn = toFlagged(rows, true).length > 0
  const one = (what: OnSeveral, words: string, icon: Command['icon'], more: Partial<Command> = {}): Command => ({
    id: `${what} of ${ids.join(' ')}`, words, icon, off, ...more,
    onDo: () => {
      act(what, ids)
    },
  })
  return {
    title: `${counted(ids.length)} selected: ${few(ids)}`,
    commands: [
      ...changings.map(({ what, words, icon, key }) => one(what, words, icon, { note: what === 'status' ? claims : undefined, ...(key && { caps: capsFor(key) }) })),
      one('trash', 'Move to Trash…', 'trash', { note: claims ?? 'You’re asked first.' }),
      ...(canMove ? [one('move', 'Move to another team…', 'folder')] : []),
      one(putsFlagOn ? 'flag-on' : 'flag-off', putsFlagOn ? ids.length === 1 ? 'Flag issue' : 'Flag selected issues' : 'Remove flag', 'flag', { changes: true }),
      one('copy', 'Copy as Markdown', 'docs', { off: undefined }),
      one('none', 'Deselect all', 'close', { off: undefined, caps: capsFor('back') }),
    ],
  }
}

export type OnAnywhere =
  | { what: Extract<Does, 'new' | 'search' | 'guide' | 'waiting' | 'inbox' | 'mine' | 'all' | 'crew'> | 'trash' }
  /** Opens "Pause new work", `PauseNew` in `screens/crew/pause.tsx`: it asks what, and for how long. */
  | { what: 'pause' }
  /** Undo this one, and no newer one that came since. */
  | { what: 'undo'; event: number }
  /** To a screen of the window. */
  | { what: 'go'; address: string }

/** A screen that the window can go to now. */
export interface Reached extends Pick<Command, 'icon' | 'note' | 'onlyTyped'> {
  name: string
  address: string
  /** The key that leads there. */
  key?: Does | undefined
}

/** The change that "Undo the last change" takes back. */
export interface LastChange {
  /** Its number in the history, `event` of a `HistoryLine`. */
  event: number
  /** Which one it was, such as "TST-14, status". */
  words: string
  /** What stood there before and what stands there now, if it changed a value. */
  values?: readonly [before: string, now: string]
}

/** So many letters of each value stand in the line, so that the two lines that it may take have
    room for both. */
const MOST = 60
const short = (text: string) => {
  const letters = Array.from(text)
  return letters.length > MOST ? `${letters.slice(0, MOST - 1).join('').trimEnd()}…` : text
}
/** "TST-14, status: To do → In progress" */
const changeInWords = ({ words, values }: LastChange) => (values ? `${words}: ${values.map(short).join(' → ')}` : words)

/** The same, where only some screens are there: `anywhere` with those that the window can go to,
    in the order in which it lists them. What makes something new stands with "New issue". */
export function anywhereAmong({ makes, search, places, sidebar, teams = [] }: { makes: readonly Reached[]; search?: Reached | undefined; places: readonly Reached[]; sidebar?: Command | undefined; teams?: readonly Command[] }, act: (does: OnAnywhere) => void, last: LastChange | null, off?: string, none?: string): CommandGroup[] {
  const to = ({ name, address, icon, key, note, onlyTyped }: Reached, words = name): Command => ({
    id: `go to ${address}`, words, icon, note, ...(onlyTyped && { onlyTyped }), ...(key && { caps: capsFor(key) }),
    onDo: () => {
      act({ what: 'go', address })
    },
  })
  const [first] = anywhere(act, last, off, none)
  const always = first?.commands.filter(({ id, words }) => id === 'guide' || id === 'pause' || id === 'stop-all' || words === UNDO) ?? []
  return [
    { title: 'Anywhere', commands: [...makes.map((one) => to(one)), ...(search ? [to(search, 'Search everything')] : []), ...always, ...(sidebar ? [sidebar] : [])] },
    { title: 'Go to', commands: [...places.map((one) => to(one)), ...teams] },
  ].filter(({ commands }) => commands.length > 0)
}

const previousNames = new Map([
  ['Change status', 'Change the status'],
  ['Change owner', 'Change the owner'],
  ['Change priority', 'Change the priority'],
  ['Change project', 'Change the project'],
  ['Show history', 'Show the history'],
  ['Preview issue', 'Look at it, without opening it'],
  ['Flag issue', 'Flag it Put your flag on it'],
  ['Remove flag', 'Take your flag off'],
  ['Move to another team…', 'Move it to another team… Move them to another team…'],
  ['Copy branch name', 'Copy a name for its branch'],
  ['Move to Trash…', 'Put it in the trash… Put them in the trash Move it to Trash… Move them to Trash…'],
  ['Move to Trash', 'Put it in the trash'],
  ['Deselect all', 'Select none'],
  ['Undo last change', 'Undo the last change'],
  ['Open guide for this screen', 'Open the guide for this screen'],
  ['Flag selected issues', 'Flag them Put your flag on them'],
])

const UNDO = 'Undo last change'
const undoOf = (event?: number) => `undo of ${String(event)}`

/** What can be done on every screen. `last`: `null` if there is nothing to undo, and `none` says why. Another change
    is another line, so the line goes when a newer one comes while the menu is open. */
export function anywhere(act: (does: OnAnywhere) => void, last: LastChange | null, off?: string, none = 'Nothing to undo'): CommandGroup[] {
  const one = (what: Exclude<OnAnywhere, { what: 'undo' | 'go' }>['what'], words: string, icon: IconName): Command => ({
    id: what, words, icon, ...(what !== 'trash' && what !== 'pause' && { caps: capsFor(what) }),
    onDo: () => {
      act({ what })
    },
  })
  const undo: Command = {
    id: undoOf(last?.event), words: UNDO, icon: 'undo', caps: capsFor('undo'), changes: true,
    note: last ? changeInWords(last) : undefined,
    off: off ?? (last ? undefined : none),
    onDo: () => {
      if (last) act({ what: 'undo', event: last.event })
    },
  }
  return [
    {
      title: 'Anywhere',
      commands: [
        one('new', 'New issue', 'write'),
        one('search', 'Search everything', 'search'),
        { ...one('pause', 'Pause new work…', 'pause'), off },
        { id: 'stop-all', words: 'Stop everything…', icon: 'blocked', off, onDo: () => { act({ what: 'go', address: '/crew?stop=ask' }) } },
        undo,
        one('guide', 'Open guide for this screen', 'help'),
      ],
    },
    {
      title: 'Go to',
      commands: [
        one('waiting', 'Waiting on you', 'waiting'),
        one('inbox', 'Inbox', 'inbox'),
        one('mine', 'My issues', 'person'),
        one('all', 'All issues', 'list'),
        one('crew', 'Crew and accounts', 'crew'),
        one('trash', 'Trash', 'trash'),
      ],
    },
  ]
}

/** A line of the menu: something to do, or an issue to open. */
export type Line = { id: string; command: Command; issue?: undefined } | { id: string; issue: IssueRow; command?: undefined }

export interface Section {
  title: string
  icon?: ReactElement | undefined
  /** The title is only for VoiceOver. */
  isQuiet?: true
  isGuide?: true
  lines: Line[]
}

const ISSUE = 'issue '
/** The `id` of the line that opens an issue. */
export const lineOfIssue = (id: string) => ISSUE + id

/** The groups as they were when the menu opened, with what is so now. A line that isn't
    there any more is gone: it would mean something else, or nothing. A new one doesn't come
    in under somebody's hands. Only "Undo" that nobody could press yet, because the last change
    wasn't known right after the start, says which one it is once that is known. */
export function stillTrue(opened: readonly CommandGroup[], now: readonly CommandGroup[]): CommandGroup[] {
  const all = new Map<string, Command>()
  for (const one of now.flatMap(({ commands }) => commands)) {
    all.set(one.id, one)
    if (one.words === UNDO) all.set(undoOf(), one)
  }
  return opened.map((group) => ({ ...group, commands: group.commands.flatMap(({ id }) => all.get(id) ?? []) }))
}

/** One hit from `findArticles`, with the plain words of its first paragraph if available. */
export interface GuideHit {
  article: { id: string; title: string }
  why: string
  otherName?: true
  summary?: string | undefined
}

/** Articles from the guide, as lines for the last group of the command menu. */
export function fromTheGuide(hits: readonly GuideHit[], open: (id: string) => void): Command[] {
  return hits.map(({ article, why, otherName, summary }) => ({
    id: `guide ${article.id}`,
    words: article.title,
    icon: <Icon name="help" size={17} color="acc" />,
    // Without a summary, or with an empty one, the line says why it is here.
    right: summary && !otherName ? summary : why,
    onDo: () => {
      open(article.id)
    },
  }))
}

/** The lines of the menu for what is typed, in the order in which they stand.

    What begins with the typed words stands first, whatever it is: "trash" is the place Trash,
    and not "Put it in the trash". Then the things to do, because they are there at once, and
    the issues only after a moment: nothing above them moves when they come. `more` is what
    to do if it isn't there, and `guide` is the last group, from the built-in guide. */
export function arrange(
  groups: readonly CommandGroup[],
  issues: readonly IssueRow[],
  typed: string,
  more: readonly Command[] = [],
  guide: readonly Command[] = [],
  matches: readonly Command[] = [],
  settings: readonly Command[] = [],
): Section[] {
  const words = plain(typed.trim())
  const shown = words === '' ? groups : groups.filter(({ onlyEmpty }) => !onlyEmpty)
  const replaced =
    words === ''
      ? new Set(shown.flatMap(({ commands }) => commands.flatMap(({ replaces }) => (replaces === undefined ? [] : [replaces]))))
      : undefined
  const fit = shown.map(({ title, icon, commands }) => ({
    title,
    icon,
    lines: commands
      .filter((one) => words !== '' || !one.onlyTyped)
      .filter((one) => (replaced === undefined || title !== 'Go to' || !replaced.has(one.id)) && hasWords(`${one.words} ${previousNames.get(one.words) ?? ''}`, words))
      .map((command): Line => ({ id: command.id, command })),
  }))
  const found: Line[] = words === '' ? [] : issues.map((issue) => ({ id: lineOfIssue(issue.id), issue }))
  const begins = ({ command, issue }: Line) =>
    command ? plain(command.words).startsWith(words) : plain(issue.id).startsWith(words) || plain(issue.title).startsWith(words)
  const first = words === '' ? [] : [...fit.flatMap(({ lines }) => lines), ...found].filter(begins)
  const rest = (lines: Line[]) => lines.filter((line) => !first.includes(line))
  return [
    { title: 'Begins with what you typed', isQuiet: true as const, lines: first },
    ...fit.map((group) => ({ ...group, lines: rest(group.lines) })),
    // Settings already matched, sometimes by words that aren't in the label.
    { title: 'Settings', lines: settings.map((command): Line => ({ id: command.id, command })) },
    { title: 'Issues', lines: rest(found) },
    // Already matched and ordered by the server, including words outside the title.
    { title: 'Search results', lines: matches.map((command): Line => ({ id: command.id, command })) },
    { title: 'Not there?', lines: more.map((command): Line => ({ id: command.id, command })) },
    { title: 'From the guide', isGuide: true as const, lines: guide.map((command): Line => ({ id: command.id, command })) },
  ].filter(({ lines }) => lines.length > 0)
}

/** Whether the first line is marked when the lines are new: by opening, or by typing. Not if
    it changes something at once. Then none is marked, and Enter alone does nothing. */
export function marksFirst(sections: readonly Section[]): boolean {
  const first = sections[0]?.lines[0]
  return first !== undefined && first.command?.changes !== true
}

/** Whether a line does anything now. One that is off doesn't, however it is chosen. */
export function canDo(line: Line | undefined): line is Line {
  return line !== undefined && (line.issue !== undefined || line.command.off === undefined)
}

/** How somebody got to a line. `byPointer`: a press on it, or VoiceOver's. `isMarked`: Enter,
    and it is the line that is marked. `wentTo`: the `id` of the line to which an arrow or the
    pointer went since the last letter was typed. That isn't one that only came to lie under a
    pointer that rests. */
export interface Chosen {
  byPointer: boolean
  isMarked: boolean
  wentTo: string | undefined
}

/** Whether a line may be done, chosen like that. A press of the pointer always counts: it
    was aimed. Enter counts for the marked line only. And if that changes something at once,
    only after somebody went to that very line: it must never be what typing alone has led to,
    or what moved. */
export function mayChoose(line: Line, { byPointer, isMarked, wentTo }: Chosen): boolean {
  if (byPointer) return true
  return isMarked && (line.command?.changes !== true || wentTo === line.id)
}
