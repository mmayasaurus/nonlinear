import type { Change } from '../../wire/Change.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { NewCrew } from '../../wire/NewCrew.ts'

/** What the server has to be asked to change, so that an agent becomes what the form says. Only
    what is different, so that nothing is put back that somebody else changed meanwhile.
    `isEvery`: every team is chosen. For an agent whose only teams are in the trash that is a
    change, although no team shows before it and none after.
    `there`: the agent as it is by now. What is wanted as it was, but is another one there, goes
    along too: somebody else changed it, and the server asks which one stays. */
export function agentChanges(was: CrewView, now: NewCrew, isEvery = false, there = was): Change[] {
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
  const isFreed = isEvery && was.teams_in_trash.length > 0
  return all.filter(({ field, from, to }) =>
    same(from) !== same(to) || same(there[field as keyof CrewView]) !== same(to) || (field === 'teams' && isFreed))
}
