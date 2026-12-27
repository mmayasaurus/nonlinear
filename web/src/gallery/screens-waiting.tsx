import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '../parts/button.tsx'
import { LinksProvider, TextLink } from '../parts/link.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { Waiting } from '../screens/waiting/waiting.tsx'
import { usualLook, useLook } from '../theme/look.ts'
import type { AskView } from '../wire/AskView.ts'
import type { CrewView } from '../wire/CrewView.ts'
import type { IssueView } from '../wire/IssueView.ts'
import type { TeamView } from '../wire/TeamView.ts'
import { Part, Row } from './part.tsx'
import './screens-waiting.css'

// "Waiting on you" and what belongs to it, as whole screens with made-up things:
// `gallery.html?only=WaitingAsk`, with `&mode=dark`, `&away` or `&fails` if that is to be seen.

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const now = Date.now()
const asked = new URLSearchParams(window.location.search)
const off = asked.has('away') ? 'Not while Nonlinear doesn’t answer' : undefined

const crew: CrewView[] = (
  [
    ['agent-a', 'sheep-white'], ['agent-b', 'sheep-four-horns'], ['agent-c', 'skein-yellow'], ['agent-d', 'spindle-blue'], ['agent-e', 'sheep-cream'],
  ] as const
).map(([name, portrait], id) => ({ id, name, portrait, family: 'claude', strengths: '', account: null, teams: [] }))

const statuses = [
  ['todo', 'To do'], ['progress', 'In progress'], ['review', 'In review'], ['merged', 'Needs a check'], ['done', 'Done'],
].map(([kind = '', name = ''], id) => ({ id, name, kind, hidden: false }))
const teams: TeamView[] = [{ id: 1, prefix: 'TST', name: 'Test', statuses, proof_rules: {}, agents_check: true, repos: [] }]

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
  asked_at: now, answer: null, answered_at: null, reported_by: null, reopened_at: null, ...more,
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
  ask(2, { question: 'The last backup didn’t work. Free up some space on the disk.', asked_at: now - 5 * HOUR, answered_at: now - 4 * HOUR, answer: 'This works again.' }),
  ask(34, {
    issue: 'TST-34', crew: 'agent-d', asked_at: now - 7 * HOUR, answered_at: now - 6 * HOUR,
    question: 'May two labels become one of ours?', answer: 'Yes, if the name is the same.',
  }),
]
const notice = ask(40, {
  asked_at: now - 4 * MIN,
  question: 'The second backup folder can’t be reached. Connect the disk it’s on. If it is connected, check that it has free space and that you’re allowed to change the folder, or choose another folder. The backups on this Mac still work.',
})

const file = (id: number, name: string) => ({ id, name, version: 1, newest: 1, outside: false })
const film = file(1, 'undo-on-the-board.mov')
const both = file(2, 'both-values.png')
const yesterday = now - DAY
const check: IssueView = {
  id: 'TST-6', team: 'TST', title: titles['TST-6'] ?? '', description: '', type: 'feature', area: null, status: 'Needs a check',
  status_kind: 'merged', stuck: null, stuck_at: null, stuck_by: null, priority: 2, estimate: null, due_on: null, project: 1,
  parent: null, labels: [], claim: null, needs_owner: false, owners: [], blocked_by: [], attachments: [], touches: [],
  proof_level: 'owner', own_proof_level: 'owner', owner_accepts: true, outside: false, handoffs: [], asks: [], waiting: false,
  branch_name: '', links: [], created_by: 'agent-a', created_at: yesterday - DAY, updated_at: yesterday, finished_at: null,
  done_means: [
    { id: 1, text: 'Every change in the history has an Undo', met_at: yesterday, proof: null, by: 'agent-a', attachment: film },
    { id: 2, text: 'An undo can be undone', met_at: yesterday, proof: '40 changes, each one back and forth.', by: 'agent-a', attachment: null },
    { id: 3, text: 'If it has changed since, both values are shown', met_at: yesterday, proof: null, by: 'agent-a', attachment: both },
  ],
  comments: [{
    id: 1, author: 'agent-a', kind: 'proof', outside: false, at: yesterday, attachment: null,
    body: 'Every change in the history has an Undo now. Claims and answers don’t, because an agent went on from there.',
  }],
}

