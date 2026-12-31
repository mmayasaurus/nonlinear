import { createContext, use, type ReactNode } from 'react'
import { Handle, Position, useViewportStore, type Node, type NodeProps } from '@xyflow/react'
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
import { HIGH, type Point } from './places.ts'
import { onward } from './sight.ts'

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
  /** That is the next one of the longest chain. */
  isBeforeStop: boolean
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
  /** "6 more" was pressed: goes to this step of the longest chain, from 1. */
  onStep: (step: number) => void
  /** Where the longest chain stands, step by step, and how wide a box is. */
  chain: readonly (Point & { id: string })[]
  wide: number
}
export const Around = createContext<AroundBoxes>({
  known: { teams: [], projects: [], labels: [], crew: [] }, onOpen: () => undefined, onMore: () => undefined, onLines: () => undefined, onStep: () => undefined, chain: [], wide: 0,
})

/** For React Flow: it would draw each box once to see where its lines begin. So this says it. */
export const handlesOf = (wide: number) => [
  { type: 'source' as const, position: Position.Right, x: 0, y: 0, width: wide, height: HIGH },
  { type: 'target' as const, position: Position.Left, x: 0, y: 0, width: wide, height: HIGH },
]

/** Whether "6 more" stands on this box, or instead of it, and how many come. */
function useOnward(step: number | null, isStop: boolean, isBeforeStop: boolean): { more: number; isInstead: boolean } {
  const { chain, wide } = use(Around)
  // One number, so that a box is only drawn anew if it changes and not with each move of the map.
  const more = useViewportStore(({ transform: [x, y, zoom], width, height }) => {
    const its = step === null ? null : onward(chain, wide, { x, y, zoom }, { width, height })
    if (!its) return 0
    // The box that somebody is at is always there itself.
    const isInstead = its.isInstead && !(its.last === step ? isBeforeStop : isStop)
    if (its.last === step) return isInstead ? 0 : its.more
    return isInstead && its.last + 1 === step ? -its.more : 0
  })
  return { more: Math.abs(more), isInstead: more < 0 }
}

/** One issue on the map. All of it is where a line can begin, and while one is drawn, all of it is
    where that can end. */
export function IssueBox({ data: { row, box, said, team, isInCircle, isStop, isBeforeStop } }: NodeProps<BoxNode>) {
  const { known, onOpen, onMore, onLines, onStep, chain } = use(Around)
  const goesOn = useOnward(box.step, isStop, isBeforeStop)
  const isStuck = row.flags.includes('stuck')
  let below: ReactNode = null
  if (box.isHidden) below = 'Not in this view'
  else if (isInCircle) below = <span className="map-box-circle"><StatusMark kind="stuck" size={14} silent /><span>Waits in a circle</span></span>
  else if (box.blockedByCircle) below = 'Blocked by circle'
  else if (box.canBegin) below = <span className="map-box-begin">Can begin</span>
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
        data-circle={isInCircle || undefined}
        data-hidden={box.isHidden || undefined}
        data-other={team !== null || undefined}
        data-instead={goesOn.isInstead || undefined}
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
      {/* Always there: without it React Flow would draw none of the lines that come here. */}
      <Handle type="target" position={Position.Left} isConnectableStart={false} className="map-land" data-instead={goesOn.isInstead || undefined} aria-hidden="true" />
      {!goesOn.isInstead && (
        <>
          {box.step !== null && <span className="map-step" aria-hidden="true">{box.step}</span>}
          {/* Whoever is on one of these buttons is at this issue, too: if it goes, the next one gets the focus. */}
          <span className="map-box-lines" data-key={row.id}>
            <IconButton icon="more" label={`Lines of ${row.id}`} size={26} excludeFromTabOrder={!isStop} onPress={() => { onLines(row.id) }} />
          </span>
        </>
      )}
      {goesOn.more > 0 && box.step !== null && (
        <Button
          className="map-onward"
          data-key={row.id}
          data-instead={goesOn.isInstead || undefined}
          aria-label={`${String(goesOn.more)} more of the longest chain, go on to ${chain[goesOn.isInstead ? box.step - 1 : box.step]?.id ?? ''}`}
          excludeFromTabOrder={!isStop}
          onPress={() => { onStep((box.step ?? 0) + (goesOn.isInstead ? 0 : 1)) }}
        >
          {goesOn.more} more
        </Button>
      )}
      {box.more > 0 && (
        <Button className="map-more" data-key={row.id} aria-label={`${String(box.more)} more that hang on ${row.id}, draw them`} excludeFromTabOrder={!isStop} onPress={() => { onMore(row.id) }}>
          {box.more} more
        </Button>
      )}
    </>
  )
}
