import { expect, test } from 'vitest'
import type { Draft } from '../../parts/drafts.ts'
import { agentDraft, agentOfDraft, asItWas, firstAccount, isWritingAbout, kindOfPart, NO_ACCOUNT, shownOf, standsAs, toSend, WRITTEN } from './agent-draft.ts'
import type { AccountView } from '../../wire/AccountView.ts'

const account = (label: string, some: Partial<AccountView> = {}): AccountView => ({
  id: null, label, program: 'claude', family: 'Claude', signed_in: 'plan', installed: true, version: '2.1.354', own_folder: false, own_key: false,
  guide: null, at_work: [], held: null, sign_out_warning: null, ...some,
})
const paid = account('Codex', { program: 'codex', family: 'Codex', signed_in: 'paid_key' })
const out = account('Gemini', { program: 'antigravity', family: 'Gemini', signed_in: 'no' })
const plan = account('Claude, account 1')
const ownKey = account('GLM', { family: 'GLM', signed_in: 'no', own_key: true })
const was = {
  id: 3, name: 'agent-c', family: 'Codex', portrait: 'skein-red', strengths: 'Reviewing', account: 'Codex', teams: ['TST'], teams_in_trash: [], on_shift: true,
}
const faces = ['skein-red', 'spool-green', 'sheep-brown']
const drafts = (all: Record<string, string>): Record<string, Draft> =>
  Object.fromEntries(Object.entries(all).map(([name, text]) => [name, { from: '', text }]))

test('the first choice is an account that costs nothing more: a plan, or a key from a plan', () => {
  expect(firstAccount([paid, out, plan, ownKey])?.label).toBe('Claude, account 1')
  expect(firstAccount([paid, ownKey])?.label).toBe('GLM')
  // One that costs money with each request, or can't start, is never chosen for anybody.
  expect(firstAccount([paid, out])).toBeUndefined()
  expect(firstAccount([account('Claude', { installed: false }), account('Codex', { signed_in: { unknown: 'It didn’t answer.' } })])).toBeUndefined()
})

test('a draft says which agent it is about, and a new one has no number', () => {
  expect(agentDraft(undefined, 'name')).toBe('new name')
  expect(agentDraft(3, 'strengths')).toBe('agent 3 strengths')
  expect(agentOfDraft('agent 3 strengths')).toEqual({ id: 3, part: 'strengths' })
  expect(agentOfDraft('new name')).toEqual({ id: undefined, part: 'name' })
  expect(agentOfDraft('answer 12')).toBeUndefined()
  expect(isWritingAbout(drafts({ 'agent 3 name': 'agent-k' }), 3)).toBe(true)
  expect(isWritingAbout(drafts({ 'agent 3 name': 'agent-k' }), undefined)).toBe(false)
})

test('a new agent begins with a free face and an account with a plan, and with none if there is no such account', () => {
  expect(shownOf({}, undefined, { faces, accounts: [paid, plan] })).toEqual({
    name: '', strengths: '', face: 'skein-red', account: 'Claude, account 1', isLimited: false, only: [],
  })
  expect(shownOf({}, undefined, { faces: [], accounts: [paid] })).toMatchObject({ face: null, account: null })
})

test('what was written and chosen comes back, and a face that somebody took meanwhile does not', () => {
  const kept = drafts({ 'new name': 'agent-k', 'new strengths': 'Quiet work', 'new portrait': 'sheep-brown', 'new account': 'Codex', 'new teams': 'only TST WEB' })
  expect(shownOf(kept, undefined, { faces, accounts: [plan, paid] })).toEqual({
    name: 'agent-k', strengths: 'Quiet work', face: 'sheep-brown', account: 'Codex', isLimited: true, only: ['TST', 'WEB'],
  })
  expect(shownOf(kept, undefined, { faces: ['spool-green'], accounts: [plan, paid] }).face).toBe('spool-green')
  expect(shownOf(drafts({ 'new teams': 'only' }), undefined, { faces, accounts: [] })).toMatchObject({ isLimited: true, only: [] })
  expect(shownOf(drafts({ 'new account': NO_ACCOUNT }), undefined, { faces, accounts: [plan] }).account).toBe(NO_ACCOUNT)
})

test('an agent that is changed shows what it is, and “No account yet” if it has none', () => {
  expect(shownOf({}, was, { faces, accounts: [plan, paid] })).toEqual({
    name: 'agent-c', strengths: 'Reviewing', face: 'skein-red', account: 'Codex', isLimited: true, only: ['TST'],
  })
  expect(shownOf({}, { ...was, account: null, teams: [] }, { faces, accounts: [plan] })).toMatchObject({ account: NO_ACCOUNT, isLimited: false })
})

test('a new agent is sent as it is shown, and is of the family of its account', () => {
  const shown = { name: ' agent-k ', strengths: ' Quiet work ', face: 'sheep-brown', account: 'Codex', isLimited: true, only: ['TST'] }
  expect(toSend(shown, undefined, [plan, paid])).toEqual({
    agent: { name: 'agent-k', family: 'Codex', portrait: 'sheep-brown', strengths: 'Quiet work', account_label: 'Codex', teams: ['TST'] },
    changes: null,
  })
  // Without an account nobody knows the family. The server has to say what it is then.
  expect(toSend({ ...shown, account: NO_ACCOUNT, isLimited: false }, undefined, [plan]).agent).toMatchObject({ family: '', account_label: null, teams: [] })
})

test('a change asks only for what is different from what the form began with', () => {
  const shown = shownOf(drafts({ 'agent 3 name': 'agent-k' }), was, { faces, accounts: [plan, paid] })
  expect(toSend(shown, was, [plan, paid]).changes).toEqual([{ field: 'name', from: 'agent-c', to: 'agent-k' }])
  // Somebody else gave it other strengths meanwhile. The form still has those it began with, and doesn't send them.
  expect(toSend(shown, was, [plan, paid]).changes).not.toContainEqual(expect.objectContaining({ field: 'strengths' }))
})

