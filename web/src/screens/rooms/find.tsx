import { RoomActions } from '../../parts/actions/lines.tsx'
import { useEffect, useRef, useState } from 'react'
import { Button, IconButton } from '../../parts/button.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { Words } from '../../parts/long-words.tsx'
import { useAnswer } from '../../store/hooks.tsx'
import { useWords } from '../shell/router.tsx'
import { ViewSearch } from '../issues/view-search.tsx'
import '../issues/issues.css'
import type { RoomId, SaidId } from './made-of.ts'
import { roomKey, saidKey } from './words.ts'

export interface Tools {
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
  const [findNow, setFindNow] = useWords('find')
  const [typed, type] = useState<string | null>(findNow === '1' ? '' : null)
  useEffect(() => {
    if (findNow === '1') { opener.current?.click(); setFindNow('') }
  }, [findNow, setFindNow])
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
        <Menu label="Room options" width={250} button={<IconButton data-action-button label="More" icon="more" />}>
          <RoomActions href={href(room)} search={() => { type('') }} mark={onMark} settled={onSettled} hides={hidesSettled} hide={onHide} off={off} />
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
