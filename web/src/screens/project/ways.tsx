import { Ways, type Way } from '../planning/pieces.tsx'

export type PlanWay = 'overview' | 'goal' | 'orchestrator' | 'updates'
const everyWay: readonly Way<PlanWay>[] = [
  { id: 'overview', name: 'Overview', icon: 'stats' },
  { id: 'goal', name: 'Goal', icon: 'goal' },
  { id: 'orchestrator', name: 'Orchestrator', icon: 'comment' },
  { id: 'updates', name: 'Updates', icon: 'text' },
]

/** The views of a project's `Plan` that are there. The one that is open always is. */
export function PlanWays({ way, ways, onWay }: { way: PlanWay; ways: readonly PlanWay[]; onWay: (way: PlanWay) => void }) {
  return <Ways label="Ways to look at the plan" ways={everyWay.filter(({ id }) => id === way || ways.includes(id))} way={way} onWay={onWay} />
}
