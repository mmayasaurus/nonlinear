import { createContext, use, type ReactNode } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { Button } from 'react-aria-components/Button'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { IconButton } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Title } from '../../parts/title.tsx'
import type { Known } from '../issues/view.ts'
import { Face, statusOf } from '../issues/words.tsx'
import type { LinkedRow } from './links.ts'
import type { Box } from './outline.ts'
import { HIGH, WIDE } from './places.ts'

export type BoxNode = Node<{
  row: LinkedRow
  box: Box
  /** What VoiceOver says of it. */
  said: string
  /** Its team by name, if it is another one than that of most issues here. */
  team: string | null
  isInCircle: boolean
  /** The one box that Tab comes to. */
  isStop: boolean
}, 'issue'>

/** What all boxes have in common. It comes to them past React Flow, so that a box is only drawn
    anew if something of its own changed. */
export interface AroundBoxes {
  known: Known
  onOpen: (id: string) => void
  /** "31 more" was pressed. */
  onMore: (id: string) => void
  /** Opens the menu with its lines. */
  onLines: (id: string) => void
}
export const Around = createContext<AroundBoxes>({ known: { teams: [], projects: [], labels: [], crew: [] }, onOpen: () => undefined, onMore: () => undefined, onLines: () => undefined })

/** For React Flow: it would draw each box once to see where its lines begin. So this says it. */
export const handles = [
  { type: 'source' as const, position: Position.Right, x: 0, y: 0, width: WIDE, height: HIGH },
  { type: 'target' as const, position: Position.Left, x: 0, y: 0, width: WIDE, height: HIGH },
]

/** One issue on the map. All of it is where a line can begin, and while one is drawn, all of it is
    where that can end. */
export function IssueBox({ data: { row, box, said, team, isInCircle, isStop } }: NodeProps<BoxNode>) {
  const { known, onOpen, onMore, onLines } = use(Around)
  const isStuck = row.flags.includes('stuck')
  let below: ReactNode = null
  if (box.isHidden) below = 'Not in this view'
  else if (isInCircle) below = 'Waits in a circle'
  else if (team !== null) below = <><Icon name="folder" size={14} /><span><Words>{`Team ${team}`}</Words></span></>
  const tab = isStop ? 0 : -1
  return (
    <>
      <Handle
        type="source"
        position={Position.Right}
        className="map-box"
        role="link"
        tabIndex={tab}
        data-key={row.id}
        data-issue={row.id}
        data-chain={box.step !== null || undefined}
        data-hidden={box.isHidden || undefined}
        data-other={team !== null || undefined}
        onClick={() => {
          onOpen(row.id)
        }}
      >
        {/* It says more than what can be seen, so it is there in its place. */}
        <span className="unseen"><Words>{said}</Words></span>
        <span className="map-box-top" aria-hidden="true">
          <StatusMark kind={isStuck ? 'stuck' : row.status_kind} name={statusOf(row, known)} size={15} silent />
          {row.id}
          {row.claim && <span className="map-box-who"><Face name={row.claim.crew} known={known} size={20} /></span>}
        </span>
        <span className="map-box-title" aria-hidden="true"><Title lines={below === null ? 3 : 2}>{row.title}</Title></span>
        {below !== null && <span className="map-box-below" aria-hidden="true">{below}</span>}
      </Handle>
      <Handle type="target" position={Position.Left} isConnectableStart={false} className="map-land" aria-hidden="true" />
      {box.step !== null && <span className="map-step" aria-hidden="true">{box.step}</span>}
      <span className="map-box-lines">
        <IconButton icon="more" label={`Lines of ${row.id}`} size={26} excludeFromTabOrder={!isStop} onPress={() => { onLines(row.id) }} />
      </span>
      {box.more > 0 && (
        <Button className="map-more" aria-label={`${String(box.more)} more that hang on ${row.id}, draw them`} excludeFromTabOrder={!isStop} onPress={() => { onMore(row.id) }}>
          {box.more} more
        </Button>
      )}
    </>
  )
}
