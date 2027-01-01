import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Sending } from '../parts/drafts.ts'
import type { ReturnTo } from '../parts/hanging.ts'
import { LinksProvider, TextLink } from '../parts/link.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { AgentTalk, type TalkChange } from '../screens/crew/agent-talk.tsx'
import { SampleCrewContext } from './crew-context.tsx'
import { lineOrNext } from '../screens/crew/crew-page.tsx'
import { PausedBar, PauseNew } from '../screens/crew/pause.tsx'
import { StopAll } from '../screens/crew/stop-all.tsx'
import { TakeBack } from '../screens/crew/take-back.tsx'
import type { CrewLinks } from '../screens/crew/types.ts'
import { WhoIsThere } from '../screens/crew/who-is-there.tsx'
import { WorkStrip } from '../screens/crew/work-strip.tsx'
import type { Ms, PauseView, PauseWhat, StoppedView, TalkNumbers, TalkView } from '../screens/rooms/made-of.ts'
import { useLook } from '../theme/look.ts'
import type { AccountView } from '../wire/AccountView.ts'
import type { CrewView } from '../wire/CrewView.ts'
import { asked as askedLook } from './asked.ts'
import { accounts as someAccounts, retired as someRetired } from './crew-samples.ts'
import { madeUp, type MadeUp } from './made-up-store.ts'
import { Sent, useOthers, useSendings } from './rooms.tsx'
import { allBack, members as allMembers, nearly as oneNearly, pauses as somePauses, stopped as allStopped, talk as usualTalk, there as allThere } from './there-samples.ts'
import './rooms.css'
import './screens-waiting.css'

const asked = new URLSearchParams(window.location.search)
const AWAY = 'Unavailable while Nonlinear isn’t responding'
const say = (text: string) => { toast({ text }) }
const none: Sending = { isSaving: false, refused: undefined }

const links: CrewLinks = {
  issue: (id) => `#issue/${id}`, pull: ({ number }) => `https://example.com/pull/${String(number)}`, agent: (id) => `#who/${String(id)}`, questions: ({ name }) => `#waiting/${name}`, accounts: '#accounts',
}
const projects = [{ id: 1, name: 'Claims and status', color: 'prog' }, { id: 2, name: 'Phone app', color: 'rev' }]
const teams = [{ prefix: 'TST', name: 'Testing' }]
const [first] = someAccounts
const accounts: AccountView[] = [...someAccounts, ...(first ? [{ ...first, label: 'OpenAI, work', signed_in: asked.has('paid') ? 'paid_key' as const : 'plan' as const }] : [])]
/** Gives each agent the longest name that it can have. */
const long = (name: string) => (asked.has('long') ? `${name} ${'agent with many words '.repeat(5)}`.slice(0, 100).trim() : name)

/** "Who is there" and what belongs to it, with made-up agents: `gallery.html?only=there#who`, with
    the strip of one of them `#who/1`, `#talk` for "Talk between agents" and `#board` for the bar on
    a board. `&nearly`, `&paused`, `&stopped`, `&free`, `&retired`, `&paid`, `&empty` and `&long` say
    what there is, and `&away`, `&fails` and `&slow` how the server is. `&quiet` is an agent that has
    changed nothing. A test says what somebody else does with the event `gallery-do`. */
export function ThereGallery() {
  useLook(askedLook())
  const [store] = useState(madeUp)
  const [place, setPlace] = useState(() => window.location.hash.slice(1))
  useEffect(() => {
    const onGo = () => { setPlace(window.location.hash.slice(1)) }
    window.addEventListener('hashchange', onGo)
    return () => { window.removeEventListener('hashchange', onGo) }
  }, [])
  return (
    <LinksProvider openLink={(address) => { say(`This would open ${address}`) }} issue={() => undefined}>
      <div className="one-screen">
        <nav aria-label="Where the sidebar is">
          <TextLink href="/gallery.html">Back to the gallery</TextLink>
          <TextLink href="#who">Who is there</TextLink>
          <Sent store={store} />
        </nav>
        <main tabIndex={-1}><Now store={store} place={place} /></main>
      </div>
      <Toasts />
    </LinksProvider>
  )
}

type Open =
  | { what: 'pause'; start: PauseWhat; isFixed: boolean; returnTo?: ReturnTo }
  | { what: 'stop' }
  | { what: 'back'; crew: CrewView; since: Ms; returnTo: ReturnTo }