test('the family follows the account only when the account was changed here', () => {
  // Its family isn't that of its account: the owner set it so. Other words leave it alone.
  const odd = { ...was, family: 'GPT' }
  const same = shownOf(drafts({ 'agent 3 strengths': 'More' }), odd, { faces, accounts: [plan, paid] })
  expect(toSend(same, odd, [plan, paid]).changes).toEqual([{ field: 'strengths', from: 'Reviewing', to: 'More' }])
  const moved = shownOf(drafts({ 'agent 3 account': 'Claude, account 1' }), odd, { faces, accounts: [plan, paid] })
  expect(toSend(moved, odd, [plan, paid]).changes).toEqual([
    { field: 'family', from: 'GPT', to: 'Claude' },
    { field: 'account', from: 'Codex', to: 'Claude, account 1' },
  ])
  // An account can be taken away again. What it is stays.
  const none = shownOf(drafts({ 'agent 3 account': NO_ACCOUNT }), odd, { faces, accounts: [plan, paid] })
  expect(toSend(none, odd, [plan, paid]).changes).toEqual([{ field: 'account', from: 'Codex', to: null }])
})

test('an agent whose only team is in the trash is no agent of every team', () => {
  const gone = { ...was, teams: [], teams_in_trash: ['OLD'] }
  const form = { faces, accounts: [plan, paid] }
  expect(shownOf({}, gone, form)).toMatchObject({ isLimited: true, only: [] })
  // Other words leave its teams alone. The server would take no team at all as every team.
  const words = shownOf(drafts({ 'agent 3 strengths': 'More' }), gone, form)
  expect(toSend(words, gone, form.accounts).changes).toEqual([{ field: 'strengths', from: 'Reviewing', to: 'More' }])
  // Every team is something to choose then, although the list that shows is as empty as before.
  const every = shownOf(drafts({ 'agent 3 teams': 'every' }), gone, form)
  expect(toSend(every, gone, form.accounts).changes).toEqual([{ field: 'teams', from: [], to: [] }])
  const one = shownOf(drafts({ 'agent 3 teams': 'only TST' }), gone, form)
  expect(toSend(one, gone, form.accounts).changes).toEqual([{ field: 'teams', from: [], to: ['TST'] }])
  // One that shows is enough to be limited, and "every team" is a change from there too.
  const both = { ...gone, teams: ['TST'] }
  expect(toSend(shownOf({}, both, form), both, form.accounts).changes).toEqual([])
})

test('each thing goes over what stood in its own field when it was begun, and nothing else goes back', () => {
  // Somebody began with the strengths, and long after that with the name.
  const kept = { 'agent 3 strengths': { from: 'Before', text: 'Mine' }, 'agent 3 name': { from: 'agent-c', text: 'agent-k' } }
  const now = { ...was, name: 'agent-x', strengths: 'Theirs', account: 'GLM' }
  expect(asItWas(kept, now)).toEqual({ ...now, name: 'agent-c', strengths: 'Before' })
  const shown = shownOf(kept, asItWas(kept, now), { faces, accounts: [plan, paid] })
  expect(toSend(shown, asItWas(kept, now), [plan, paid]).changes).toEqual([
    { field: 'name', from: 'agent-c', to: 'agent-k' }, { field: 'strengths', from: 'Before', to: 'Mine' },
  ])
  // What nobody touched is as it is now.
  expect(shown.account).toBe('GLM')
  expect(asItWas({}, now)).toEqual(now)
  // The words about another agent say nothing here.
  expect(asItWas({ 'agent 4 name': { from: 'agent-d', text: 'x' } }, now)).toEqual(now)
})

test('what is written as it was goes along too, if it is another one by now: then the server asks', () => {
  // Codex, then somebody else took Claude, and Codex was chosen again.
  const kept = { 'agent 3 account': { from: 'Codex', text: 'Codex' }, 'agent 3 name': { from: 'agent-c', text: 'agent-c' } }
  const now = { ...was, account: 'Claude, account 1', family: 'Claude' }
  const base = asItWas(kept, now)
  const shown = shownOf(kept, base, { faces, accounts: [plan, paid] })
  expect(toSend(shown, base, [plan, paid], now).changes).toEqual([{ field: 'account', from: 'Codex', to: 'Codex' }])
  // Nobody has changed it: then there is nothing to send.
  expect(toSend(shown, asItWas(kept, was), [plan, paid], was).changes).toEqual([])
})

test('whatever an agent is comes back from what is kept of it', () => {
  const other = { ...was, name: 'Other', strengths: 'Other', portrait: 'sheep-brown', account: 'Other', teams: ['WEB'], teams_in_trash: ['BIN'] }
  const all = [
    was,
    { ...was, portrait: null, account: null, strengths: '', teams: [] },
    { ...was, teams: [], teams_in_trash: ['OLD'] },
    { ...was, teams: ['TST', 'WEB'], teams_in_trash: ['OLD', 'BIN'] },
    { ...was, account: 'Claude, account 2', strengths: 'This / that, only every' },
  ]
  for (const one of all) {
    const stands = standsAs(one)
    const kept = Object.fromEntries(WRITTEN.map((part) => [agentDraft(3, part), { from: stands[part], text: 'x' }]))
    expect(asItWas(kept, other)).toEqual(one)
  }
})

test('a name and what somebody is good at are written, and the rest is picked', () => {
  expect(WRITTEN.filter((part) => kindOfPart(part) === 'words')).toEqual(['name', 'strengths'])
})
