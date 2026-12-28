import { useBasics, usePref } from '../../store/hooks.tsx'

// How far the first start has come. It is kept with the owner's choices, so it goes on where
// somebody stopped, in whichever window and after whichever start.

/** The step that is open, by its name. `over`: the last one was done, or left for later. */
export type HowFar = 'you' | 'team' | 'backup' | 'agent' | 'over'
const all: readonly unknown[] = ['you', 'team', 'backup', 'agent', 'over']
const isHowFar = (one: unknown): one is HowFar | '' => one === '' || all.includes(one)

/** `''`: nobody has begun it. */
export const useHowFar = () => usePref<HowFar | ''>('welcome.step', '', isHowFar)

/** Whether the window begins with the first start. Whoever has been through it is never led there
    again, also without a team: that was "Do this later", or the team is in the trash since. And
    who has a team and never began it, such as somebody who came from an older version, isn't. */
export function useIsStarting(): boolean {
  const [howFar] = useHowFar()
  const hasTeam = useBasics().teams.length > 0
  return howFar === '' ? !hasTeam : howFar !== 'over'
}
