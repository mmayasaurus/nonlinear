import { useEffect, useRef, useState } from 'react'
import { Button, IconButton } from '../../parts/button.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { Words } from '../../parts/long-words.tsx'
import { useAnswer } from '../../store/hooks.tsx'
import { copyLater } from '../copying.ts'
import { ViewSearch } from '../issues/view-search.tsx'
import '../issues/issues.css'
import type { RoomId, SaidId } from './made-of.ts'
import { roomKey, saidKey } from './words.ts'

interface Tools {
  room: RoomId
  href: (room: RoomId, post?: SaidId) => string
  onJump: (target: { key: string } | undefined) => void
  hidesSettled: boolean
  onSettled: (() => void) | undefined
  onMark?: (() => void) | undefined
  onHide?: (() => void) | undefined
  off: string | undefined
}

export function RoomTools({ room, href, onJump, onMark, onHide, hidesSettled, onSettled, off }: Tools) {
  const opener = useRef<HTMLButtonElement>(null)
  const [typed, type] = useState<string | null>(null)
  const [word, find] = useState('')
  const [at, choose] = useState(0)
  // Wait for a pause before looking through long conversations.
  useEffect(() => {
    const timer = setTimeout(() => { find(typed?.trim() ?? '') }, 180)
    return () => { clearTimeout(timer) }
  }, [typed])
  const query = word === typed?.trim() ? word : ''
  const { answer, problem } = useAnswer(query ? { window: { find_in_rooms: { room, text: query } } } : undefined, { parts: ['rooms', 'trash'] })
  const count = answer?.length ?? 0
  const index = count ? at % count : 0
  const hit = query && answer?.[index]
  const key = hit ? saidKey(hit[1]) : undefined
  useEffect(() => { onJump(key ? { key } : undefined) }, [key, onJump])
  const move = (delta: number) => { if (count) choose((index + count + delta) % count) }
  return (
    <div className="room-tools">
      <ViewSearch
        label="Search this room" opener={opener} typed={typed}
        onType={(to) => { type(to); choose(0) }}
        onClose={() => { type(null); requestAnimationFrame(() => { opener.current?.focus() }) }}
        onFirst={() => { move(1) }} onPrevious={() => { move(-1) }}
      >
        {typed?.trim() && <>
          <span role="status" title={problem}>{problem ? 'Search failed' : !query || !answer ? 'Searching…' : count ? `${String(index + 1)} of ${String(count)}${count === 500 ? '+' : ''}` : 'No matches'}</span>
          <span className="room-previous"><IconButton label="Previous match" icon="chevron" size={26} again isDisabled={count < 2} onPress={() => { move(-1) }} /></span>
          <span className="room-next"><IconButton label="Next match" icon="chevron" size={26} again isDisabled={count < 2} onPress={() => { move(1) }} /></span>
          <AllRooms text={typed.trim()} href={href} />
        </>}
      </ViewSearch>
      {typed === null && (
        <Menu label="Room options" width={250} button={<IconButton label="More" icon="more" />}>
          <MenuItem icon="search" onAction={() => { type('') }}>Search this room</MenuItem>
          <MenuItem icon="check" isDisabled={!onMark} off={off} onAction={() => { onMark?.() }}>Mark all as read</MenuItem>
          <MenuItem icon="away" isDisabled={!onSettled} onAction={() => { onSettled?.() }}>{hidesSettled ? 'Show resolved' : 'Hide resolved'}</MenuItem>
          <MenuRule />
          <MenuItem icon="link" onAction={() => { copyLater('The room link', Promise.resolve(href(room))) }}>Copy link to this room</MenuItem>
          {onHide && <MenuItem icon="close" off={off} onAction={onHide}>Hide from Rooms list</MenuItem>}
        </Menu>
      )}
    </div>
  )
}

function AllRooms({ text, href }: Pick<Tools, 'href'> & { text: string }) {
  const [open, setOpen] = useState(false)
  const by = { parts: ['rooms', 'names', 'trash'] } as const
  const rooms = useAnswer('rooms', by)
  const { answer, problem } = useAnswer(open && text ? { window: { find_in_rooms: { room: null, text } } } : undefined, by)
  const matches = new Map<string, { first: SaidId; count: number }>()
  for (const [room, post] of answer ?? []) {
    const id = roomKey(room)
    const found = matches.get(id)
    if (found) found.count++
    else matches.set(id, { first: post, count: 1 })
  }
  return (
    <Menu label="Search all rooms" width={300} onOpenChange={setOpen} button={<Button look="text" size="small">All rooms</Button>}
      nothing={problem ?? rooms.problem ?? (answer && rooms.answer ? 'No matches in Rooms.' : 'Searching…')}>
      {rooms.answer?.map(({ room, name }) => {
        const found = matches.get(roomKey(room))
        return found && <MenuItem key={roomKey(room)} text={name} href={href(room, found.first)} right={String(found.count)}><Words>{name}</Words></MenuItem>
      })}
    </Menu>
  )
}
