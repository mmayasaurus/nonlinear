import { useEffect, useState, useSyncExternalStore, type ReactElement, type ReactNode } from 'react'
import { Button } from '../parts/button.tsx'
import { LinksProvider } from '../parts/link.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { Backups, type BackupsProps } from '../screens/backups/backups.tsx'
import { CopyBar } from '../screens/backups/copy-bar.tsx'
import { GoBack, type GoBackProps } from '../screens/backups/go-back.tsx'
import { KeptCopies } from '../screens/backups/kept-copies.tsx'
import { AccountAdd, isWritingAnAccount } from '../screens/crew/account-add.tsx'
import { History } from '../screens/history/history.tsx'
import type { PastLine } from '../screens/history/past.ts'
import { UndoChanged } from '../screens/history/undo-changed.tsx'
import { Preferences } from '../screens/preferences/general.tsx'
import { Notifications } from '../screens/preferences/notifications.tsx'
import type { MacShows } from '../wire/MacShows.ts'
import { PreferencesLook } from '../screens/preferences/look.tsx'
import { TellMe, TellMeOff } from '../screens/preferences/tell-me.tsx'
import { tellings, type Telling } from '../screens/preferences/telling.ts'
import type { AccountView } from '../wire/AccountView.ts'
import type { ChangedSince } from '../wire/ChangedSince.ts'
import type { Holds } from '../wire/Holds.ts'
import type { Trash as InTrash } from '../wire/Trash.ts'
import type { TrashItem } from '../wire/TrashItem.ts'
import { Trash, TrashEmpty } from '../screens/trash/trash.tsx'
import type { DraftQuestion } from '../screens/trash/thrown.ts'
import {
  StartAccounts,
  StartAgent,
  StartBackup,
  StartTeam,
  StartYou,
  type ChosenFolder,
  type StartAgentProps,
  type StartTeamProps,
  type StartYouProps,
} from '../screens/welcome/welcome.tsx'
import { usualLook, useLook, type Look, type RowHeight } from '../theme/look.ts'
import type { CopyKind } from '../wire/CopyKind.ts'
import type { Snapshot } from '../wire/Snapshot.ts'
import { accounts as samples } from './crew-samples.ts'
import { useMadeUpDrafts } from './lead-server.ts'
import { NamesPage } from './part.tsx'
import { PracticeExample, practicePages } from './practice.tsx'
import './prefs.css'

// Preferences, backups, history, trash and the first start, with made-up things in them.
// `gallery.html?only=prefs` lists them, and `&show=Backups` shows one, as large as the window.

const asked = new URLSearchParams(window.location.search)
/** Whether Nonlinear answers. With `&off` it doesn't from the start, and a test can make it go
    away while a screen is open: `window.dispatchEvent(new Event('goes-away'))`. */
let isAway = asked.has('off')
const watching = new Set<() => void>()
window.addEventListener('goes-away', () => {
  isAway = true
  for (const tell of watching) tell()
})
function useAway(): string | undefined {
  const away = useSyncExternalStore(
    (tell) => {
      watching.add(tell)
      return () => watching.delete(tell)
    },
    () => isAway,
  )
  return away ? 'Unavailable while Nonlinear isn’t responding' : undefined
}
const say = (text: string) => () => {
  toast({ text })
}

/** What the screens asked for, in order. The tests read it as `window.asked`. */
const calls: string[] = []
;(window as unknown as { asked: string[] }).asked = calls
const note = (what: string, more?: unknown) => {
  calls.push(more === undefined ? what : `${what} ${JSON.stringify(more)}`)
}
/** So long the made-up server takes, in milliseconds: `&wait=100`. */
const wait = Number(asked.get('wait') ?? '0')
const server = (then: () => void) => {
  if (wait > 0) window.setTimeout(then, wait)
  else then()
}

const MINUTE = 60_000

/** Half past two in the afternoon of today, so that nothing here changes with the hour. */
const now = new Date().setHours(14, 30, 0, 0)

const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const minusMinutes = (minutes: number) => now - minutes * MINUTE

const snapshot = (at: number): Snapshot => ({ at, dir: `backups/${String(at)}`, bytes: 24_000_000 })
/** As the core keeps them on a Mac that is always on: one for each of the last 24 hours, of
    30 days before that, and of two months. The days begin three days ago, so that none of them
    is younger than two days at any hour at which somebody looks at this. */
const snapshots: Snapshot[] = [
  ...Array.from({ length: 24 }, (_, i) => now - 20 * MINUTE - i * HOUR),
  ...Array.from({ length: 30 }, (_, i) => now - (i + 3) * DAY),
  now - 62 * DAY,
  now - 93 * DAY,
].map(snapshot)
/** The same on a Mac that is on from nine to twelve: its 24 hours are eight days, so what is
    older than a week is still kept by the hour. And a day that has two, as after a copy by hand. */
const morning = now - 4 * HOUR
const fewHours: Snapshot[] = [
  ...Array.from({ length: 8 }, (_, day) => [0, 1, 2].map((hour) => morning - day * DAY - hour * HOUR)).flat(),
  ...Array.from({ length: 30 }, (_, i) => morning - (i + 8) * DAY),
  morning - 20 * DAY - 3 * HOUR,
  morning - 70 * DAY,
  morning - 70 * DAY - 2 * HOUR,
  morning - 100 * DAY,
].map(snapshot)
/** The one that is looked into. */
const looked = now - 80 * MINUTE

