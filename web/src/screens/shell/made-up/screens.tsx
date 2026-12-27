// For development and for the tests only, and in nothing that ships: screens that are made up,
// so that the window around them can be tried before a real one is built.
import { useState } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { ListLayout, Virtualizer } from 'react-aria-components/Virtualizer'
import { Button } from '../../../parts/button.tsx'
import { Dialog } from '../../../parts/dialog.tsx'
import { Field } from '../../../parts/field.tsx'
import { TextLink } from '../../../parts/link.tsx'
import { Words } from '../../../parts/long-words.tsx'
import { Segments } from '../../../parts/segments.tsx'
import { toast } from '../../../parts/toast.tsx'
import { useDrafts, useIssue, useNotNow, useRows } from '../../../store/hooks.tsx'
import { useKept, useScreenKeys } from '../around.ts'
import { Head } from '../head.tsx'
import { useChoice } from '../router.tsx'
import { addressOf, type AlwaysProps, type Line, type ScreenProps } from '../screen.ts'

/** What goes wrong on purpose, for the tests: `?breaks=count` at the first address. */
const breaks = new URLSearchParams(window.location.search).get('breaks')
function mayBreak(what: string) {
  if (breaks === what) throw new Error(`A made-up fault in ${what}.`)
}

const flagged = ['waiting_on_you', 'needs_your_check'] as const

function useWaiting(): number {
  return useRows().filter(({ flags }) => flags.some((flag) => flagged.some((one) => one === flag))).length
}

function useNew(): number {
  mayBreak('count')
  return 12
}

/** Something to write in, something that changes, something that says so, and something that
    breaks. */
function Waiting() {
  const { drafts, write } = useDrafts('made-up')
  const off = useNotNow()
  const [isBroken, setBroken] = useState(false)
  const [undone, setUndone] = useState(0)
  if (isBroken) throw new Error('A made-up fault.')
  return (
    <>
      <Head title="Waiting on you" right={<Button look="primary" off={off} onPress={() => undefined}>Change something</Button>} />
      <div className="made-up">
        <Field label="A note" value={drafts['note']?.text ?? ''} onChange={(text) => { write('note', text) }} />
        <p>
          <Button onPress={() => { toast({ text: 'Something was done.', action: { name: 'Undo', icon: 'undo', onPress: () => { setUndone((now) => now + 1) } } }) }}>
            Do something
          </Button>{' '}
          <Button onPress={() => { toast({ text: 'Something else happened.', action: { name: 'Show it', onPress: () => undefined } }) }}>
            Say something
          </Button>{' '}
          <Button look="danger" onPress={() => { setBroken(true) }}>Break this screen</Button>
        </p>
        <output aria-label="Taken back">{undone} taken back</output>
      </div>
    </>
  )
}

function Plain({ words }: ScreenProps) {
  return (
    <>
      <Head title="Inbox" />
      <div className="made-up">
        <p>Nothing new. {Object.keys(words).length}</p>
        <p>
          <TextLink href="https://example.com/a-page" look="words">A page elsewhere</TextLink>
        </p>
      </div>
    </>
  )
}

const views = [
  { id: 'list', name: 'List' },
  { id: 'board', name: 'Board' },
] as const

/** A long list that draws only the lines in sight, as the real ones do. */
function Issues({ team }: ScreenProps) {
  const rows = useRows(team ? { team: team.prefix } : {})
  const [view, setView] = useChoice('view', 'list', ['list', 'board'])
  const [marked, setMarked] = useKept<string>('marked', '')
  useScreenKeys(
    () => 'list',
    (does) => {
      if (does !== 'select') return false
      setMarked(document.activeElement?.closest<HTMLElement>('[data-key]')?.dataset['key'] ?? '')
      return true
    },
  )
  return (
    <>
      <Head
        title={`All issues of ${team?.name ?? ''}`}
        right={<Segments label="How to look at them" choices={views} value={view} onChange={setView} />}
      />
      <p className="made-up-line">
        Shown as a {view}. <output aria-label="Marked">{marked === '' ? 'Nothing is marked' : `${marked} is marked`}</output>
      </p>
      <Virtualizer layout={ListLayout} layoutOptions={{ rowSize: 34 }}>
        <GridList aria-label="Issues" className="made-up-list" data-place="issues" items={rows}>
          {({ id, title }) => (
            <GridListItem id={id} textValue={`${id} ${title}`} href={addressOf('/issue/:issue', { issue: id })} className="made-up-row">
              <span className="made-up-id">{id}</span> <Words>{title}</Words>
            </GridListItem>
          )}
        </GridList>
      </Virtualizer>
    </>
  )
}

