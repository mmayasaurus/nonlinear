import { Words } from '../../parts/long-words.tsx'
import type { ChatPlace } from '../../wire/ChatPlace.ts'
import type { RunsAt } from './not-in-wire.ts'
import { FREE, JUST_TALKS, whereItRuns, WITHOUT_TOOLS } from './words.ts'

interface WhereProps {
  place: ChatPlace
  runs?: RunsAt | undefined
  /** Says what the model can do, too: for the line under the text box. */
  talks?: boolean
  /** Something else instead of that. */
  does?: string | undefined
}

/** Where the words go and what that costs, always in sight. */
export function Where({ place, runs, talks = false, does }: WhereProps) {
  const { runs: at, costs, isMoney } = whereItRuns(place, runs)
  // One sentence for both where it costs nothing: what is on this Mac, and only talks.
  const isFree = talks && costs === FREE && does === undefined
  if (isFree) return <div><strong><Words>{at ?? ''}</Words></strong> Just talks, and costs nothing.</div>
  return (
    <div>
      {at !== undefined && <strong><Words>{at}</Words></strong>} {talks && <>{does ?? ('account' in place ? WITHOUT_TOOLS : JUST_TALKS)} </>}
      {costs !== '' && <span className={isMoney ? 'costs-money' : undefined}>{costs}</span>}
    </div>
  )
}