const past = (
  minutesAgo: number, by: string, what: string, before: string | null, after: string | null, can_undo: boolean,
  more: Partial<PastLine> = {},
): PastLine => ({
  event: 100_000 - minutesAgo, at: minusMinutes(minutesAgo), by, issue: 'TST-14', what, before, after, can_undo,
  by_person: false, imported: false, step: null, together: 0, undone: false, undone_by: null, why_not: null, outside: false, ...more,
})
const wrote = 'Two agents can take the same issue at the same moment. Make it one step: the first agent gets the issue and the second is told who has it.'
const history: PastLine[] = [
  past(5, 'owner', 'issue.priority', 'High', 'Medium', true),
  past(9, 'agent-a', 'issue.priority', 'Urgent', 'High', true),
  past(14, 'agent-a', 'issue.description', wrote, `${wrote} The database decides who was first, so it also holds when the app closes halfway.`, true),
  past(17, 'agent-a', 'proof.add', null, 'A claim is saved even if the app closes mid-way', false),
  past(19, 'agent-a', 'issue.label', null, 'Database', false, { undone: true }),
  past(20, 'agent-a', 'claim.start', null, null, false),
  past(24, 'system', 'issue.status', 'In progress', 'To do', false),
  // One call set the priority of twenty issues. The other nineteen aren't on this page.
  past(68, 'owner', 'issue.priority', 'High', 'Urgent', true, { step: 99_920, together: 19 }),
  past(110, 'agent-b', 'claim.end', null, 'It needs somebody who knows the database', false),
  past(127, 'agent-b', 'claim.start', null, null, false),
  past(24 * 60 + 5, 'agent-b', 'comment.add', null, 'The same as in the old tracker, see there.', false, { outside: true }),
  past(24 * 60 + 20, 'owner', 'issue.create', null, null, false),
]
/** With `&many`, more than fits into a window. */
const long = Array.from({ length: 40 }, (_, i) => past(i + 1, 'agent-a', 'issue.priority', 'High', 'Medium', true))
/** With `&jump`, the clock of the Mac went back over midnight and on again: today comes twice,
    and so does yesterday. */
const jumped = [
  past(5, 'agent-a', 'issue.priority', 'High', 'Medium', true),
  past(24 * 60 + 5, 'owner', 'issue.priority', 'Low', 'High', true),
  past(9, 'agent-a', 'issue.estimate', null, '3', true),
  past(24 * 60 + 9, 'owner', 'issue.estimate', '3', '2', true),
  past(3 * 24 * 60, 'agent-b', 'issue.title', 'Claims', 'Two agents can’t claim the same issue', true),
]
/** Calls that made several changes at once, as the server gives them: the page has to find out by
    itself what goes together, and who took something back isn't always known. */
const oneCall = (minutesAgo: number, by: string, first: number, issue: string, changes: [what: string, before: string | null, after: string | null, can_undo?: boolean][], more: Partial<PastLine> = {}) =>
  changes.map(([what, before, after, can_undo = true], i) =>
    past(minutesAgo, by, what, before, after, can_undo, { event: first + changes.length - 1 - i, step: first, issue, ...more }),
  )
const steps: PastLine[] = [
  // Only the first change shows in the history of TST-14. The other one is about no issue, so
  // the server doesn't count it there.
  past(2, 'owner', 'project.color', 'blue', 'green', true, { event: 921, step: 920, issue: null, together: 1 }),
  past(2, 'owner', 'issue.priority', 'Medium', 'Low', true, { event: 920, step: 920 }),
  ...oneCall(4, 'agent-a', 900, 'TST-14', [['issue.priority', 'High', 'Medium'], ['issue.estimate', '3', '5'], ['issue.label', null, 'Database']], { together: 1 }),
  // A card that was dragged away from an agent: its claim ended with that, and nothing brings it back.
  ...oneCall(12, 'owner', 890, 'TST-21', [['issue.status', 'In progress', 'To do'], ['claim.end', 'agent-b', 'The issue went to another status', false]]),
  ...oneCall(31, 'agent-b', 880, 'TST-21', [['issue.priority', 'Low', 'Medium'], ['issue.due_on', null, 'January 4']], { can_undo: false, undone: true, undone_by: 'agent-a' }),
  past(44, 'agent-a', 'issue.label', null, 'Database', false, { event: 870, step: 870, undone: true }),
  past(50, 'owner', 'hooks.add', null, 'Claude', false, { event: 860, step: 860, issue: null }),
  // The first of these is further back than the page goes.
  ...oneCall(70, 'owner', 850, 'TST-14', [['issue.project', 'Look and feel', 'Browser version'], ['issue.priority', 'High', 'Urgent']], { step: 830 }),
]
const everything = history.map((line, i) => (i % 3 === 1 ? { ...line, issue: 'TST-21' } : line))
/** With `&long`, names and titles are as long as somebody can make them. */
const isLong = asked.has('long')
const longName = 'Everything that has to do with how the whole window looks and feels in every theme, on every Mac'
const longTitle = 'A title that goes on and on, because whoever wrote it wanted to say all of it in one line. '.repeat(6).trim()
const issues: Record<string, { title: string; href: string }> = {
  'TST-14': { title: isLong ? longTitle : 'Two agents can’t claim the same issue', href: '#TST-14' },
  'TST-21': { title: 'Bring issues over from another tracker, with their comments and their files', href: '#TST-21' },
}