function Issue({ issue: id = '' }: ScreenProps) {
  const { issue, problem } = useIssue(id)
  const { drafts, write } = useDrafts(id)
  return (
    <>
      <Head title={id} />
      <div className="made-up">
        <h2><Words>{issue?.title ?? problem ?? ''}</Words></h2>
        <Field label="A comment" value={drafts['comment']?.text ?? ''} onChange={(text) => { write('comment', text) }} />
        <p>
          <TextLink href={issue ? addressOf('/team/:team/issues', { team: issue.team }) : '/'} look="words">All issues</TextLink>
        </p>
      </div>
    </>
  )
}

/** A screen with pages of its own, each at its address. */
function withPages(address: string, title: string, pages: Readonly<Record<string, string>>) {
  return function Pages({ page, team, project }: ScreenProps) {
    const parts = { ...(team && address.includes(':team') && { team: team.prefix }), ...(project && { project: project.id }) }
    const [first] = Object.keys(pages)
    const called = project?.name ?? (team && address.includes(':team') ? `${title} of ${team.name}` : title)
    return (
      <>
        <Head
          title={called}
          tabsLabel={`Pages of ${called}`}
          tabs={Object.entries(pages).map(([id, name]) => ({
            name,
            href: addressOf(address, id === first ? parts : { ...parts, page: id }),
            isHere: id === page,
          }))}
        />
        <div className="made-up">
          <p>The page “{pages[page ?? ''] ?? ''}”.</p>
        </div>
      </>
    )
  }
}

/** A screen that stands over the one below, as "New issue" does. */
function NewIssue({ close }: ScreenProps) {
  const { drafts, write } = useDrafts('new')
  mayBreak('over')
  return (
    <Dialog title="New issue" isOpen onClose={close} close="Close, and keep the draft">
      <div className="made-up">
        <Field label="Title" autoFocus value={drafts['title']?.text ?? ''} onChange={(text) => { write('title', text) }} />
      </div>
    </Dialog>
  )
}

/** Something that is always there, and opens with its key. */
function Shortcuts({ isOpen, onClose }: AlwaysProps) {
  if (isOpen) mayBreak('always')
  return (
    <Dialog title="Shortcuts" isOpen={isOpen} onClose={onClose} close="Close">
      <div className="made-up">
        <p>Single keys do nothing while you type.</p>
      </div>
    </Dialog>
  )
}

const settings = { general: 'General', statuses: 'Statuses', labels: 'Labels' }
const ofProject = { issues: 'Issues', brain: 'Shared brain' }
const ofCrew = { crew: 'Crew', accounts: 'AI accounts', hooks: 'Hooks' }
const ofPreferences = { general: 'General', look: 'Appearance', backups: 'Backups' }

/** As ../../all.ts will be once screens are built: some lines have a screen, and "My issues"
    and "Usage and stats" have none yet. */
export const madeUp: readonly Line[] = [
  { address: '/new', name: 'New issue', place: 'head', icon: 'write', key: 'new', over: true, makes: true, screen: NewIssue },
  { address: '/waiting', name: 'Waiting on you', place: 'news', icon: 'waiting', key: 'waiting', useCount: useWaiting, loud: true, screen: Waiting },
  { address: '/inbox', name: 'Inbox', place: 'news', icon: 'inbox', key: 'inbox', useCount: useNew, screen: Plain },
  { address: '/mine', name: 'My issues', place: 'news', icon: 'person', key: 'mine' },
  { address: '/team/:team/issues', name: 'All issues', place: 'team', icon: 'mine', key: 'all', screen: Issues },
  {
    address: '/team/:team/settings/:page?',
    name: ({ team }) => `Settings of ${team?.name ?? ''}`,
    pages: settings,
    screen: withPages('/team/:team/settings/:page?', 'Settings', settings),
  },
  {
    address: '/project/:project/:page?',
    name: ({ project }) => project?.name ?? '',
    place: 'project',
    pages: ofProject,
    screen: withPages('/project/:project/:page?', '', ofProject),
  },
  {
    address: '/issue/:issue',
    name: ({ issue, row }) => {
      mayBreak('name')
      return row ? `${row.id}, ${row.title}` : (issue ?? '')
    },
    screen: Issue,
  },
  { address: '/usage/:page?', name: 'Usage and stats', place: 'foot', icon: 'stats', pages: { plans: 'AI plans', work: 'Work' } },
  {
    address: '/crew/:page?',
    name: 'Crew and accounts',
    place: 'foot',
    icon: 'crew',
    key: 'crew',
    pages: ofCrew,
    screen: withPages('/crew/:page?', 'Crew and accounts', ofCrew),
  },
  {
    address: '/preferences/:page?',
    name: 'Preferences',
    place: 'foot',
    icon: 'display',
    pages: ofPreferences,
    screen: withPages('/preferences/:page?', 'Preferences', ofPreferences),
  },
  { name: 'Shortcuts', key: 'shortcuts', always: Shortcuts },
]
