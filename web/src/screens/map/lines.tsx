import { BaseEdge, type ConnectionLineComponentProps, type Edge, type EdgeProps } from '@xyflow/react'
import { HEAD, pathOf } from './path.ts'
import { HIGH, type Point } from './places.ts'

export type LineEdge = Edge<{
  isChain: boolean
  /** One of its two issues isn't in this view. */
  isHidden: boolean
  /** Its menu is open. */
  isPicked: boolean
  /** Where it passes other columns. */
  by: readonly Point[]
  /** How far from the middle of the box it arrives. */
  end: number
  /** How wide the boxes are. */
  wide: number
}, 'line'>

export function Line({ sourceX, sourceY, targetX, targetY: middle, data }: EdgeProps<LineEdge>) {
  const targetY = middle + (data?.end ?? 0)
  const look = data?.isPicked ? 'picked' : data?.isChain ? 'chain' : data?.isHidden ? 'hidden' : 'usual'
  return (
    <g className="map-line" data-look={look} data-takes-press>
      <BaseEdge path={pathOf({ x: sourceX, y: sourceY }, { x: targetX, y: targetY }, data?.wide ?? 0, data?.by)} interactionWidth={24} />
      <Head x={targetX} y={targetY} />
    </g>
  )
}

/** While somebody draws it: from the box to the pointer. */
export function LineDrawn({ fromNode, toX, toY, toNode }: ConnectionLineComponentProps) {
  const { x, y } = fromNode.internals.positionAbsolute
  const wide = fromNode.width ?? 0
  const from = { x: x + wide, y: y + HIGH / 2 }
  const end = toNode ? { x: toNode.internals.positionAbsolute.x, y: toNode.internals.positionAbsolute.y + HIGH / 2 } : { x: toX, y: toY }
  return (
    <g className="map-line" data-look="picked">
      <path className="react-flow__edge-path" d={pathOf(from, end, wide)} />
      <Head {...end} />
    </g>
  )
}

function Head({ x, y }: Point) {
  return <path className="map-head" d={`M${String(x - HEAD)} ${String(y - 6)}l${String(HEAD)} 6-${String(HEAD)} 6z`} />
}