const holds: Holds = {
  open_issues: 0, finished_issues: 0, projects: 0, pages: 0, milestones: 0, updates: 0, project_leads: [], labels: 0, files: 0, versions: 0, comments: 0, canvases: 0, notes: 0, facts: 0, messages: 0,
}
/** The line of the made-up history that put it there: 903 for number 3. */
const lineOf = (id: string) => 900 + Number(id.replace('TST-', ''))
const thrown = (kind: TrashItem['kind'], id: string, title: string, at: number, more: Partial<TrashItem>): TrashItem => ({
  kind, id, title, by: 'owner', at, event: lineOf(id), holds, on: null, author: null, fact: null, project: null, outside: false, copy_with: [], shared_projects: [], ...more,
})
const inTrash: InTrash = {
  items: [
    thrown('issue', 'TST-16', isLong ? longTitle : 'Try a second layout for the board', minusMinutes(78), {
      holds: { ...holds, files: 2, comments: 14 },
      // Somebody whose name is as long as a name can be.
      ...(isLong && { by: 'agent-with-a-name-that-is-as-long-as-anybody-could-ever-make-the-name-of-an-agent-be' }),
    }),
    thrown('file', '3', 'old-claim-test.csv', minusMinutes(208), { on: 'TST-14', holds: { ...holds, versions: 3 } }),
    thrown('comment', '9', 'Never mind, I found it.', now - DAY, { on: 'TST-21', author: 'agent-a', outside: true }),
    thrown('label', '4', 'Maybe later', now - 4 * DAY, { holds: { ...holds, open_issues: 6 } }),
    thrown('project', '2', 'Browser version', now - 7 * DAY, { holds: { ...holds, open_issues: 4 } }),
    thrown('fact', '8', 'The build needs last year’s tools', now - 9 * DAY, { fact: 'learned', author: 'agent-b' }),
  ],
  in_backups_until: now + 365 * DAY,
  backup_folder_unreadable: false,
  other_copies: Number(asked.get('copies') ?? '0'),
  unfinished: false,
  files_that_stay: { sent_again: 0, maybe_of_a_newer_copy: 0 },
  files_may_stay_longer: [],
}
/** What the made-up server says with `&refuses`. */
const noRoom = 'There is no room on the disk to do this safely. Free up some space, then try again.'

const accounts = samples.slice(0, 3).map((one): AccountView => one.program === 'codex' ? { ...one, signed_in: 'no' } : one)
const missing = accounts.map((one) => ({ ...one, installed: false }))
const quiet = { isGoing: false, error: null }
const goesOn = (what: unknown) => {
  note('go', what)
  say(`It would go on with ${JSON.stringify(what)}`)()
}
const leaves = say('It would go on without this.')

const screens: Record<string, () => ReactElement> = {
  PracticeFind: () => <General practice />,
  ...Object.fromEntries(practicePages.map((name) => ['Practice' + name, function Example() {
    return <Around><PracticeExample page={name.replace(/Small$|Dark$/, '')} off={useAway()} /></Around>
  }])),
  Preferences: () => <General />,
  PreferencesNotices: () => <Notices mac="allowed" />,
  PreferencesOff: () => <Notices mac="off" />,
  PreferencesUnasked: () => <Notices mac="unasked" />,
  PreferencesLook: () => <Looks />,
  TellMe: () => (
    <Over>
      {(isOpen, close) => (
        <TellMe
          isOpen={isOpen}
          happened={{ what: 'stuck', by: 'agent-b', at: minusMinutes(8) }}
          onClose={() => {
            note('not now')
            close()
          }}
          onAsk={() => {
            note('ask')
            say('The Mac would ask now.')()
          }}
        />
      )}
    </Over>
  ),
  TellMeOff: () => (
    <Over>
      {(isOpen, close) => (
        <TellMeOff
          isOpen={isOpen}
          onClose={() => {
            note('leave it off')
            close()
          }}
          onOpenSettings={() => {
            note('open settings')
            say('The Mac’s settings would open.')()
          }}
        />
      )}
    </Over>
  ),
  Backups: () => <Kept />,
  BackupsTrouble: () => (
    <Kept
      snapshots={snapshots.slice(1)}
      failed={'Free up disk space. Check that you can write to the "backups" folder in Nonlinear\'s data folder and change its contents.'}
      second={{ kind: 'disk', name: 'Old photos', lastCopy: now - 2 * DAY, state: 'away' }}
    />
  ),
  BackupsSame: () => (
    <Kept
      second={{ kind: 'folder', name: 'Copies', lastCopy: minusMinutes(20), state: 'same_disk' }}
      leftover={{ bytes: 1_900_000_000, at: now - 6 * DAY }}
    />
  ),
  BackupsNone: () => <Kept snapshots={[]} bytes={0} second={null} />,
  BackupsCopyFailed: () => (
    <Kept
      found={[
        { id: 7, what: 'Some attached files couldn\'t be copied into the last backup.', at: minusMinutes(20), isRight: false },
        { id: 6, what: 'Nonlinear put back these files from a backup.', at: now - DAY, isRight: true },
      ]}
      foundHref={(id) => `#ask-${String(id)}`}
      second={{
        kind: 'disk', name: 'Old photos', lastCopy: now - 2 * DAY, state: 'failed',
        why: 'The disk “Old photos” is full. Free up some space on it, or choose another folder.',
      }}
    />
  ),
  // A disk that is unplugged every evening: its newest copy is under a day old. The page goes by
  // the real clock there, so this does too: `now` is 2:30 in the afternoon, whatever time it is.
  BackupsAwayToday: () => <Kept second={{ kind: 'disk', name: 'Old photos', lastCopy: Date.now() - 23 * HOUR, state: 'away' }} />,
  GoBackHalfway: () => (
    <Back
      since={{ issues: 0, comments: 0, others: 0 }}
      state={{ failed: 'Start Nonlinear again. It goes on from the backup that it made first.', changed: true }}
    />
  ),
  BackupsFewHours: () => <Kept snapshots={fewHours} />,
  LookInside: () => <Back since={{ issues: 2, comments: 9, others: 31 }} closed />,
  GoBack: () => <Back since={{ issues: 2, comments: 9, others: 31 }} />,
  GoBackCounting: () => <Back since={null} />,
  GoBackUnknown: () => <Back since="unknown" />,
  GoBackFailed: () => (
    <Back
      since={{ issues: 0, comments: 0, others: 0 }}
      state={{ failed: 'There is no room on the disk for another backup. Free up some space, then try again.' }}
    />
  ),
  KeptCopies: () => (
    <Over>
      {(isOpen, close) => (
        <KeptCopies
          isOpen={isOpen}
          folder="/tmp/nonlinear-looked/copies"
          files={3}
          onShow={() => {
            note('show in Finder')
          }}
          onCloseWindow={() => {
            note('close window')
            say('This window would close.')()
          }}
          onStay={() => {
            note('stay')
            close()
          }}
        />
      )}
    </Over>
  ),
  History: () => <Past />,
  HistoryAll: () => <Past all />,
  HistorySteps: () => <Past all of={steps} />,
  HistoryOneSteps: () => <Past of={steps.filter(({ issue }) => issue === 'TST-14')} />,
  HistoryLoading: () => <Past loading />,
  HistoryAgents: () => <Past all agents />,
  HistoryChanged: () => (
    <Changed
      since={[{
        what: 'TST-14', field: 'priority', called: 'priority', now: 'Medium', back: 'Urgent', by: 'owner',
        at: minusMinutes(5), also: 'agent-b owns TST-14 by now, and would lose it.',
      }]}
    />
  ),
  HistoryChangedText: () => (
    <Changed
      since={[{
        what: 'TST-14', field: 'description', called: 'description', now: `${wrote} It has to hold after a crash.`,
        back: wrote, by: 'agent-a', at: minusMinutes(5), also: null,
      }]}
    />
  ),
  HistoryChangedMany: () => (
    <Changed
      since={[
        // With `&many`, more than fits into the question.
        ...Array.from({ length: asked.has('many') ? 11 : 0 }, (_, i): ChangedSince => (
          { what: `TST-${String(i + 1)}`, field: 'priority', called: 'priority', now: 'Medium', back: 'Urgent', by: 'owner', at: now, also: null }
        )),
        { what: 'TST-14', field: 'priority', called: 'priority', now: 'Medium', back: 'Urgent', by: 'owner', at: now, also: null },
        { what: 'TST-21', field: 'due_on', called: 'due date', now: null, back: '2026-12-31', by: 'agent-b', at: now, also: null },
        { what: 'TST-23', field: null, called: 'claim', now: null, back: null, by: null, at: null, also: 'agent-a would lose the issue that it works on.' },
      ]}
    />
  ),
  HistoryChangedClaim: () => (
    <Changed
      since={[{
        what: 'TST-1', field: null, called: 'claim', now: 'agent-a', back: null, by: 'agent-a', at: minusMinutes(77),
        also: 'agent-a works on TST-1 by now, and that would end.',
      }]}
    />
  ),
  HistoryChangedStuck: () => (
    <Changed
      since={[{
        what: 'TST-1', field: 'not_stuck', called: 'stuck', now: 'The build fails on this Mac', back: null, by: 'agent-a',
        at: minusMinutes(77), also: null,
      }]}
    />
  ),
  Trash: () => <Bin />,
  TrashNothing: () => <Bin nothing />,
  TrashEmpty: () => <Bin emptying />,
  TrashDrafts: () => <Bin emptying withDrafts />,
  Start: () => <Start />,
  StartYou: () => <You {...quiet} onGo={goesOn} />,
  StartTeam: () => <Team {...quiet} onGo={goesOn} onLater={leaves} />,
  StartTeamRefused: () => (
    <Team
      isGoing={false}
      error="There is a team called that already. Take another name."
      onGo={goesOn}
      onLater={leaves}
    />
  ),
  StartBackup: () => <Second cloud="on" />,
  StartBackupFolder: () => <Second cloud="unknown" />,
  StartAccounts: () => <FirstAccounts />,
  StartAccountsSigningIn: () => <FirstAccounts signingIn="Codex" />,
  StartAccountsNone: () => <FirstAccounts found={missing} />,
  StartAccountsLooking: () => <FirstAccounts looking />,
  StartAgent: () => <FirstAgent {...quiet} accounts={accounts} nonAt={null} onGo={goesOn} onLater={leaves} />,
  StartAgentLate: () => <Late />,
  StartNon: () => <FirstAgent {...quiet} accounts={accounts} nonAt="~/.local/bin/non" onGo={goesOn} onLater={leaves} />,
  BarTest: () => <Copy copy="test" />,
  BarPractice: () => <Copy copy={{ practice: { filled: 'linear', since: now - 5 * HOUR } }} />,
}

