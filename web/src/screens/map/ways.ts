import { inOrder, type Tie } from './links.ts'

/** Where a box stands: its left upper corner. */
export interface Placed {
  id: string
  x: number
  y: number
  /** Which piece it belongs to. The one with the longest chain is 0. */
  piece: number
}

/** Piece by piece and column by column, as one reads the map: what can begin first, then what
    waits for it. */
const reading = (one: Placed, other: Placed) => one.piece - other.piece || one.x - other.x || one.y - other.y || inOrder(one.id, other.id)

/** Where an arrow leads from a box, or `null`. Right goes to what waits for it, left to what holds
    it up: along the longest chain if that goes there, else to the nearest one. Down and up go through all boxes, so that every one can be
    reached, also without a line to it. */
export function stepFrom(boxes: readonly Placed[], ties: readonly (Tie & { isChain?: boolean })[], id: string, key: string): string | null {
  const all = [...boxes].sort(reading)
  const at = all.findIndex((box) => box.id === id)
  const here = all[at]
  if (!here) return null
  const along = (end: 'from' | 'to') => {
    const its = ties.filter((tie) => tie[end === 'from' ? 'to' : 'from'] === id)
    const chain = its.find(({ isChain }) => isChain)
    if (chain) return chain[end]
    const ids = its.map((tie) => tie[end])
    return all.filter((box) => ids.includes(box.id) && box.id !== id).sort((one, other) => Math.abs(one.y - here.y) - Math.abs(other.y - here.y))[0]?.id ?? null
  }
  switch (key) {
    case 'ArrowRight': return along('to')
    case 'ArrowLeft': return along('from')
    case 'ArrowDown': return all[at + 1]?.id ?? null
    case 'ArrowUp': return all[at - 1]?.id ?? null
    case 'Home': return all[0]?.id ?? null
    case 'End': return all.at(-1)?.id ?? null
    default: return null
  }
}
