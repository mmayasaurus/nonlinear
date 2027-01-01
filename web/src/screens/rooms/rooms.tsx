import { LongList } from '../../parts/long-list.tsx'
import { Actions } from '../../parts/actions/actions.tsx'
import { RoomActions } from '../../parts/actions/lines.tsx'
import { use, useCallback, useMemo, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { textOf } from '../../parts/drafts.ts'
import { Popup } from '../../parts/popup.tsx'
import { Button, MayBeOff } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { matches, normalize } from '../../parts/find-words.ts'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Leads, TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { addQuoteToDraft, mayHoldPasswords } from '../../parts/side-tabs/code-quote.ts'
import type { SidebarQuotePayload } from '../../parts/side-tabs/code-tabs.tsx'
import { SecretQuoteDialog } from '../../parts/side-tabs/quote-tags.tsx'
import { SideLayout } from '../../parts/side-tabs/side-tabs.tsx'
import type { TalkSidebar } from '../../parts/side-tabs/talk-sidebar.ts'
import { SidebarToggle } from '../../parts/side-tabs/toggle.tsx'
import { Switch } from '../../parts/tick.tsx'
import { Title } from '../../parts/title.tsx'
import { Around } from '../shell/around.ts'
import type { MadeOf, RoomId, RoomView } from './made-of.ts'
import type { RoomHere, RoomsProps, TalkProps } from './props.ts'
import { readGiven, resolveGiven, takenAfter, whoCanBeNamed } from './naming.ts'
import { keepMessage, NAMES, WORDS } from './write.tsx'
import { RoomTalk } from './talk.tsx'
import { useNow } from './use-now.ts'
import { groupsOf, hasSettled, howMany, nowSaid, roomKey, whoIsIn } from './words.ts'
import './rooms.css'

/** What came out of a room, for its right side. The words are those of the thing itself. */
export interface CameOut {
  made: MadeOf
  words: string
}

export interface RoomProps extends TalkProps {
  controls?: RoomsProps['controls']
  tools?: ReactNode
  /** "Hide settled" is kept for each room. */
  onHideSettled?: (hides: boolean) => void
  cameOut?: readonly CameOut[]
  /** What one who is in the room is working on, by the number of the agent: a `WorkStrip` with this
      `onClose`. Nothing if nobody knows it. Without it no name at the right can be pressed. */
  agentWork?: (agent: number, onClose?: () => void) => ReactNode
  /** Tabbed sidebar beside the talk (Overview, Changes, Changed files, Files, Background tasks). */
  sidebar?: TalkSidebar | undefined
}

/** "Rooms": the list, and the room that is open. In a small window there is room for one of the
    two: the room, once somebody has chosen one. "Rooms" in the sidebar leads back to the list. */
export function Rooms({ list, room: given }: { list: RoomsProps; room: RoomProps | null }) {
  const [hasBoth, watch] = useSpaceForBoth()
  // What isn't on the screen isn't there at all: nobody has seen what is in it.
  const room = list.open !== null || hasBoth ? given : null
  // Without a choice a large window shows the first one.
  const open = list.open ?? (hasBoth && given ? given.here.room : null)
  return (
    <div ref={watch} className="rooms-screen">
      <div className="rooms-inside" data-chosen={list.open !== null || undefined}>
        {room ? <RoomHead key={roomKey(room.here.room)} {...room} list={hasBoth ? undefined : list} mark={<RoomMark room={room.here.room} {...list} size={20} />} /> : <header className="room-head"><h1>Rooms</h1></header>}
        <div className="rooms-body">
          <RoomList {...list} controls={room?.controls} open={open} />
          {room && <Room {...room} />}
        </div>
      </div>
    </div>
  )
}

/** The same width as in rooms.css. */
const BOTH = 900

/** Whether the list and a room have space beside each other. */
function useSpaceForBoth(): [boolean, (screen: HTMLElement | null) => (() => void) | undefined] {
  const [hasBoth, setBoth] = useState(false)
  const watch = useCallback((screen: HTMLElement | null) => {
    if (!screen) return
    const look = () => { setBoth(screen.clientWidth > BOTH) }
    // Before the first picture, so that nothing comes a moment later.
    look()
    const size = new ResizeObserver(look)
    size.observe(screen)
    return () => { size.disconnect() }
  }, [])
  return [hasBoth, watch]
}

/** One room without its list: the tab "Room" of a project. */
export function Room(props: RoomProps) {
  return <RoomOf key={props.sameRoom ?? roomKey(props.here.room)} {...props} />
}

function RoomOf(props: RoomProps) {
  const [agent, setAgent] = useState<number | null>(null)
  const [pendingSecret, setPendingSecret] = useState<SidebarQuotePayload | null>(null)
  // It goes if nobody chose it and the window gets too narrow for it, also while somebody writes.
  const room = useGoesAway<HTMLDivElement>()
  // It may come back, and nobody has asked for its work then.
  if (agent !== null && !props.here.agents.some(({ id }) => id === agent)) setAgent(null)
  const work = agent !== null ? props.agentWork?.(agent, () => { setAgent(null) }) : null
  /** Back at the name that was pressed, or at the first one if that agent is gone. */
  const toName = () => {
    const names = [...(room.current?.querySelectorAll<HTMLElement>('[data-person]') ?? [])]
    return names.find((one) => one.dataset['person'] === String(agent)) ?? names[0]
  }
  const { sidebar } = props
  if (!sidebar) {
    return (
      <div ref={room} className="room">
        <RoomTalk {...props} />
        {work ? <AtWork returnTo={toName}>{work}</AtWork> : <Beside {...props} onAgent={setAgent} toWork={() => room.current?.querySelector('.room-work button')} />}
      </div>
    )
  }

  const handleQuote = (payload: SidebarQuotePayload) => {
    if (mayHoldPasswords(payload.path, payload.code, payload.serverFlagged)) {
      setPendingSecret(payload)
    } else {
      addQuoteToDraft(props.writing, payload)
    }
  }

  const handleOpenQuote = (quote: { path: string; from: number; to: number; issue?: string | undefined; folder?: string | undefined }) => {
    const issue = quote.issue ?? sidebar.quoteIssue ?? (typeof props.here.room === 'object' && 'issue' in props.here.room ? props.here.room.issue : undefined)
    if (!issue) return
    sidebar.controller.open({
      kind: 'diff',
      issue,
      folder: quote.folder,
      path: quote.path,
      lines: quote.from > 0 ? { from: quote.from, to: quote.to } : undefined,
    })
  }

  const oneAgent = typeof props.here.room === 'object' && 'one' in props.here.room ? props.here.room.one : null
  const oneWork = oneAgent !== null ? props.agentWork?.(oneAgent, undefined) : null
  const defaultOverview = (
    <div className="stabs-overview">
      {oneWork ?? (work
        ? <AtWork returnTo={toName}>{work}</AtWork>
        : <Beside {...props} onAgent={setAgent} toWork={() => room.current?.querySelector('.room-work button')} />)}
    </div>
  )

  return (
    <div ref={room} className="room">
      <SideLayout
        controller={sidebar.controller}
        defaultWidth={sidebar.defaultWidth}
        isActiveSurface={sidebar.isActiveSurface}
        supportsTasks={sidebar.supportsTasks}
        availableFiles={sidebar.availableFiles}
        renderTab={(tab) => sidebar.renderTab(tab, {
          onQuote: handleQuote,
          onOpenOwnTab: (issue, folder, change) => {
            sidebar.controller.open({ kind: 'diff', issue, folder, path: change.path, was: change.was })
          },
          defaultOverview,
        })}
      >
        <RoomTalk {...props} onOpenQuote={handleOpenQuote} />
      </SideLayout>
      <SecretQuoteDialog
        filePath={pendingSecret?.path ?? null}
        company={sidebar.company}
        onCancel={() => { setPendingSecret(null) }}
        onConfirm={() => {
          if (pendingSecret) addQuoteToDraft(props.writing, pendingSecret)
          setPendingSecret(null)
        }}
      />
    </div>
  )
}

/** What one of them is working on, in the place of who is there. */
function AtWork({ returnTo, children }: { returnTo: ReturnTo; children: ReactNode }) {
  return <div ref={useGoesAway<HTMLDivElement>(returnTo)} className="room-work">{children}</div>
}

// ---------- The list ----------

const kindOf = (room: RoomId) => (room === 'everyone' ? 'everyone' : 'project' in room ? 'project' : 'issue' in room ? 'issue' : 'one' in room ? 'one' : 'pair')

function RoomList(props: RoomsProps) {
  const { filter, chatsHref } = props
  const query = normalize(filter?.name ?? '')
  const words = query.split(' ')
  const rooms = props.rooms.filter(({ name, new: count }) =>
    (!filter?.unread || count > 0) && (!query || matches(name, words)))
  const of = (kind: ReturnType<typeof kindOf>) => rooms.filter(({ room }) => kindOf(room) === kind)
  const group = (title: string, some: readonly RoomView[]) =>
    some.length > 0 && (
      <section aria-label={title}>
        <h2><Words>{title}</Words></h2>
        <Lines label={title} some={some} {...props} />
      </section>
    )
  return (
    <nav className="rooms-list" aria-label="Rooms" data-place="rooms">
      {filter && <div className="rooms-filter">
        <Field label="Find a room" hideLabel placeholder="Find a room" icon="search" look="medium" value={filter.name} onChange={filter.onName} />
        <Switch label="Unread only" isSelected={filter.unread} onChange={filter.onUnread} />
        {rooms.length === 0 && <p role="status">{query ? 'No matching rooms.' : 'No unread rooms.'}</p>}
      </div>}
      <Lines some={of('everyone')} {...props} />
      {group('Projects', of('project'))}
      {group('Issues', of('issue'))}
      {group('Direct messages', of('one'))}
      {group('Between two agents', of('pair'))}
      <RoomForIssue {...props} />
      {chatsHref && <p className="rooms-foot">
        Message agents here, together or individually. To chat with a model, open <TextLink look="words" href={chatsHref}>Chats</TextLink>.
      </p>}
    </nav>
  )
}

function Lines({ label = 'Rooms', some, ...props }: RoomsProps & { label?: string; some: readonly RoomView[] }) {
  return (
    <LongList label={label} rows={some} first={8} keep={(one) => one.new > 0}
      chosen={(one) => props.open !== null && roomKey(one.room) === roomKey(props.open)}>
      {(shown) => <ul>
        {shown.map(({ room, name, new: fresh }) => {
          const key = roomKey(room)
          const isOpen = props.open !== null && roomKey(props.open) === key
          const controls = isOpen ? props.controls : undefined
          const count = fresh
          return (
            <li key={key} data-key={key} data-actions>
              <Leads href={props.hrefOf(room)} className="rooms-line" current={isOpen}>
                <RoomMark room={room} {...props} size={18} />
                <span className="rooms-name"><Title lines={1}>{name}</Title></span>
                {count > 0 && <span className="rooms-new">{count}<span className="unseen"> new</span></span>}
              </Leads>
              <Actions name={name}><RoomActions href={props.hrefOf(room)} off={props.off}
                mark={controls?.onMark} settled={controls?.onSettled} hide={controls?.onHide} hides={controls?.hidesSettled} /></Actions>
            </li>
          )
        })}
      </ul>}
    </LongList>
  )
}

/** What stands before the name of a room. The name says the same. */
function RoomMark({ room, size, projectColor, statusOf, crew }: Pick<RoomsProps, 'projectColor' | 'statusOf' | 'crew'> & { room: RoomId; size: number }) {
  if (room === 'everyone') return <Icon name="rooms" size={size} {...(size > 18 && { color: 'mut' as const })} />
  if ('project' in room) return <ProjectMark color={projectColor(room.project)} size={size - 1} />
  if ('issue' in room) return <StatusMark kind={statusOf(room.issue) ?? 'progress'} size={size} silent />
  const two = 'pair' in room ? room.pair : [room.one]
  return (
    <span className="room-two">
      {two.map((id) => {
        const one = crew.find((agent) => agent.id === id)
        return <Portrait key={id} name={one?.name ?? '?'} face={one?.portrait} size={size > 18 ? 24 : 18} silent />
      })}
    </span>
  )
}

/** Brings the room of an issue into the list. The issue has it already: it is its comments. */
function RoomForIssue({ found, onSearch, onListRoom, off }: RoomsProps) {
  return (
    <div className="rooms-add">
      <Menu
        label="Room for an issue"
        width={360}
        side="bottom start"
        button={<Button icon="plus" off={off}>Room for an issue…</Button>}
        search="Find an issue"
        searchNote="Issue number or text"
        filter={false}
        onSearch={onSearch}
        nothing={found === null ? 'Searching…' : 'No issues match that number or text.'}
      >
        {(found ?? []).map(({ id, title, status_kind: kind, outside }) => (
          <MenuItem key={id} id={id} text={`${id} ${title}`} icon={<StatusMark kind={kind} size={17} silent />} right={outside ? <FromOutside /> : undefined} onAction={() => { onListRoom(id) }}>
            <Words>{`${id}, ${title}`}</Words>
          </MenuItem>
        ))}
      </Menu>
    </div>
  )
}

// ---------- The head and the right side ----------

function RoomHead({ here, mark, controls, page, hidesSettled = false, onHideSettled, issue, sidebar, tools, list }: RoomProps & { mark: ReactNode; list: RoomsProps | undefined }) {
  const { many, makers } = whoIsIn(here.room, here.agents)
  const hasAny = useHasSettled(page)
  const id = typeof here.room === 'object' && 'issue' in here.room ? here.room.issue : undefined
  const known = id === undefined ? undefined : issue(id)
  return (
    <header data-actions className="room-head">
      {list && <Popup label="Rooms" side="bottom start" width={300}
        button={<Button icon="rooms">Rooms <span className="room-next"><Icon name="chevron" size={12} /></span></Button>}>
        <div className="room-switch"><RoomList {...list} controls={controls} /></div>
      </Popup>}
      <span className="room-head-mark">{mark}</span>
      <h1><Title lines={1}>{here.name}</Title></h1>
      {use(Around)?.favorite}
      {list && sidebar ? (
        <div className="room-faces">
          <Button size="small" label={`Show who’s in this room, ${howMany(here.agents.length, 'agent')} and you`} onPress={() => { sidebar.controller.open({ kind: 'overview' }) }}>
            {here.agents.slice(0, 2).map((one) => <Portrait key={one.id} name={one.name} face={one.portrait} size={18} silent />)}
            {here.agents.length}
          </Button>
        </div>
      ) : <p>{many}{makers !== '' && <span className="room-makers">{makers}</span>}{here.agents.length > 0 && kindOf(here.room) !== 'pair' && ', and you'}</p>}
      {hasAny && onHideSettled && <Switch label="Hide resolved" isSelected={hidesSettled} onChange={onHideSettled} />}
      {id !== undefined && known && (
        <Button href={known.href} icon={<StatusMark kind={here.status ?? known.status} size={16} silent />}>{`Open ${id}`}</Button>
      )}
      {tools}
      {sidebar && (
        <SidebarToggle
          isOpen={sidebar.controller.state.open}
          runningCount={sidebar.runningCount}
          onToggle={() => { sidebar.controller.toggle() }}
        />
      )}
    </header>
  )
}

/** Worked out once for each page, and not for each letter that somebody writes. */
const useHasSettled = (page: RoomProps['page']) => useMemo(() => hasSettled(page?.lines ?? []), [page])

/** Who is in the room, and what the room is for. */
function Beside({ here, page, others, writing, saying, sidebar, cameOut = [], issue, madeHref, agentWork, onAgent, toWork }: RoomProps & { onAgent: (agent: number) => void; toWork: ReturnTo }) {
  const now = useNow()
  const hasAny = useHasSettled(page)
  const box = useGoesAway<HTMLElement>(toWork)
  const isPair = typeof here.room === 'object' && 'pair' in here.room
  const about = here.about === undefined ? undefined : issue(here.about)
  const can = whoCanBeNamed(here.room, here.agents, others)
  const isEmpty = page !== null && page.lines.length === 0
  return (
    <aside ref={box} className="room-beside" aria-label="In this room">
      {groupsOf(here.room, here.agents).map(({ title, agents }) => (
        <section key={title}>
          <h2><Words>{title}</Words></h2>
          <ul className="room-people">
            {agents.map((agent) => {
              const { words, color } = agent.doing ?? nowSaid(agent, here.room, now)
              const who = (
                <>
                  <Portrait name={agent.name} face={agent.portrait} size={30} silent />
                  <span>
                    <strong><Words>{agent.name}</Words></strong> <small><Words>{agent.family}</Words></small>
                    <small className="room-person-now" data-loud={color === 'mut' ? undefined : true} style={{ color: `var(--${color})` }}><Words>{words}</Words></small>
                    {agent.doing && agent.doing.questions > 0 && (
                      <small className="room-person-now">{howMany(agent.doing.questions, 'question')} for you</small>
                    )}
                  </span>
                </>
              )
              return (
                <li key={agent.id}>
                  {agentWork ? <MayBeOff className="room-person" data-person={agent.id} onPress={() => { onAgent(agent.id) }}>{who}</MayBeOff> : <div className="room-person">{who}</div>}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {typeof here.room === 'object' && 'issue' in here.room && (
        <section className="room-invite">
          <Menu label="Ask an agent to join" search="Find an agent" width={260}
            nothing="No other agents are available."
            foot="Choose an agent, then send your message to invite them."
            button={<Button icon="plus" isDisabled={saying.isSaving}>Ask an agent…</Button>}>
            {can.others.map((one) => (
              <MenuItem key={one.key} text={one.label} icon={<Portrait name={one.label} face={one.agent?.portrait} size={20} silent />}
                onAction={() => {
                  const all = [...can.special, ...can.here, ...can.others]
                  const text = textOf(writing, WORDS)
                  const given = resolveGiven(text, readGiven(textOf(writing, NAMES)), all)
                  const next = takenAfter({ text, given }, 0, 0, one, all)
                  keepMessage(writing, saying, next.text, next.given)
                  if (box.current?.closest('.stabs-layout[data-stacked]')) sidebar?.controller.toggle(false)
                  const field = box.current?.closest('.room')?.querySelector<HTMLTextAreaElement>('.room-write textarea')
                  requestAnimationFrame(() => { field?.focus(); field?.setSelectionRange(field.value.length, field.value.length) })
                }}>
                <Words>{one.label}</Words>
              </MenuItem>
            ))}
          </Menu>
        </section>
      )}
      {about && (
        <section className="room-about">
          <h2>They talk about</h2>
          <Leads href={about.href} className="room-ties">
            <StatusMark kind={about.status} size={17} silent />
            <span><strong>{here.about}</strong><Title>{about.title}</Title></span>
          </Leads>
        </section>
      )}
      {here.fields && Object.keys(here.fields).length > 0 && (
        <section className="room-about">
          <h2>Custom fields</h2>
          {Object.entries(here.fields).map(([id, field]) => (
            <p key={id}><strong><Words>{field.name}</Words></strong> <Words>{field.text}</Words></p>
          ))}
        </section>
      )}
      {isPair && <About title="Who can read this">You can read this anytime. Other agents can’t.</About>}
      {madeHref && cameOut.length > 0 && (
        <section className="room-about">
          <h2>Created here</h2>
          <ul className="room-came-out">
            {cameOut.map(({ made, words }) => (
              <li key={JSON.stringify(made)}>
                {'issue' in made ? <StatusMark kind={issue(made.issue)?.status ?? 'todo'} size={17} silent /> : <Icon name={'fact' in made ? 'brain' : 'seal'} size={17} color={'fact' in made ? 'mut' : 'check'} />}
                <TextLink href={madeHref(made)}><Words>{'issue' in made ? `${made.issue}, ${words}` : words}</Words></TextLink>
              </li>
            ))}
          </ul>
        </section>
      )}
      {hasAny && <About title="Resolved">Resolved conversations collapse to one line. A reply reopens them.</About>}
      <WhatBelongs here={here} isEmpty={isEmpty} />
    </aside>
  )
}

function WhatBelongs({ here, isEmpty }: { here: RoomHere; isEmpty: boolean }) {
  if (here.room === 'everyone') return <About title="What belongs here">Share updates or ask questions anyone can answer. Discuss individual issues in their own rooms.</About>
  if ('issue' in here.room) return <About title="This room">{`Messages here are also comments on ${here.room.issue}. Hiding this room keeps every comment on the issue.`}</About>
  if (!isEmpty || !('project' in here.room)) return null
  return <About title="What belongs here">{`Share updates and questions about ${here.name}. Create issues for work that needs to be done.`}</About>
}

function About({ title, children }: { title: string; children: string }) {
  return (
    <section className="room-about">
      <h2><Words>{title}</Words></h2>
      <p><Words>{children}</Words></p>
    </section>
  )
}