/** What the address asks for: `&theme=` and `&mode=`. */
const askedMode = asked.get('show')?.endsWith('Dark') && asked.get('show')?.startsWith('Practice') ? 'dark' : asked.get('mode')
const shownLook: Look = {
  ...usualLook,
  theme: asked.get('theme') ?? usualLook.theme,
  font: asked.get('font') ?? usualLook.font,
  mode: askedMode === 'light' || askedMode === 'dark' ? askedMode : 'mac',
}
/** What somebody picked on the page of the look, for the whole gallery. */
let pickedLook: Look | null = null
const lookWatchers = new Set<() => void>()
function usePickedLook(look: Look | null) {
  useEffect(() => {
    pickedLook = look
    for (const tell of lookWatchers) tell()
  }, [look])
}

export function PrefsScreens() {
  const picked = useSyncExternalStore(
    (tell) => {
      lookWatchers.add(tell)
      return () => lookWatchers.delete(tell)
    },
    () => pickedLook,
  )
  useLook(picked ?? shownLook)
  const Shown = screens[asked.get('show') ?? '']
  return (
    <LinksProvider openLink={() => undefined} issue={() => undefined}>
      {Shown ? (
        <Shown />
      ) : (
        <NamesPage unknown={asked.get('show')} names={Object.keys(screens).map((name) => ({ name, href: `/gallery.html?only=prefs&show=${name}` }))} />
      )}
      <Toasts />
    </LinksProvider>
  )
}

/** The window around a page of it. What stands at the left is another screen's work. */
function Around({ children }: { children?: ReactNode }) {
  return (
    <div className="around">
      <div className="around-side" />
      <main tabIndex={-1}>{children ?? <h1 className="around-title">All issues</h1>}</main>
    </div>
  )
}