/** Drafts and changes as the window will have them. The server takes a moment. */
function useMadeUp() {
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const takes = () =>
    new Promise<void>((done, fail) => {
      setTimeout(() => {
        if (asked.has('fails')) fail(new Error('Nonlinear isn’t running. Try again in a moment.'))
        else done()
      }, 120)
    })
  return {
    takes,
    off,
    drafts,
    onDraft: (key: string, text: string) => {
      setDrafts((all) => ({ ...all, [key]: text }))
    },
  }
}

function WaitingNow({ from, checks: first = [], open: opened }: { from: AskView[]; checks?: IssueView[]; open: string | null }) {
  const [all, setAll] = useState(from)
  const [checks, setChecks] = useState(first)
  const [open, setOpen] = useState(opened)
  const { takes, ...made } = useMadeUp()
  const change = (id: number, more: Partial<AskView>) => {
    setAll((before) => before.map((one) => (one.id === id ? { ...one, ...more } : one)))
  }
  // An agent passes an answer on while the owner is writing one here.
  useEffect(() => {
    const passed = () => {
      change(15, { answer: 'Keep them.', answered_at: Date.now(), reported_by: 'agent-b' })
    }
    window.addEventListener('gallery-passed-on', passed)
    return () => {
      window.removeEventListener('gallery-passed-on', passed)
    }
  }, [])
  return (
    <Waiting
      {...made}
      asks={all}
      checks={checks}
      crew={crew}
      teams={teams}
      about={about}
      open={open}
      onOpen={setOpen}
      onAnswer={async (id, answer) => {
        await takes()
        change(id, { answer, answered_at: Date.now(), reported_by: null })
        toast({ text: `The answer was: ${answer}` })
      }}
      onReject={async (id) => {
        await takes()
        change(id, { answer: null, answered_at: null, reported_by: null, reopened_at: Date.now() })
      }}
      onCheck={async (id, pass, text) => {
        await takes()
        setChecks((before) => before.filter((one) => one.id !== id))
        toast({ text: `${pass ? 'Accepted' : 'Sent back'}: ${text}` })
      }}
      onCloseNotice={async (id) => {
        await takes()
        change(id, { answer: 'You closed it.', answered_at: Date.now() })
      }}
      helpWith={() => ({
        actions: (
          <>
            <Button look="primary" off={off}>Choose another folder…</Button>
            <Button href="#backups">Look at the backups</Button>
          </>
        ),
        note: 'This goes away by itself once the folder can be reached. If you close it and nothing changes, it comes back after a day.',
      })}
      fileHref={(one) => `#file-${String(one.id)}`}
      pull={() => 'with pull request 27, which is merged'}
      boardHref="#board"
    />
  )
}

const screens: Record<string, () => ReactNode> = {
  WaitingAsk: () => <WaitingNow from={asks} checks={[check]} open={null} />,
  WaitingCheck: () => <WaitingNow from={asks} checks={[check]} open="check-TST-6" />,
  WaitingSaid: () => <WaitingNow from={asks} checks={[check]} open="ask-6" />,
  WaitingNotice: () => <WaitingNow from={[notice, ...asks]} checks={[check]} open="ask-40" />,
  WaitingEmpty: () => <WaitingNow from={[]} open={null} />,
}

/** One of them alone, in a frame as large as the window's. Nothing if there is none. */
export function OneScreen({ name }: { name: string }) {
  useLook({
    theme: asked.get('theme') ?? usualLook.theme,
    mode: asked.get('mode') === 'dark' ? 'dark' : 'light',
    font: usualLook.font,
  })
  return (
    <LinksProvider openLink={say} issue={() => undefined}>
      <div className="one-screen">
        <nav aria-label="Where the sidebar is">
          <TextLink href="/gallery.html">Back to the gallery</TextLink>
        </nav>
        <main tabIndex={-1}>{screens[name]?.()}</main>
      </div>
      <Toasts />
    </LinksProvider>
  )
}
const say = (address: string) => {
  toast({ text: `This would open ${address}` })
}

export const isScreen = (name: string | null): name is string => name !== null && Object.hasOwn(screens, name)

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
