import { Button } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { Measure } from './chain.ts'
import type { LinkedRow } from './links.ts'
import type { Outline } from './outline.ts'
import { chainHead, chainNote, circleSaid } from './said.ts'

/** So many circles are told one by one. */
const FEW = 3

/** What holds up the most, in words, over the map. */
export function Note({ map, measure, first, isWorking, onAll }: { map: Outline; measure: Measure; first: LinkedRow | undefined; isWorking: boolean; onAll: () => void }) {
  const { chain, cut, circles } = map
  const [most] = cut
  const hasChain = chain.ids.length > 0
  return (
    <section className="map-note" aria-label="What holds up the most" data-wide={most !== undefined || undefined}>
      {hasChain && <h2><span className="map-note-line" aria-hidden="true" />{chainHead(chain, measure)}</h2>}
      {most !== undefined && <p>{`${most.toLocaleString('en-US')} issues hang together here. You see the longest chain, and two steps around it.`}</p>}
      {hasChain && most === undefined && <p>{chainNote(map, first)}</p>}
      {circles.length > 0 && !hasChain && <h2>Nothing here can begin</h2>}
      {circles.slice(0, FEW).map((circle) => <p key={circle[0]}><Words>{circleSaid(circle)}</Words></p>)}
      {circles.length > FEW && <p>{`And ${String(circles.length - FEW)} more circles.`}</p>}
      {most !== undefined && (
        <div className="map-note-all">
          <Button size="snug" isPending={isWorking} onPress={onAll}>Draw all of it</Button>
          <span>This can get slow.</span>
        </div>
      )}
    </section>
  )
}
