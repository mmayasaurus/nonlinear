import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import { Leads, TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { Switch } from '../../parts/tick.tsx'
import { Title } from '../../parts/title.tsx'
import type { MadeOf, RoomId, RoomView } from './made-of.ts'
import type { RoomHere, RoomsProps, TalkProps } from './props.ts'
import { RoomTalk } from './talk.tsx'
import { useNow } from './use-now.ts'
import { groupsOf, isSettled, nowSaid, roomKey, talksOf, whoIsIn } from './words.ts'
import './rooms.css'

/** What came out of a room, for its right side. The words are those of the thing itself. */
export interface CameOut {
  made: MadeOf
  words: string
}

export interface RoomProps extends TalkProps {
  /** "Hide settled" is kept for each room. */
  onHideSettled: (hides: boolean) => void
  cameOut?: readonly CameOut[]
}

/** "Rooms": the list, and the room that is open. In a small window there is room for one of the
    two: the room, once somebody has chosen one. "Rooms" in the sidebar leads back to the list. */
export function Rooms({ list, room }: { list: RoomsProps; room: RoomProps | null }) {
  return (
    <div className="rooms-screen">
      <div className="rooms-inside" data-chosen={list.open !== null || undefined}>
        {(list.open === null || !room) && <header className="room-head rooms-title" data-alone={!room || undefined}><h1>Rooms</h1></header>}
        {room && <RoomHead {...room} mark={<RoomMark room={room.here.room} {...list} size={20} />} />}
        <div className="rooms-body">
          <RoomList {...list} />
          {room && <Room key={roomKey(room.here.room)} {...room} />}
        </div>
      </div>
    </div>
  )
}

/** One room without its list: the tab "Room" of a project. */
export function Room(props: RoomProps) {
  return (
    <div className="room">
      <RoomTalk {...props} />
      <Beside {...props} />
    </div>
  )
}

// ---------- The list ----------

const kindOf = (room: RoomId) => (room === 'everyone' ? 'everyone' : 'project' in room ? 'project' : 'issue' in room ? 'issue' : 'pair')

function RoomList(props: RoomsProps) {
  const { rooms, chatsHref } = props
  const of = (kind: ReturnType<typeof kindOf>) => rooms.filter(({ room }) => kindOf(room) === kind)
  const group = (title: string, some: readonly RoomView[]) =>
    some.length > 0 && (
      <section aria-label={title}>
        <h2><Words>{title}</Words></h2>
        <Lines some={some} {...props} />
      </section>
    )
  return (
    <nav className="rooms-list" aria-label="Rooms" data-place="rooms">
      <Lines some={of('everyone')} {...props} />
      {group('Projects', of('project'))}
      {group('Issues', of('issue'))}
      {group('Between two agents', of('pair'))}
      <RoomForIssue {...props} />
      <p className="rooms-foot">
        Rooms are for several. With one alone you talk in <TextLink look="words" href={chatsHref}>Chats</TextLink>.
      </p>
    </nav>
  )
}

function Lines({ some, ...props }: RoomsProps & { some: readonly RoomView[] }) {
  // Without a choice a large window shows the first room.
  const shown = props.open ?? props.rooms[0]?.room
  return (
    <ul>
      {some.map(({ room, name, new: fresh }) => {
        const key = roomKey(room)
        const isOpen = shown !== undefined && roomKey(shown) === key
        const count = isOpen ? 0 : fresh
        return (
          <li key={key} data-key={key}>
            <Leads href={props.hrefOf(room)} className="rooms-line" current={isOpen}>
              <RoomMark room={room} {...props} size={18} />
              <span className="rooms-name"><Title lines={1}>{name}</Title></span>
              {count > 0 && <span className="rooms-new">{count}<span className="unseen"> new</span></span>}
            </Leads>
          </li>
        )
      })}
    </ul>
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
        searchNote="Number or words"
        filter={false}
        onSearch={onSearch}
        nothing={found === null ? 'Searching…' : 'No issue has this number or these words.'}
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

function RoomHead({ here, mark, page, hidesSettled = false, onHideSettled, issue }: RoomProps & { mark: ReactNode }) {
  const { many, makers } = whoIsIn(here.room, here.agents)
  const id = typeof here.room === 'object' && 'issue' in here.room ? here.room.issue : undefined
  const known = id === undefined ? undefined : issue(id)
  return (
    <header className="room-head">
      <span className="room-head-mark">{mark}</span>
      <h1><Title lines={1}>{here.name}</Title></h1>
      <p>{many}{makers !== '' && <span className="room-makers">{makers}</span>}{!many.includes('you') && ', and you'}</p>
      {hasSettled(page) && <Switch label="Hide settled" isSelected={hidesSettled} onChange={onHideSettled} />}
      {id !== undefined && known && (
        <Button href={known.href} icon={<StatusMark kind={here.status ?? known.status} size={16} silent />}>{`Open ${id}`}</Button>
      )}
    </header>
  )
}

const hasSettled = (page: RoomProps['page']) => talksOf(page?.lines ?? []).some(isSettled)

/** Who is in the room, and what the room is for. */
function Beside({ here, page, cameOut = [], issue, madeHref }: RoomProps) {
  const now = useNow()
  const isPair = typeof here.room === 'object' && 'pair' in here.room
  const about = here.about === undefined ? undefined : issue(here.about)
  const isEmpty = page !== null && page.lines.length === 0
  return (
    <aside className="room-beside" aria-label="In this room">
      {groupsOf(here.room, here.agents).map(({ title, agents }) => (
        <section key={title}>
          <h2><Words>{title}</Words></h2>
          <ul className="room-people">
            {agents.map((agent) => {
              const { words, color } = nowSaid(agent, here.room, now)
              return (
                <li key={agent.id}>
                  <Portrait name={agent.name} face={agent.portrait} size={30} silent />
                  <span>
                    <strong><Words>{agent.name}</Words></strong> <small><Words>{agent.family}</Words></small>
                    <small className="room-person-now" data-loud={color === 'mut' ? undefined : true} style={{ color: `var(--${color})` }}><Words>{words}</Words></small>
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {about && (
        <section className="room-about">
          <h2>They talk about</h2>
          <Leads href={about.href} className="room-ties">
            <StatusMark kind={about.status} size={17} silent />
            <span><strong>{here.about}</strong><Title>{about.title}</Title></span>
          </Leads>
        </section>
      )}
      {isPair && <About title="Who can read this">You, at any time. Other agents can’t.</About>}
      {cameOut.length > 0 && (
        <section className="room-about">
          <h2>Came out of this room</h2>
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
      {hasSettled(page) && <About title="Settled">Nothing is left to do about it, so it is folded to one line. An answer opens it again.</About>}
      <WhatBelongs here={here} isEmpty={isEmpty} />
    </aside>
  )
}

function WhatBelongs({ here, isEmpty }: { here: RoomHere; isEmpty: boolean }) {
  if (here.room === 'everyone') return <About title="What belongs here">News that others need, and questions that anybody may answer. Talk about one issue goes into its own room.</About>
  if (!isEmpty || !('project' in here.room)) return null
  return <About title="What belongs here">{`News and questions about ${here.name}. What has to be done becomes an issue.`}</About>
}

function About({ title, children }: { title: string; children: string }) {
  return (
    <section className="room-about">
      <h2><Words>{title}</Words></h2>
      <p><Words>{children}</Words></p>
    </section>
  )
}
