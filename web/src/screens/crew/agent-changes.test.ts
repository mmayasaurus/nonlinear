import { expect, test } from 'vitest'
import { agentChanges } from './agent-changes.ts'

const was = {
  id: 1, name: 'agent-a', family: 'Claude', portrait: 'sheep-white', strengths: 'Tricky logic',
  account: 'Claude, account 1', teams: ['TST', 'WEB'], on_shift: true, teams_in_trash: [],
}
const now = {
  name: 'agent-a', family: 'Claude', portrait: 'sheep-white', strengths: 'Tricky logic',
  account_label: 'Claude, account 1', teams: ['TST', 'WEB'],
}

test('nothing changed is nothing to ask for, whatever the order of its teams', () => {
  expect(agentChanges(was, now)).toEqual([])
  expect(agentChanges(was, { ...now, teams: ['WEB', 'TST'] })).toEqual([])
})

test('only what is different goes to the server, with what was seen before', () => {
  expect(agentChanges(was, { ...now, family: 'Codex', account_label: 'Codex', teams: [] })).toEqual([
    { field: 'family', from: 'Claude', to: 'Codex' },
    { field: 'account', from: 'Claude, account 1', to: 'Codex' },
    { field: 'teams', from: ['TST', 'WEB'], to: [] },
  ])
  expect(agentChanges({ ...was, portrait: null }, now)).toEqual([{ field: 'portrait', from: null, to: 'sheep-white' }])
})
