import { Button } from '../../parts/button.tsx'
import { few } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { issues as counted } from '../issues/words.tsx'
import type { LinkedRow } from './links.ts'
import type { Outline } from './outline.ts'
import { chainHead, chainNote, circleSaid } from './said.ts'

/** So many circles are told one by one. */
const FEW = 3

/** What holds up the most, in words, over the map. */
export function Note({ map, first, isWorking, isAll, opened, onAll, onBack, onFold }: {
  map: Outline
  /** With what the work can begin. */
  first: LinkedRow | undefined
  isWorking: boolean
  isAll: boolean
  opened: readonly string[]
  onAll: () => void
  onBack: () => void
  onFold: () => void
}) {
  const { chain, measure, cut, big, expanded, circles, begins, heldBy } = map
  const [most] = cut
  const [bigCount] = big
  const hasChain = chain.ids.length > 0
  const { short, rest, undated } = chainNote(map, first)
  const isWholeBig = isAll && bigCount !== undefined
  const hasExpanded = !isAll && opened.length > 0 && expanded > 0
  return (
    <section className="map-note" aria-label="What holds up the most" data-wide={most !== undefined || isWholeBig || undefined}>
      {hasChain && <h2><span className="map-note-line" aria-hidden="true" />{chainHead(chain, measure)}</h2>}
      {most !== undefined && <p>{`${most.toLocaleString('en-US')} issues hang together here. You see the longest chain, and two steps around it.`}</p>}
      {isWholeBig && (
        <p>{`All ${bigCount.toLocaleString('en-US')} issues drawn. Moving around can feel slower.`}</p>
      )}
      {!hasChain && circles.length > 0 && <h2>{begins ? 'No chain, only a circle' : 'Nothing here can begin'}</h2>}
      {short !== '' && (most === undefined || heldBy.length > 0) && <p>{short}{rest !== '' && <span className="map-note-rest"> {rest}</span>}</p>}
      {undated !== '' && <p>{undated}</p>}
      {circles.slice(0, FEW).map((circle) => <p key={circle[0]}><Words>{circleSaid(circle)}</Words></p>)}
      {circles.length > FEW && <p>{`And ${String(circles.length - FEW)} more circles.`}</p>}
      {most !== undefined && (
        <div className="map-note-all">
          <Button size="snug" isPending={isWorking} onPress={onAll}>Draw all of it</Button>
          <span>This can get slow.</span>
        </div>
      )}
      {isWholeBig && (
        <div className="map-note-all">
          <Button size="snug" isPending={isWorking} onPress={onBack}>Back to the longest chain</Button>
        </div>
      )}
      {hasExpanded && (
        <div className="map-note-fold">
          <span>{`${counted(expanded)} expanded from ${few(opened)}`}</span>
          <Button size="snug" isPending={isWorking} onPress={onFold}>Fold them again</Button>
        </div>
      )}
    </section>
  )
}
