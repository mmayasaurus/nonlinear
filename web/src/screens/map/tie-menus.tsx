import { useMemo, useState, type RefObject } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { IconButton } from '../../parts/button.tsx'
import { Found } from '../../parts/found.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuSection } from '../../parts/menu.tsx'
import { finishes } from '../issues/flags.ts'
import { search } from '../issues/search.ts'
import { circleMade, type LinkedRow, type Tie } from './links.ts'
import { tieSaid } from './said.ts'

// The menus with which lines are drawn and taken away without a mouse. Their words are those of
// "Tie it to another issue" on the page of an issue.

interface Hung {
  anchor: RefObject<Element | null>
  returnTo: ReturnTo
  off: string | undefined
  onClose: () => void
}

export type How = 'blocks' | 'blocked_by'
const hows: readonly { how: How; name: string; note: string }[] = [
  { how: 'blocks', name: 'Blocks', note: 'The other one has to wait for this one.' },
  { how: 'blocked_by', name: 'Is blocked by', note: 'This one has to wait for the other one.' },
]

/** The lines of one box: a new one, or one to take away. */
export function LinesMenu({ id, ties, off, onHow, onUntie, onClose, ...hung }: Hung & {
  id: string
  /** Those that are drawn, on this box. */
  ties: readonly Tie[]
  onHow: (how: How) => void
  onUntie: (tie: Tie) => void
}) {
  return (
    <Menu label={`Lines of ${id}`} width={330} side="bottom start" isOpen {...hung} onOpenChange={(isOpen) => { if (!isOpen) onClose() }}>
      <MenuSection title={`${id}…`}>
        {hows.map(({ how, name, note }) => (
          <MenuItem key={how} note={note} off={off} onAction={() => { onHow(how) }}>{name}</MenuItem>
        ))}
      </MenuSection>
      {ties.length > 0 && (
        <MenuSection title="Take a line away">
          {ties.map((tie) => (
            <MenuItem key={`${tie.from} ${tie.to}`} icon="close" off={off} onAction={() => { onUntie(tie) }}>{tieSaid(tie)}</MenuItem>
          ))}
        </MenuSection>
      )}
    </Menu>
  )
}

/** What a press on a line opens. */
export function LineMenu({ tie, off, onUntie, onClose, ...hung }: Hung & { tie: Tie; onUntie: (tie: Tie) => void }) {
  return (
    <Menu label={tieSaid(tie)} width={230} side="bottom start" isOpen {...hung} onOpenChange={(isOpen) => { if (!isOpen) onClose() }}>
      <MenuSection title={tieSaid(tie)}>
        <MenuItem icon="close" off={off} onAction={() => { onUntie(tie) }}>Take it away</MenuItem>
      </MenuSection>
    </Menu>
  )
}

/** So many lines are drawn. Whoever looks for another one types more of it. */
const MOST = 50

/** Which issue it is. */
export function PickIssue({ title, all, except, back, refused, off, onPick, onClose, ...hung }: Hung & {
  /** "TST-14 is blocked by…" */
  title: string
  all: readonly LinkedRow[]
  except?: string | undefined
  back?: { name: string; go: () => void } | undefined
  /** Why this one can't be chosen. */
  refused: (id: string) => string | undefined
  onPick: (id: string) => void
}) {
  const [typed, setTyped] = useState('')
  const open = useMemo(() => all.filter(({ id, status_kind }) => id !== except && !finishes(status_kind)), [all, except])
  const hits = useMemo(() => search(open, typed), [open, typed])
  return (
    <Menu
      label={title}
      width={470}
      side="bottom start"
      isOpen
      {...hung}
      onOpenChange={(isOpen) => { if (!isOpen) onClose() }}
      head={
        <div className="map-pick-head">
          {back && <span className="map-pick-back"><IconButton icon="chevron" label={back.name} size={26} iconSize={14} onPress={back.go} /></span>}
          <strong><Words>{title}</Words></strong>
        </div>
      }
      search="Find an issue"
      searchNote={<span className="map-pick-note">Number or words</span>}
      onSearch={setTyped}
      filter={false}
      nothing="No unfinished issue has this number or these words."
      {...(hits.length > MOST && { foot: `${String(hits.length - MOST)} more match. Keep typing to narrow the list.` })}
    >
      {hits.slice(0, MOST).map((row) => (
        <MenuItem key={row.id} text={`${row.id} ${row.title}`} icon={<StatusMark kind={row.status_kind} size={17} />} off={off ?? refused(row.id)} onAction={() => { onPick(row.id) }}>
          <span className="map-pick-one">
            <span className="map-pick-id">{row.id}</span>
            <span><Found words={typed}>{row.title}</Found></span>
          </span>
        </MenuItem>
      ))}
    </Menu>
  )
}

/** Why this line can't be drawn, or nothing if it can. */
export function whyNot(all: readonly LinkedRow[], tie: Tie): string | undefined {
  if (all.some(({ id, blocked_by }) => id === tie.to && blocked_by.includes(tie.from))) return `${tieSaid(tie)} already.`
  return circleMade(all, tie) ?? undefined
}
