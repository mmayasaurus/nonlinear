import type { Change } from '../../wire/Change.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { NewCrew } from '../../wire/NewCrew.ts'

/** What the server has to be asked to change, so that an agent becomes what the form says. Only
    what is different, so that nothing is put back that somebody else changed meanwhile. */
export function agentChanges(was: CrewView, now: NewCrew): Change[] {
  const all: Change[] = [
    { field: 'name', from: was.name, to: now.name },
    { field: 'portrait', from: was.portrait, to: now.portrait },
    { field: 'family', from: was.family, to: now.family },
    { field: 'strengths', from: was.strengths, to: now.strengths },
    { field: 'account', from: was.account, to: now.account_label },
    { field: 'teams', from: was.teams, to: now.teams },
  ]
  // The order of its teams means nothing.
  const same = (value: Change['from']) => JSON.stringify(Array.isArray(value) ? value.map(String).sort() : value)
  return all.filter(({ from, to }) => same(from) !== same(to))
}
