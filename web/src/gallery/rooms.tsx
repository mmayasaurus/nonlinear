import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Portrait } from '../icons/portraits.tsx'
import type { Sending } from '../parts/drafts.ts'
import { LinksProvider, TextLink } from '../parts/link.tsx'
import { answerOnItsWay } from '../parts/on-its-way.ts'
import { Question, askKey } from '../parts/question.tsx'
import { useLocalSidebarState } from '../parts/side-tabs/state.ts'
import { toast, Toasts } from '../parts/toast.tsx'
import { useMedia } from '../screens/appearance/wear.ts'
import { Become, type Becomes } from '../screens/rooms/become.tsx'
import { WorkStrip } from '../screens/crew/work-strip.tsx'
import type { AgentNow, Line, Ms, RoomId, SaidId, SaidView } from '../screens/rooms/made-of.ts'
import type { Kind, TalkProps } from '../screens/rooms/props.ts'
import { Rooms as Screen, type RoomProps } from '../screens/rooms/rooms.tsx'
import { RoomTalk } from '../screens/rooms/talk.tsx'
import { roomKey, saidKey, whyOf } from '../screens/rooms/words.ts'
import type { GoingAlong } from '../screens/rooms/write.tsx'
import { useLook } from '../theme/look.ts'
import type { AskView } from '../wire/AskView.ts'
import { asked as askedLook, howMany } from './asked.ts'
import { known, madeUp as issues } from './made-up.ts'
import { madeUp, type MadeUp } from './made-up-store.ts'
import { alike, circle as theCircle, crew, everybody as wholeCrew, manyLines, manyQuestions, pages, rooms as allRooms, strangers, titles, twins } from './rooms-samples.ts'
import { buildGallerySidebar, GalleryTasksInOverview, initialGallerySidebarState, isSidebarShow, sampleAgentTalk } from './side-tabs-samples.tsx'
import { members } from './there-samples.ts'
import './rooms.css'
import './screens-waiting.css'

const asked = new URLSearchParams(window.location.search)
const AWAY = 'Unavailable while Nonlinear isn’t responding'
const say = (text: string) => { toast({ text }) }
const none: Sending = { isSaving: false, refused: undefined }

/** Where each room is: `#TST-21`, `#room-everyone`. */
const hrefOf = (room: RoomId) => `#${roomKey(room)}`
const issueOf: TalkProps['issue'] = (id) => {
  const one = titles.get(id)
  return one && { title: one.title, href: `#issue-${id}`, status: one.flags.includes('stuck') ? 'stuck' : one.status_kind }
}

const everybody = asked.has('alike') ? alike : asked.has('twin') ? twins : wholeCrew
const inRoom: Record<string, readonly AgentNow[]> = {
  'room-everyone': everybody,
  'room-project-1': [{ ...crew.i, leads: 'Claims and status' }, crew.a, crew.b, crew.d, { ...crew.e, finished_at: null, checks: 'TST-28' }, { ...crew.f, shift: { working: ['TST-33'] } }],
  'room-project-2': [{ ...crew.h, shift: { working: ['TST-18'] } }],
  'TST-21': [crew.c, { ...crew.g, shift: { working: ['TST-34'] } }, crew.f, crew.a],
  'TST-34': [{ ...crew.g, shift: { working: ['TST-34'] } }, { ...crew.f, shift: { working: ['TST-33'] } }],
  'TST-14': [crew.a],
  'room-one-1': [crew.a],
  'room-pair-1-5': [crew.a, { ...crew.e, finished_at: null, checks: 'TST-28' }],
  'room-pair-2-3': [crew.c, crew.b],
}
const holders: Record<string, AgentNow> = { 'TST-21': crew.c, 'TST-34': { ...crew.g, shift: { working: ['TST-34'] } }, 'TST-14': crew.a }

/** "Rooms" with made-up agents, as big as the window: `gallery.html?only=rooms#TST-21`. The room
    stands behind the #, and without one none was chosen. `&small=1` is the talk alone, 320 pixels
    wide. `&many=200` puts so many messages into "Everyone", and `&first=200` shows so many of
    them at once. With `&chain=1` each of them answers the one before. `&alike=1` is a crew whose
    names begin alike, `&long=1` gives the rooms long names, and with `&strangers=1` people from outside write on TST-14 who call
    themselves as somebody here is called. `&away` is a server that doesn't answer, `&fails` one
    that says no, `&slow` one that takes its time. A test says what somebody else does with the
    event `gallery-do`. With `&late=1` the server has taken something before the page shows it. */