function Now({ store, place }: { store: MadeUp; place: string }) {
  const [there, setThere] = useState(() => ({ ...allThere, ...(asked.has('free') && { h: { ...allThere.h, shift: 'free' as const } }) }))
  const [members, setMembers] = useState(() => (asked.has('empty') ? [] : allMembers.map((one) => ({ ...one, crew: { ...one.crew, name: long(one.crew.name) } }))))
  const [pauses, setPauses] = useState<readonly PauseView[]>(asked.has('paused') ? somePauses : [])
  const [nearly, setNearly] = useState(asked.has('nearly') ? [oneNearly] : [])
  const [stopped, setStopped] = useState<StoppedView | null>(asked.has('stopped') ? allStopped : null)
  const [talk, setTalk] = useState<TalkView>(usualTalk)
  const [off, setOff] = useState(asked.has('away') ? AWAY : undefined)
  const [open, setOpen] = useState<Open | null>(null)
  const [looks, setLooks] = useState<{ ready?: true; trouble?: string }>({})
  const [list, setList] = useState(asked.has('quiet') ? { back: [], moved_on: [], cant: [], left: 0 } : allBack)
  const looking = useRef(0)
  const { all: sendings, send } = useSendings(store)
  const writing = store.useDrafts('crew')
  const crew = useMemo(() => members.map((one) => one.crew), [members])

  useOthers({
    'agent-rests': () => { setThere((now) => ({ ...now, a: { ...now.a, shift: { resting: { until: Date.now() + 3_600_000, holds: ['TST-14'] } }, used_up: '5 hours' } })) },
    'agent-comes-back': () => { setThere((now) => ({ ...now, f: { ...now.f, shift: { working: ['TST-33'] }, used_up: null } })) },
    'agent-gone': () => { setMembers((now) => now.filter((one) => one.crew.id !== 1)) },
    'pause-ends': () => { setPauses((now) => now.slice(1)) },
    'changes-more': () => { setList((now) => ({ ...now, back: now.back.slice(1) })) },
    'talk-changes': () => { setTalk((now) => ({ ...now, talk: 'more', numbers: { ...now.numbers, an_hour: 20, rounds: 6 } })) },
    away: () => { flushSync(() => { setOff(AWAY) }) },
    fails: () => { store.fail(true) },
    works: () => { store.fail(false) },
    holds: () => { store.hold(true) },
    answers: () => { store.hold(false) },
  })

  const close = () => {
    looking.current++
    setOpen(null)
  }
  const look = (one: CrewView, since: Ms) => {
    const id = ++looking.current
    setLooks({})
    store.ask(JSON.stringify({ look: one.name, since }), () => undefined).then(
      () => { if (looking.current === id) setLooks({ ready: true }) },
      (why: unknown) => { if (looking.current === id) setLooks({ trouble: why instanceof Error ? why.message : String(why) }) },
    )
  }
  const goOn = (one: PauseView) => {
    send(`go on ${String(one.id)}`, JSON.stringify({ go_on: one.id }), () => { setPauses((now) => now.filter(({ id }) => id !== one.id)) })
  }
  const pauseOn = (one: PauseView) => sendings[`go on ${String(one.id)}`] ?? none

  const dialogs = (
    <>
      {open?.what === 'pause' && (
        <PauseNew
          {...{ projects, teams, accounts, crew, off }}
          start={open.start}
          isFixed={open.isFixed}
          returnTo={open.returnTo}
          saving={sendings['pause'] ?? none}
          onClose={close}
          onPause={(what, until) => {
            send('pause', JSON.stringify({ pause: what, until }), () => {
              const name = what === 'all' ? 'Everybody' : 'project' in what ? (projects.find(({ id }) => id === what.project)?.name ?? '') : 'crew' in what ? (crew.find(({ id }) => id === what.crew)?.name ?? '') : 'team' in what ? what.team : what.account
              setPauses((now) => [...now.filter((one) => JSON.stringify(one.what) !== JSON.stringify(what)), { id: Date.now(), what, name, by: 'owner', at: Date.now(), until }])
              close()
            })
          }}
        />
      )}
      {open?.what === 'stop' && (
        <StopAll
          off={off}
          ends={crew.filter(({ id }) => [9, 3, 5].includes(id))}
          asks={crew.filter(({ id }) => [1, 2, 4].includes(id)).map((one) => ({ ...one, where: 'the Claude app' }))}
          saving={sendings['stop'] ?? none}
          onClose={close}
          onStop={(when) => { send('stop', JSON.stringify({ stop: when }), () => { setStopped({ ...allStopped, at: Date.now() }); close() }) }}
        />
      )}
      {open?.what === 'back' && (
        <TakeBack
          key={open.crew.id}
          crew={open.crew}
          since={open.since}
          all={looks.ready ? list : undefined}
          trouble={looks.trouble}
          off={off}
          returnTo={open.returnTo}
          saving={sendings['back'] ?? none}
          onSince={(since) => { setOpen({ ...open, since }); look(open.crew, since) }}
          onAgain={() => { look(open.crew, open.since) }}
          onClose={close}
          onTakeBack={(events) => { send('back', JSON.stringify({ take_back: events, since: open.since }), () => { close(); say(`${String(events.length)} changes were taken back`) }) }}
        />
      )}
    </>
  )

  if (place === 'talk') {
    const change = (to: TalkChange, then?: () => void) => {
      send('talk', JSON.stringify(to), () => {
        setTalk((now) => ('numbers' in to ? { ...now, numbers: { ...now.numbers, ...to.numbers } } : 'talk' in to ? { ...now, talk: to.talk, numbers: { ...now.numbers, ...steps[to.talk] } } : { ...now, everybody: to.everybody }))
        then?.()
      })
    }
    return <AgentTalk view={asked.has('quiet') ? { ...talk, heard: [] } : talk} crew={crew} backHref="#who" writing={writing} saving={sendings['talk'] ?? none} off={off} onChange={change} />
  }
  if (place === 'board') {
    const pause = pauses.find(({ what }) => typeof what === 'object' && 'project' in what) ?? null
    return (
      <div className="crew-screen">
        <h1 className="unseen">The board of a project</h1>
        <PausedBar
          pause={pause}
          goingOn={pause ? pauseOn(pause) : none}
          off={off}
          onAnother={() => { setOpen({ what: 'pause', start: { project: 1 }, isFixed: true }) }}
          onGoOn={() => { if (pause) goOn(pause) }}
        />
        {dialogs}
      </div>
    )
  }
  const chosen = members.find((one) => `who/${String(one.crew.id)}` === place)
  return (
    <>
      <WhoIsThere
        contextSettings={<SampleCrewContext />}
        {...{ members, accounts, links, writing, off, projects, teams, pauses, nearly, stopped }}
        there={Object.values(there).map((one) => ({ ...one, name: long(one.name) }))}
        retired={asked.has('retired') ? someRetired : []}
        chosen={chosen?.crew.id ?? null}
        beside={chosen && <WorkStrip member={chosen} links={links} onClose={() => { window.location.hash = 'who' }} />}
        onAdd={() => { say('This would open “Add an agent”') }}
        onChange={() => { say('This would open the form') }}
        onShowSignOn={() => { say('This would show how to sign on') }}
        onRetire={() => { say('This would ask first') }}
        onBringBack={() => { say('This would bring it back') }}
        goingOn={Object.fromEntries(pauses.map((one) => [one.id, pauseOn(one)]))}
        onGoOn={goOn}
        onPause={(one) => { setOpen({ what: 'pause', start: one ? { crew: one.id } : 'all', isFixed: false, ...(one && { returnTo: lineOrNext(one.id) }) }) }}
        onTakeBack={(one) => {
          const at = Math.floor(Date.now() / 60_000) * 60_000 - 3_600_000
          setOpen({ what: 'back', crew: one, since: at, returnTo: lineOrNext(one.id) })
          look(one, at)
        }}
        onStop={() => { setOpen({ what: 'stop' }) }}
        onTakeOver={(one) => { say(`This would ask before ${one.has.issue} goes to somebody else`) }}
        onGive={(issues) => { say(`This would open who gets ${issues.join(', ')}`) }}
        onLeave={(one) => { setNearly((now) => now.filter((other) => other !== one)) }}
        talk={talk.talk}
        talkHref="#talk"
        onStartAgain={(one) => {
          send(`start ${String(one.id)}`, JSON.stringify({ start: one.name }), () => { setStopped((now) => now && { ...now, agents: now.agents.map((agent) => (agent.crew === one.id ? { ...agent, how: 'idle' } : agent)) }) })
        }}
        startingAgain={Object.fromEntries(crew.map(({ id }) => [id, sendings[`start ${String(id)}`] ?? none]))}
        onLetGoOn={() => { send('let go on', JSON.stringify('let_go_on'), () => { setStopped(null) }) }}
      />
      {dialogs}
    </>
  )
}

const steps: Record<TalkView['talk'], Partial<TalkNumbers>> = {
  off: {}, little: { an_hour: 6, rounds: 3 }, more: { an_hour: 20, rounds: 6 }, free: { an_hour: null, rounds: null },
}
