import { useState } from 'react'
import { useBasics, usePref } from '../../store/hooks.tsx'
import { asKept } from '../../store/ops.ts'
import type { Store } from '../../store/store.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'

// How far the first start has come. It is kept with the owner's choices, so it goes on where
// somebody stopped, in whichever window and after whichever start.

/** The step that is open, by its name. `over`: the last one was done, or left for later. The core
    knows the names too: `is_being_set_up` in `inbox.rs`. */
export type HowFar = 'you' | 'team' | 'backup' | 'accounts' | 'agent' | 'over'
const all: readonly unknown[] = ['you', 'team', 'backup', 'accounts', 'agent', 'over']
const isHowFar = (one: JsonValue): one is HowFar | '' => one === '' || all.includes(one)

const STEP = 'welcome.step'
/** `''`: nobody has begun it. */
const useKeptStep = () => usePref<HowFar | ''>(STEP, '', isHowFar)[0]

/** The step that is open. Whoever hasn't begun is at the first one. */
export const useHowFar = (): HowFar => useKeptStep() || 'you'

/** Goes from one step to the next, and says whether it did. If another window has gone on since,
    nothing happens: an answer that comes late never leads back. */
export function goOn(store: Store, from: HowFar, to: HowFar): boolean {
  if ((asKept<HowFar | ''>(store.pref(STEP), '', isHowFar) || 'you') !== from) return false
  store.setPref(STEP, to)
  return true
}

export type Left = 'team' | 'backup' | 'accounts' | 'agent'
export const laterOf = (step: Left) => `welcome.later.${step}`

export function leaveForLater(store: Store, step: Left) {
  store.setPref(laterOf(step), true)
}

/** Which steps were left for later. A team that is there is no thing for later any more. */
export function useLeft(): readonly Left[] {
  const [team] = usePref<boolean>(laterOf('team'), false)
  const [backup] = usePref<boolean>(laterOf('backup'), false)
  const [accounts] = usePref<boolean>(laterOf('accounts'), false)
  const [agent] = usePref<boolean>(laterOf('agent'), false)
  const { teams, crew } = useBasics()
  const left: Left[] = []
  if (team && teams.length === 0) left.push('team')
  if (backup) left.push('backup')
  if (accounts) left.push('accounts')
  if (agent && crew.length === 0) left.push('agent')
  return left
}

/** Whether the window begins with the first start. Whoever has been through it is never led there
    again, also without a team: that was "Do this later", or the team is in the trash since. And
    who has a team and never began it, such as somebody who came from an older version, isn't. Nor
    is somebody whose last team goes into the trash while this window is open: the way back from
    that, and the way to another team, are in the window itself. */
export function useIsStarting(): boolean {
  const howFar = useKeptStep()
  const hasTeam = useBasics().teams.length > 0
  const [hadTeam, setHadTeam] = useState(hasTeam)
  if (hasTeam && !hadTeam) setHadTeam(true)
  return howFar === '' ? !hadTeam : howFar !== 'over'
}