/** Something that opens over the page. With `&closed` a button there opens it. */
function Over({ page, children }: { page?: ReactNode; children: (isOpen: boolean, close: () => void) => ReactNode }) {
  const [isOpen, setIsOpen] = useState(!asked.has('closed'))
  return (
    <>
      <Around>
        {page}
        {asked.has('closed') && <Button onPress={() => { setIsOpen(true) }}>Open it</Button>}
      </Around>
      {children(isOpen, () => {
        setIsOpen(false)
      })}
    </>
  )
}

function Kept(props: Partial<BackupsProps>) {
  const off = useAway()
  const [opening, setOpening] = useState<Snapshot | null>(null)
  // The next hour has its backup. A test says when.
  const [isLater, setIsLater] = useState(false)
  useSaid('backed-up', () => {
    setIsLater(true)
  })
  const kept = props.snapshots ?? snapshots
  const [second, setSecond] = useState<BackupsProps['second']>(
    props.second !== undefined ? props.second : { kind: 'cloud', name: 'iCloud Drive', lastCopy: minusMinutes(20), state: 'works' },
  )
  const [stoppedPlace, setStoppedPlace] = useState<string | null>(null)
  const [isStoppingSecond, setStoppingSecond] = useState(false)
  const [leftover, setLeftover] = useState(props.leftover ?? null)
  const [isTakingAway, setIsTakingAway] = useState(false)
  const [isRunning, setIsRunning] = useState(false)
  const does = (what: string, words: string) => () => {
    note(what)
    say(words)()
  }
  return (
    <Around>
      <Backups
        bytes={2_100_000_000}
        failed={null}
        isRunning={isRunning}
        onBackUp={() => {
          note('back up')
          setIsRunning(true)
          server(() => {
            setIsRunning(false)
          })
        }}
        onShowInFinder={does('show in Finder', 'The Finder would open.')}
        onChooseSecond={does('choose second', 'The Mac would ask for a folder.')}
        onStopSecond={() => {
          if (second === null) return
          const before = second
          const place = before.kind === 'cloud' ? before.name : `“${before.name}”`
          note('stop second')
          setStoppingSecond(true)
          server(() => {
            setStoppingSecond(false)
            setSecond(null)
            setStoppedPlace(place)
            toast({
              text: `Stopped copying backups to ${place}.`,
              note: 'The copies that are there stay.',
              onlyWayBack: true,
              action: {
                name: 'Undo',
                icon: 'undo',
                onPress: () => {
                  note('undo stop second')
                  setSecond(before)
                  setStoppedPlace(null)
                },
              },
            })
          })
        }}
        isStoppingSecond={isStoppingSecond}
        stoppedPlace={second === null ? stoppedPlace : null}
        onLookInside={(one) => {
          note(`look inside ${String(Math.round((one.at - now) / MINUTE))}`)
          setOpening(one)
        }}
        opening={opening}
        off={off}
        {...props}
        second={second}
        snapshots={isLater ? [snapshot(now), ...kept] : kept}
        leftover={leftover}
        onTakeAway={() => {
          note('take away')
          setIsTakingAway(true)
          server(() => {
            setIsTakingAway(false)
            setLeftover(null)
          })
        }}
        isTakingAway={isTakingAway}
      />
    </Around>
  )
}