export function RoomsGallery() {
  useLook(askedLook())
  const [store] = useState(madeUp)
  const [place, setPlace] = useState(() => window.location.hash.slice(1))
  useEffect(() => {
    const onGo = () => { setPlace(window.location.hash.slice(1)) }
    window.addEventListener('hashchange', onGo)
    return () => { window.removeEventListener('hashchange', onGo) }
  }, [])
  return (
    <LinksProvider openLink={(address) => { say(`This would open ${address}`) }} issue={issueOf}>
      <div className="one-screen">
        <nav aria-label="Where the sidebar is">
          <TextLink href="/gallery.html">Back to the gallery</TextLink>
          <TextLink href="#">Rooms</TextLink>
          <Sent store={store} />
        </nav>
        <main tabIndex={-1}><Now store={store} place={place} /></main>
      </div>
      <Toasts />
    </LinksProvider>
  )
}

export function Sent({ store }: { store: MadeUp }) {
  const sent = store.useSent()
  return (
    <div className="one-screen-said">
      <ol aria-label="What was sent">{sent.map((what, i) => <li key={i}>{what}</li>)}</ol>
    </div>
  )
}

/** One thing that is sent at a time, for each name. */
export function useSendings(store: MadeUp) {
  const [all, setAll] = useState<Readonly<Record<string, Sending>>>({})
  const set = (name: string, to: Sending) => { setAll((now) => ({ ...now, [name]: to })) }
  return {
    all,
    send: (name: string, words: string, then: () => void) => {
      set(name, { isSaving: true, refused: undefined })
      store.ask(words, () => undefined).then(
        () => { then(); set(name, none) },
        (why: unknown) => { set(name, { isSaving: false, refused: why instanceof Error ? why.message : String(why) }) },
      )
    },
  }
}

function Now({ store, place }: { store: MadeUp; place: string }) {
  const showParam = asked.get('show')
  const sidebarShow = isSidebarShow(showParam) ? showParam : null
  const taskParam = asked.get('task') ?? undefined
  const isSmallWindow = useMedia('(max-width: 1000px), (max-height: 680px)')
  const sidebarController = useLocalSidebarState(
    initialGallerySidebarState(sidebarShow, !isSmallWindow, 300, taskParam),
  )
  const [all, setAll] = useState<Readonly<Record<string, readonly Line[]>>>(() => ({
    ...pages,
    'room-one-1': sampleAgentTalk,
    ...(howMany(asked.get('many')) > 0 && { 'room-everyone': manyLines(howMany(asked.get('many')), asked.has('chain')) }),
    ...(howMany(asked.get('questions')) > 0 && { 'room-everyone': manyQuestions(howMany(asked.get('questions'))) }),
    ...(asked.has('strangers') && { 'TST-14': strangers }),
  }))
  const [rooms, setRooms] = useState(() => {
    const base = sidebarShow !== null
      ? [{ room: { one: 1 } as const, name: 'agent-a', new: 0, last_at: null, open_names: 0 }, ...allRooms]
      : allRooms
    return asked.has('long') ? base.map((one) => ({ ...one, name: `${one.name}, ${'and everything that belongs to it '.repeat(4)}told` })) : base
  })
  const [circle, setCircle] = useState<typeof theCircle | null>(theCircle)
  const [off, setOff] = useState(asked.has('away') ? AWAY : undefined)
  const [hides, setHides] = useState<Readonly<Record<string, boolean>>>({})
  const [search, setSearch] = useState('')
  const [files, setFiles] = useState<Readonly<Record<string, readonly GoingAlong[]>>>({})
  const [first, setFirst] = useState(howMany(asked.get('first')) || 50)
  const [making, setMaking] = useState<{ kind: 'decision' | 'fact'; said: SaidView } | null>(null)
  const [retired, setRetired] = useState<readonly number[]>([])
  const { all: sendings, send } = useSendings(store)
  /** With `&late=1` the page hears of what was taken only when a test says `shows`. */
  const shows = useRef<() => void>(undefined)
  const show = (does: () => void) => {
    if (asked.has('late')) shows.current = does
    else does()
  }
  const next = useMemo(() => {
    let last = 5000
    return () => ++last
  }, [])

  const open = rooms.find(({ room }) => roomKey(room) === place) ?? (sidebarShow !== null && place === '' ? rooms[0] : undefined)
  // A large window shows the first one if none was chosen.
  const shown = open ?? rooms[0]
  const key = shown ? roomKey(shown.room) : ''
  const said = all[key]
  // The same page as long as nothing changed in it, as the store has it.
  const page = useMemo(() => ({ lines: (said ?? []).slice(-first), more: (said ?? []).length > first }), [said, first])
  const writing = store.useDrafts(key)
  const roomFiles = files[key] ?? []
  const agents = (inRoom[key] ?? []).filter(({ id }) => !retired.includes(id))

  const add = (to: string, by: string, text: string, more: Partial<SaidView> = {}) => {
    const line: Line = { said: { id: { message: next() }, by, at: Date.now(), text, outside: false, answers: null, names: [], files: [], became: [], settled: null, opened_again: null, ...more } }
    setAll((now) => ({ ...now, [to]: [...(now[to] ?? []), line] }))
  }
  const change = (which: (one: SaidView) => boolean, more: (one: SaidView) => Partial<SaidView>) => {
    setAll((now) => Object.fromEntries(Object.entries(now).map(([name, some]) => [name, some.map((line) => ('said' in line && which(line.said) ? { said: { ...line.said, ...more(line.said) } } : line))])))
  }
  const settle = (id: SaidId, by: string, settled: boolean, at: Ms) => {
    change((one) => saidKey(one.id) === saidKey(id), (one) => ({
      settled: settled ? [by, at] : null,
      opened_again: settled || !one.settled ? null : { settled_by: one.settled[0], by, at, by_answer: false },
    }))
  }

  // What others do meanwhile.
  useOthers({
    'agent-writes': () => { add(key, 'agent-b', 'Something new from agent-b.') },
    'agent-answers-first': () => {
      const firstSaid = page.lines.find((line) => 'said' in line)
      if (firstSaid && 'said' in firstSaid) add(key, 'agent-b', 'An answer to the first message.', { answers: firstSaid.said.id })
    },
    'drop-301': () => {
      setAll((now) => ({ ...now, [key]: (now[key] ?? []).filter((line) => !('said' in line && 'message' in line.said.id && line.said.id.message === 100_300)) }))
    },
    'stranger-writes': () => { add(key, 'owner', 'Something new from outside.', { outside: true }) },
    'agent-writes-much': () => { for (let i = 0; i < 12; i++) add(key, 'agent-b', `Something new, number ${String(i + 1)}.`) },
    'agent-settles': () => { settle({ message: 26 }, 'agent-a', true, Date.now()) },
    'agent-opens': () => { settle({ message: 20 }, 'agent-e', false, Date.now()) },
    'was-read': () => { change((one) => 'message' in one.id && one.id.message === 7, (one) => ({ names: one.names.map((name) => ({ ...name, state: { read: Date.now() } })) })) },
    'earlier-come': () => { setLoading(false); setFirst(first + 50) },
    'circle-ends': () => { setCircle(null) },
    'circle-begins': () => { setCircle(theCircle) },
    'agent-gone': () => { setRetired([1]) },
    'agent-back': () => { setRetired([]) },
    shows: () => { shows.current?.() },
    'answered': () => { answered('All 60') },
    away: () => { flushSync(() => { setOff(AWAY) }) },
    fails: () => { store.fail(true) },
    works: () => { store.fail(false) },
    holds: () => { store.hold(true) },
    answers: () => { store.hold(false) },
  })
  const make = (kind: Kind, one: SaidView, words: string) => {
    if (kind === 'issue') say(`This would open “New issue” with: ${words}`)
    setMaking(kind === 'issue' ? null : { kind, said: one })
  }
  const answered = (answer: string) => {
    setAll((now) => Object.fromEntries(Object.entries(now).map(([name, some]) => [name, some.map((line) => ('asks' in line ? { asks: { ...line.asks, answer, answered_at: Date.now() } } : line))])))
  }

  // Older messages take their time, if a test says so: somebody can scroll on meanwhile.
  const [isLoading, setLoading] = useState(false)
  if (!shown) return null
  const id = typeof shown.room === 'object' && 'issue' in shown.room ? shown.room.issue : undefined
  const isPair = typeof shown.room === 'object' && 'pair' in shown.room
  const here: RoomProps['here'] = {
    room: shown.room,
    name: isPair ? shown.name.replace(',', ' and') : shown.name,
    agents,
    holder: id === undefined ? undefined : holders[id],
    status: id === undefined ? undefined : issueOf(id)?.status,
    about: key === 'room-pair-1-5' ? 'TST-14' : undefined,
    hasCircle: circle !== null && roomKey(circle.room) === key,
  }
  const room: RoomProps = {
    here,
    others: everybody.filter((one) => !agents.some((other) => other.id === one.id) && !retired.includes(one.id)),
    owner: 'Owner',
    page,
    circle: here.hasCircle ? circle : null,
    writing,
    saying: sendings[`say ${key}`] ?? none,
    files: roomFiles,
    settling: sendings,
    leaving: sendings['circle'] ?? none,
    hidesSettled: hides[key] ?? false,
    off,
    issue: issueOf,
    fileHref: (file) => `#file-${String(file.id)}`,
    madeHref: (made) => `#${JSON.stringify(made)}`,
    useAllDrafts: store.useAllDrafts,
    useUnsaved: store.useUnsaved,
    write: store.write,
    question: (ask) => <Asking key={askKey(ask)} ask={ask} store={store} off={off} onTaken={answered} />,
    onSay: (what, going, then) => {
      const along = roomFiles.filter((file) => going.includes(file.key))
      const sentKeys = new Set(going)
      send(`say ${key}`, JSON.stringify({ say: what, ...(along.length > 0 && { files: along.map(({ name }) => name) }) }), () => {
        add(key, 'owner', what.text, {
          answers: what.answers,
          names: what.names.map((who) => {
            const agent = typeof who === 'object' && 'crew' in who ? everybody.find((one) => one.id === who.crew) : undefined
            return { who, to: agent?.id ?? null, state: { waits: agent ? whyOf(agent) : 'working' } }
          }),
          files: along.map((file) => ({ id: next(), name: file.name, version: 1, newest: 1, outside: false })),
        })
        if (here.hasCircle) setCircle(null)
        if (sentKeys.size > 0) setFiles((now) => ({ ...now, [key]: (now[key] ?? []).filter((file) => !sentKeys.has(file.key)) }))
        then()
      })
    },
    onAddFiles: (some) => {
      const added = some.map((file) => ({ key: `${file.name} ${String(next())}`, name: file.name, state: 'here' as const }))
      setFiles((now) => ({ ...now, [key]: [...(now[key] ?? []), ...added] }))
    },
    onLeaveOut: (one) => { setFiles((now) => ({ ...now, [key]: (now[key] ?? []).filter((file) => file.key !== one) })) },
    onSettle: (talk, settled, then) => {
      send(saidKey(talk), JSON.stringify({ settle: { talk, settled } }), () => {
        then()
        show(() => { settle(talk, 'owner', settled, Date.now()) })
      })
    },
    isLoading,
    onEarlier: () => {
      if (!asked.has('slow')) setFirst(first + 50)
      else setLoading(true)
    },
    onSeen: (upto) => {
      const there = window as unknown as { seen?: string[] }
      there.seen = [...(there.seen ?? []), `${key} ${saidKey(upto)}`]
      setRooms((now) => (now.some((one) => roomKey(one.room) === key && one.new > 0) ? now.map((one) => (roomKey(one.room) === key ? { ...one, new: 0 } : one)) : now))
    },
    onLeaveCircle: (one, then) => {
      send('circle', JSON.stringify({ leave_circle: one.room }), () => {
        then()
        show(() => { setCircle(null) })
      })
    },
    onCopyLine: (who) => { say(`Copied a line for ${everybody.find((one) => one.id === who)?.name ?? ''}`) },
    onCopyLink: (one) => { say(`Copied a link to ${saidKey(one)}`) },
    onMake: (kind, one) => { make(kind, one, one.text) },
    onHideSettled: (to) => { setHides((now) => ({ ...now, [key]: to })) },
    agentWork: (agent, onClose) => {
      const one = members.find(({ crew }) => crew.id === agent)
      const showTasks = sidebarShow !== null && sidebarShow !== 'empty' && onClose === undefined
      return one && (
        <WorkStrip
          member={one}
          links={{ issue: (issue) => `#issue-${issue}`, pull: (pull) => `#pull-${String(pull.number)}`, questions: () => '#waiting' }}
          onClose={onClose}
          extra={showTasks ? (
            <GalleryTasksInOverview
              onOpenTask={(selected) => { sidebarController.open({ kind: 'tasks', selected }) }}
            />
          ) : undefined}
        />
      )
    },
    sidebar: buildGallerySidebar({
      controller: sidebarController,
      isEmpty: sidebarShow === 'empty',
      agentName: 'agent-a',
      defaultWidth: 300,
      highlightInChanges: sidebarShow === 'changes' ? { from: 41, to: 46 } : undefined,
    }),
  }
  const become = making && (
    <Become
      key={saidKey(making.said.id)}
      kind={making.kind}
      said={making.said}
      face={everybody.find(({ name }) => name === making.said.by)?.portrait}
      owner="Owner"
      project={typeof shown.room === 'object' && 'project' in shown.room ? shown.room.project : null}
      projects={known.projects}
      decisions={[{ id: 9, text: 'Every change that can be seen gets a picture as proof.' }]}
      writing={writing}
      saving={sendings['become'] ?? none}
      off={off}
      onKind={(kind, words) => { make(kind, making.said, words) }}
      onSave={(becomes: Becomes, then) => {
        send('become', JSON.stringify(becomes), () => {
          change((one) => one === making.said || saidKey(one.id) === saidKey(making.said.id), (one) => ({ became: [...one.became, 'fact' in becomes ? { fact: next() } : { decision: next() }] }))
          then(store.drafts(key))
        })
      }}
      onClose={() => { setMaking(null) }}
      returnTo={() => document.querySelector<HTMLElement>('.room-write textarea')}
    />
  )
  if (asked.has('small')) return <div className="rooms-narrow"><h1 className="unseen">{here.name}</h1><RoomTalk key={key} {...room} small /></div>
  return (
    <>
    <Screen
      room={room}
      list={{
        rooms,
        open: open?.room ?? null,
        crew: everybody,
        projectColor: (project) => known.projects.find((one) => one.id === project)?.color ?? null,
        statusOf: (issue) => issueOf(issue)?.status,
        hrefOf,
        chatsHref: '#chats',
        found: issues.filter((one) => `${one.id} ${one.title}`.toLowerCase().includes(search.toLowerCase())).slice(0, 8),
        onSearch: setSearch,
        onListRoom: (issue) => {
          if (!rooms.some(({ room }) => roomKey(room) === issue)) setRooms((now) => [...now, { room: { issue }, name: `${issue}, ${titles.get(issue)?.title ?? ''}`, new: 0, last_at: null, open_names: 0 }])
          window.location.hash = issue
        },
        off,
      }}
    />
    {become}
    </>
  )
}

/** One question, with a `useSend()` of its own. */
function Asking({ ask, store, off, onTaken }: { ask: AskView; store: MadeUp; off: string | undefined; onTaken: (answer: string) => void }) {
  const sending = store.useSend()
  return (
    <Question
      ask={ask}
      writing={store.useDrafts(ask.issue ?? `ask-${String(ask.id)}`)}
      sending={sending}
      onItsWay={answerOnItsWay(store.useUnsaved(), ask.id)}
      off={off}
      hideWho
      beside
      face={<Portrait name={ask.crew ?? ''} size={32} silent />}
      onAnswer={(answer, then) => sending.send({ owner: { answer: { ask: ask.id, answer } } }, () => { then(); onTaken(answer) })}
    />
  )
}

/** What somebody else does, by its name, as a test says it. */
export function useOthers(does: Record<string, () => void>) {
  const hear = useEffectEvent((what: string) => { does[what]?.() })
  useEffect(() => {
    const onEvent = (event: Event) => { hear((event as CustomEvent<string>).detail) }
    window.addEventListener('gallery-do', onEvent)
    return () => { window.removeEventListener('gallery-do', onEvent) }
  }, [])
}