/** Listens for something that a test says: `window.dispatchEvent(new Event(name))`. */
function useSaid(name: string, then: () => void) {
  useEffect(() => {
    const listening = new AbortController()
    window.addEventListener(name, then, listening)
    return () => {
      listening.abort()
    }
    // What happens then is the same for as long as the screen is there.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name])
}

function Second({ cloud: first }: { cloud: 'on' | 'unknown' }) {
  const [folder, setFolder] = useState<ChosenFolder | null>(null)
  // Somebody turns iCloud Drive off while the step is open, and on again.
  const [cloud, setCloud] = useState<'on' | 'off' | 'unknown'>(first)
  useSaid('cloud-off', () => {
    setCloud('off')
  })
  useSaid('cloud-on', () => {
    setCloud('on')
  })
  return (
    <Alone>
      <StartBackup
        {...quiet}
        cloud={cloud}
        folder={folder}
        onChooseFolder={() => {
          // The Mac's window is open for so long.
          server(() => {
            setFolder({ path: '/Volumes/Copies/Nonlinear', isSameDisk: true })
          })
        }}
        onGo={goesOn}
        onLater={leaves}
      />
    </Alone>
  )
}

/** The window around a screen that stands alone in it. */
function Alone({ children }: { children: ReactNode }) {
  return <main className="around-alone">{children}</main>
}

/** What is written in a step is kept outside of it. */
function You(props: Omit<StartYouProps, 'name' | 'onName'>) {
  const [name, setName] = useState('')
  return <Alone><StartYou {...props} name={name} onName={setName} /></Alone>
}
function Team(props: Omit<StartTeamProps, 'name' | 'onName' | 'prefix' | 'onPrefix'>) {
  const [name, setName] = useState('')
  const [prefix, setPrefix] = useState<string | null>(null)
  return <Alone><StartTeam {...props} name={name} onName={setName} prefix={prefix} onPrefix={setPrefix} /></Alone>
}
function FirstAccounts({ found = accounts, signingIn, looking = false, onChange, ...rest }: {
  found?: AccountView[]
  onChange?: (next: AccountView[]) => void
  signingIn?: string
  looking?: boolean
  isGoing?: boolean
  error?: string | null
  onGo?: () => void
  onLater?: () => void
}) {
  const [known, setKnown] = useState(() => asked.has('many')
    ? Array.from({ length: 7 }, () => found).flat().map((one, id) => ({ ...one, id, label: `Account ${String(id + 1)}` }))
    : found)
  const [open, setOpen] = useState(signingIn)
  const [adding, setAdding] = useState(false)
  const writing = useMadeUpDrafts()
  return (
    <Alone>
      <StartAccounts
        {...quiet}
        onGo={() => { goesOn('accounts') }}
        onLater={leaves}
        {...rest}
        accounts={looking ? undefined : known}
        signingIn={open ? [open] : []}
        onSignIn={({ label }) => { setOpen(label) }}
        onNeverMind={() => { setOpen(undefined) }}
        onAskAgain={() => { note('ask again') }}
        addOff={looking ? 'Not before your AI programs have answered' : undefined}
        isWriting={isWritingAnAccount(writing.drafts)}
        onAdd={() => { setAdding(true) }}
      />
      {adding && (
        <AccountAdd
          accounts={known}
          usual={[]}
          writing={writing}
          onClose={() => { setAdding(false) }}
          onAdd={({ label, program, own_key }, then) => {
            const sample = samples.find((one) => one.program === program && one.own_key === own_key)
            if (!sample) return
            const next: AccountView[] = [...known, { ...sample, id: known.length + 1, label, signed_in: 'no', own_folder: true }]
            setKnown(next)
            onChange?.(next)
            if (!own_key) setOpen(label)
            then()
            setAdding(false)
          }}
        />
      )}
    </Alone>
  )
}

function FirstAgent(props: Omit<StartAgentProps, 'name' | 'onName' | 'face' | 'onFace' | 'picked' | 'onPicked'>) {
  const [name, setName] = useState('')
  const [face, setFace] = useState('')
  const [picked, setPicked] = useState('')
  const [linksNon, setLinksNon] = useState(true)
  return <Alone><StartAgent {...props} face={face} onFace={setFace} picked={picked} onPicked={setPicked} name={name} onName={setName} linksNon={linksNon} onLinksNon={setLinksNon} /></Alone>
}

/** The last step, before it is known which AI programs are on this Mac. */
function Late() {
  const [found, setFound] = useState<AccountView[]>()
  useSaid('programs-found', () => {
    setFound(accounts)
  })
  return <FirstAgent {...quiet} accounts={found} nonAt={null} onGo={goesOn} onLater={leaves} />
}

/** All five steps, one after the other, as the window shows them. `&step=2` begins with the
    third one, and `&non` offers the link for the command too. */
function Start() {
  const [step, setStep] = useState(Number(asked.get('step') ?? '0'))
  const [known, setKnown] = useState(accounts)
  const [error, setError] = useState<string | null>(null)
  const [isGoing, setIsGoing] = useState(false)
  const [folder, setFolder] = useState<ChosenFolder | null>(null)
  const go = (what: string) => (more?: unknown) => {
    note(what, more)
    setIsGoing(true)
    setError(null)
    server(() => {
      setIsGoing(false)
      if (asked.has('refuses')) setError(noRoom)
      else setStep((at) => at + 1)
    })
  }
  // A button hands over its press, which is nothing to write down.
  const later = (what: string) => () => {
    go(what)()
  }
  const all = { isGoing, error }
  if (step === 0) return <You {...all} onGo={go('you')} />
  if (step === 1) return <Team {...all} onGo={go('team')} onLater={later('no team')} />
  if (step === 2) {
    return (
      <Alone>
        <StartBackup
          {...all}
          cloud="on"
          folder={folder}
          onChooseFolder={() => {
            note('choose folder')
            setFolder({ path: '/Volumes/Copies/Nonlinear', isSameDisk: false })
          }}
          onGo={go('backup')}
          onLater={later('no backup')}
        />
      </Alone>
    )
  }
  const nonAt = asked.has('non') ? '~/.local/bin/non' : null
  if (step === 3) return <FirstAccounts {...all} found={known} onChange={setKnown} onGo={go('accounts')} onLater={later('no accounts')} />
  if (step === 4) return <FirstAgent {...all} accounts={known} nonAt={nonAt} onGo={go('agent')} onLater={later('no agent')} />
  return <Around />
}

const nobodysFace = (name: string) => (name === 'agent-a' ? 'sheep-white' : null)

/** Twenty issues, for the one call that changed them all. */
const twenty = Array.from({ length: 20 }, (_, i) => ({
  id: `TST-${String(i + 1)}`,
  title: i === 1 ? 'A title of the longest kind that anybody has ever given to an issue, to see where it ends' : `Issue number ${String(i + 1)}`,
}))

function Past({ all = false, loading = false, agents = false, of }: { all?: boolean; loading?: boolean; agents?: boolean; of?: PastLine[] }) {
  const off = useAway()
  const first = loading ? [] : asked.has('many') ? long : asked.has('jump') ? jumped : agents ? everything.filter(({ by }) => by !== 'owner') : all ? everything : history
  const [lines, setLines] = useState(of ?? first)
  const [undoing, setUndoing] = useState<readonly number[]>([])
  const [hasMore, setHasMore] = useState(all)
  const [isLoading, setIsLoading] = useState(loading)
  const [error, setError] = useState<string | null>(null)
  // Which issues a call was about is known a moment after somebody asks.
  const [known, setKnown] = useState(wait === 0)
  // An agent takes back what one call did to twenty issues. A test says when.
  useSaid('undone-elsewhere', () => {
    setLines((now) => now.map((one) => (one.together === 0 ? one : { ...one, can_undo: false, undone: true, undone_by: 'agent-a' })))
  })
  return (
    <Around>
      <History
        above={
          all
            ? [{ name: 'All issues', href: '#all' }]
            : [{ name: isLong ? longName : 'Look and feel', href: '#project' }, { name: 'TST-14', href: '#TST-14' }]
        }
        lines={lines}
        {...(all && { issueOf: (id: string) => issues[id] })}
        ownerName="Owner"
        faceOf={nobodysFace}
        statusKind={(name) => ({ 'In progress': 'progress', 'To do': 'todo' })[name]}
        {...(of === undefined && {
          togetherOf: () => {
            if (!known) server(() => { setKnown(true) })
            return known ? twenty : undefined
          },
        })}
        onUndo={(line) => {
          note(`undo ${String(line.event)}`)
          setUndoing((those) => [...those, line.event])
          setError(null)
          server(() => {
            setUndoing((those) => those.filter((one) => one !== line.event))
            if (asked.has('refuses')) {
              setError('TST-14 is in Trash. Restore it first.')
              return
            }
            // As the core does it: taking something back is a change of its own, and comes on top.
            setLines((now) => [
              { ...line, event: Math.max(...now.map(({ event }) => event)) + 1, by: 'owner', before: line.after, after: line.before },
              ...now.map((one) => (one.event === line.event || (one.step !== null && one.step === line.step) ? { ...one, can_undo: false, undone: true, undone_by: 'owner' } : one)),
            ])
            toast({ text: 'Change undone.', action: { name: 'Undo', icon: 'undo', onPress: () => undefined } })
          })
        }}
        undoing={undoing}
        error={error}
        hasMore={hasMore}
        onMore={() => {
          note('more')
          setIsLoading(true)
          server(() => {
            // These are the last ones.
            setIsLoading(false)
            setHasMore(false)
            setLines((now) => [
              ...now,
              past(3 * 24 * 60, 'owner', 'issue.title', 'Claims', 'Two agents can’t claim the same issue', true),
              past(3 * 24 * 60 + 9, 'agent-b', 'issue.estimate', null, '3', true),
            ])
          })
        }}
        isLoading={isLoading}
        off={off}
      />
    </Around>
  )
}

function Changed({ since }: { since: ChangedSince[] }) {
  const off = useAway()
  const [shown, setShown] = useState({ since, mark: 'mark-1' })
  const [isGoing, setIsGoing] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)
  // Somebody changes it once more while the question is open. A test says when.
  useEffect(() => {
    const listening = new AbortController()
    window.addEventListener(
      'changed-again',
      () => {
        setShown({ since: since.map((one) => (one.now === null ? one : { ...one, now: 'Low' })), mark: 'mark-2' })
        setRefused(null)
      },
      listening,
    )
    return () => {
      listening.abort()
    }
  }, [since])
  return (
    <Over page={<h1 className="around-title">History</h1>}>
      {(isOpen, close) => (
        <UndoChanged
          isOpen={isOpen}
          since={shown.since}
          shown={shown.mark}
          ownerName="Owner"
          faceOf={nobodysFace}
          onKeep={() => {
            note('keep')
            close()
          }}
          onPutBack={(mark) => {
            note(`put back ${mark}`)
            setRefused(null)
            setIsGoing(true)
            server(() => {
              setIsGoing(false)
              if (asked.has('refuses')) {
                setRefused('TST-14 is in Trash. Restore it first.')
                return
              }
              close()
              say('It would be taken back anyway.')()
            })
          }}
          isGoing={isGoing}
          refused={refused}
          off={off}
        />
      )}
    </Over>
  )
}

function Bin({ nothing = false, emptying = false, withDrafts = false }: { nothing?: boolean; emptying?: boolean; withDrafts?: boolean }) {
  const off = useAway()
  const [items, setItems] = useState(nothing ? [] : inTrash.items)
  const [isOpen, setIsOpen] = useState(emptying)
  const [puttingBack, setPuttingBack] = useState<readonly TrashItem[]>([])
  const [isRemoving, setIsRemoving] = useState(false)
  const [drafts, setDrafts] = useState<DraftQuestion | undefined>(withDrafts ? {
    these: inTrash.items.slice(0, 1),
    message: 'Nothing was removed. These drafts may be the only copies of your words.\nYou had begun to write a comment on TST-16.\nRemove them for good too?',
    shown: 'mark-1',
    changed: false,
  } : undefined)
  const [refused, setRefused] = useState<{ putBack?: string; remove?: string }>({})
  const forgetQuestion = () => {
    setDrafts(undefined)
    if (refused.remove !== undefined) setRefused({})
  }
  // Something that somebody throws away in another window meanwhile. A test says when:
  // `window.dispatchEvent(new Event('thrown-elsewhere'))`.
  useEffect(() => {
    const listening = new AbortController()
    window.addEventListener(
      'thrown-elsewhere',
      () => {
        setItems((there) => [thrown('issue', 'TST-30', 'Thrown away in another window', now, {}), ...there])
      },
      listening,
    )
    return () => {
      listening.abort()
    }
  }, [])
  return (
    <>
      <Around>
        <Trash
          trash={{
            ...inTrash,
            items,
            unfinished: nothing,
            files_that_stay: { sent_again: 0, maybe_of_a_newer_copy: nothing ? 2 : 0 },
            files_may_stay_longer: [],
          }}
          onPutBack={(these) => {
            for (const item of these) note(`put back ${item.kind} ${item.id}`)
            setPuttingBack((those) => [...those, ...these])
            setRefused({})
            server(() => {
              setPuttingBack((those) => those.filter((one) => !these.includes(one)))
              if (asked.has('refuses')) setRefused({ putBack: 'TST-14 is gone for good, so its file has nowhere to go.' })
              else setItems((there) => there.filter((one) => !these.includes(one)))
            })
          }}
          puttingBack={puttingBack}
          refused={refused.putBack === undefined ? [] : [{ key: 1, says: refused.putBack, onDrop: () => { setRefused({}) } }]}
          onEmpty={() => {
            forgetQuestion()
            setIsOpen(true)
          }}
          off={off}
        />
      </Around>
      <TrashEmpty
        isOpen={isOpen}
        trash={{ ...inTrash, items }}
        drafts={drafts}
        onChange={forgetQuestion}
        onClose={() => {
          setIsOpen(false)
        }}
        onRemove={(these, question) => {
          const what = these.map(({ kind, id }) => `${kind} ${id}`).join(', ')
          note(`remove ${what}${question ? ` anyway ${question.shown}` : ''}`, these.map(({ event }) => event))
          setRefused({})
          // With a no to come, the page knows at once that it has begun. Else only a moment later.
          if (asked.has('refuses')) setIsRemoving(true)
          server(() => {
            if (asked.has('refuses')) {
              setIsRemoving(false)
              setRefused({ remove: noRoom })
            } else if (wait > 0) setIsRemoving(true)
            else setIsOpen(false)
            if (!asked.has('refuses')) toast({ text: `These would go: ${what}` })
          })
        }}
        isRemoving={isRemoving}
        error={refused.remove ?? null}
        off={off}
      />
    </>
  )
}

/** The window of a copy: its bar over everything. */
function Copy({ copy }: { copy: CopyKind }) {
  const off = useAway()
  return (
    <div className="around-copy">
      <CopyBar
        copy={copy}
        teams={['Team 1']}
        agents={false}
        onGoBack={say('It would ask first.')}
        onDiscard={say('It would ask before discarding Practice.')}
        onClose={say('This window would close.')}
        off={off}
      />
      <Around />
    </div>
  )
}

function Back({ closed = false, since: first, ...props }: Pick<GoBackProps, 'since'> & Partial<GoBackProps> & { closed?: boolean }) {
  const off = useAway()
  const [since, setSince] = useState(first)
  useSaid('another-comment', () => {
    setSince((before) => (before === null || before === 'unknown' ? before : { ...before, comments: before.comments + 1 }))
  })
  const [isOpen, setIsOpen] = useState(!closed)
  const [state, setState] = useState<GoBackProps['state']>('asks')
  return (
    <>
      <div className="around-copy">
        <CopyBar
          copy={{ backup: { of: looked } }}
          onGoBack={() => {
            setIsOpen(true)
          }}
          onClose={() => {
            note('close window')
            say('This window would close.')()
          }}
          off={off}
        />
        <Around />
      </div>
      <GoBack
        isOpen={isOpen}
        since={since}
        to={looked}
        keptAs="Nonlinear before December 26"
        working={7}
        state={state}
        onClose={() => {
          setIsOpen(false)
        }}
        onGoBack={(since) => {
          note('go back', since)
          say('It would go back now.')()
          // The page hears only a moment later that it has begun.
          if (wait > 0) server(() => { setState('goes') })
        }}
        off={off}
        {...props}
      />
    </>
  )
}

/** Whether what was changed in Preferences has arrived: `&saving=failed`. */
const saving = asked.get('saving') === 'failed' ? 'failed' : 'saved'

function General({ practice = false }: { practice?: boolean }) {
  const off = useAway()
  const [name, setName] = useState('Owner')
  const [draft, setDraft] = useState<string | null>(null)
  const [refused, setRefused] = useState<{ name: string; why: string } | null>(null)
  const save = () => {
    if (draft === null || isAway) return
    if (draft.trim() === name) {
      setDraft(null)
      return
    }
    note('name', draft)
    setRefused(null)
    server(() => {
      if (asked.has('refuses')) {
        setRefused({ name: draft.trim(), why: 'An agent is called that already. Take another name.' })
        return
      }
      setName(draft.trim())
      setDraft((now) => (now === draft ? null : now))
    })
  }
  // With `&login=unknown` the Mac hasn't said yet whether Nonlinear starts with it.
  const [atLogin, setAtLogin] = useState<boolean | null>(asked.get('login') === 'unknown' ? null : false)
  const [sendWith, setSendWith] = useState<'usual' | 'command' | 'enter'>('usual')
  return (
    <Around>
      <Preferences
        practice={practice && <PracticeExample page="Find" off={off} />}
        saving={saving}
        name={{
          value: draft ?? name,
          onChange: setDraft,
          saveTyped: save,
          saveShown: save,
          reset: () => {
            setDraft(null)
            setRefused(null)
          },
          isWritten: draft !== null,
        }}
        nameRefused={refused}
        atLogin={atLogin}
        onAtLogin={(on) => {
          note('at login', on)
          setAtLogin(on)
        }}
        sendWith={sendWith}
        onSendWith={(to) => {
          note('send with', to)
          setSendWith(to)
        }}
        non={{ path: '~/.local/bin/non', linked: false, problem: null }}
        onLinkNon={() => {
          note('link non')
          say('The Mac would ask before making the link.')()
        }}
        off={off}
      />
    </Around>
  )
}

function Notices({ mac: first }: { mac: MacShows }) {
  const off = useAway()
  // The Mac allows notices from some moment on. A test says when.
  const [mac, setMac] = useState(first)
  useEffect(() => {
    const listening = new AbortController()
    window.addEventListener('mac-allows', () => { setMac('allowed') }, listening)
    return () => {
      listening.abort()
    }
  }, [])
  // As the store keeps a field: what is written is a draft until the server has taken it.
  const [tells, setTells] = useState<Telling[]>(tellings.filter(({ usual }) => usual).map(({ id }) => id))
  return (
    <Around>
      <Notifications
        saving={saving}
        tells={tells}
        onTell={(what, on) => {
          note(`tell ${what}`, on)
          setTells(on ? [...tells, what] : tells.filter((one) => one !== what))
        }}
        mac={mac}
        onMac={() => {
          note(`mac ${mac}`)
          say('This would go to the Mac.')()
        }}
        off={off}
      />
    </Around>
  )
}

function Looks() {
  const off = useAway()
  // The page wears what is picked here. Until then it wears what its address asked for.
  const [look, setLook] = useState<Look | null>(null)
  usePickedLook(look)
  const [height, setHeight] = useState<RowHeight>('roomy')
  return (
    <Around>
      <PreferencesLook
        saving={saving}
        written={asked.has('written') ? { what: 'Your name', wasRefused: true } : undefined}
        look={look ?? shownLook}
        onLook={(to) => {
          note('look', to)
          setLook(to)
        }}
        rowHeight={height}
        onRowHeight={(to) => {
          note(`row height ${to}`)
          setHeight(to)
        }}
        off={off}
      />
    </Around>
  )
}
