import { expect, test } from 'vitest'
import type { AccountView } from '../../wire/AccountView.ts'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { ChatPlace } from '../../wire/ChatPlace.ts'
import type { ChatSetting } from '../../wire/ChatSetting.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import { keyPickerSection } from '../keys/chat-keys.ts'
import {
  asNumber, besidesMoney, inPicker, inSmallWindow, issueFrom, modelOf, numberTrouble, onlyMoney, setOf, stepOf, tuningWords, whatIsLeft, whereItRuns, withEarlier, withNews,
  type ChatAccount,
} from './words.ts'

const at = (program: 'claude' | 'codex' | 'antigravity', account: number | null = null): ChatPlace => ({ account: { program, account } })
const model = (id: number, name: string, place: ChatPlace, can: ChatSetting[] = []): ModelView => ({ id, name, place, can, usual: {}, note: null })
const account = (label: string, program: AccountView['program'], some: Partial<AccountView> = {}): ChatAccount => ({
  account: {
    id: null, label, program, family: label, signed_in: 'plan', installed: true, version: null, own_folder: false, own_key: false,
    guide: null, at_work: [], held: null, sign_out_warning: null, ...some,
  },
  limits: null,
})
const accounts = [
  account('Gemini, in Antigravity', 'antigravity', { signed_in: 'no' }),
  account('Work plan', 'codex', { signed_in: 'no', id: 3 }),
  account('Claude, account 1', 'claude'),
  account('Claude, account 2', 'claude', { id: 7 }),
  account('Codex', 'codex'),
]
const models = [
  model(1, 'Model A', at('claude')), model(2, 'Model A', at('claude', 7)), model(3, 'Model B', at('codex')),
  model(4, 'Small One', { mac: { model: 1 } }), model(5, 'Big One', { mac: { model: 2 } }),
  model(6, 'Unavailable', at('antigravity')), model(7, 'Model A', { key: { id: 1 } }),
]
const more = { 5: { runs: { is: 'on_computer', computer: 'box-a' } } } as const
const shown = (typed: string) => {
  const { groups, off } = inPicker(models, accounts, more, typed)
  return [...groups.map((group) => `${group.name}: ${group.models.map(({ id }) => id).join(' ')}`), ...off.map((one) => `${one.why}: ${one.account.account.label}`)]
}

test('the picker has the models by account, then this Mac, then other computers, and whoever isn’t signed in last', () => {
  expect(keyPickerSection(models, undefined, undefined, '').models.map(({ model }) => model.id)).toEqual([7])
  expect(shown('')).toEqual(['Claude, account 1: 1', 'Claude, account 2: 2', 'Codex: 3', 'On this Mac: 4', 'box-a: 5', 'sign_in: Work plan'])
})

test('typing finds by model, account and company', () => {
  expect(shown('model a claude')).toEqual(['Claude, account 1: 1', 'Claude, account 2: 2'])
  expect(shown('account 2')).toEqual(['Claude, account 2: 2'])
  expect(shown('OPENAI')).toEqual(['Codex: 3', 'sign_in: Work plan'])
  expect(shown('google')).toEqual([])
  expect(shown('box')).toEqual(['box-a: 5'])
  expect(shown('nothing like it')).toEqual([])
})

test('what costs money, what may and what doesn’t never stand in one group, also if they have one name', () => {
  const own = [4, 5, 6, 7].map((id) => model(id, `Model ${String(id)}`, { mac: { model: id } }))
  const said = {
    4: { runs: { is: 'shut_in' } }, 5: { runs: { is: 'maybe_elsewhere' } },
    6: { runs: { is: 'on_computer', computer: 'Ollama' } }, 7: { runs: { is: 'at_company', company: 'Ollama' } },
  } as const
  const { groups } = inPicker(own, [], said, '')
  expect(groups.map(({ name, costs, isMoney, models: of }) => [name, costs, isMoney, of.map(({ id }) => id)])).toEqual([
    ['On this Mac', 'Costs nothing', false, [4]],
    ['On this Mac', 'May cost money', true, [5]],
    ['Ollama', '', false, [6]],
    ['Ollama', 'Costs money by use', true, [7]],
  ])
  expect(new Set(groups.map(({ id }) => id)).size).toBe(4)
})

test('program accounts with keys never offer plan models', () => {
  const off = (some: Partial<AccountView>) => inPicker(models, [account('Codex', 'codex', some)], {}, 'codex').off.map(({ why }) => why)
  expect(off({ signed_in: 'paid_key' })).toEqual(['paid_key'])
  expect(off({ signed_in: 'paid_key', own_key: true })).toEqual(['own_key'])
  expect(off({ signed_in: 'no', installed: false })).toEqual(['no_program'])
  expect(off({ signed_in: { unknown: 'It didn’t say.' } })).toEqual(['unknown'])
  expect(inPicker([], [account('Codex', 'codex')], {}, '').off.map(({ why }) => why)).toEqual(['unavailable'])
})

test('what is left of a plan: the tightest first, and nothing that nobody knows', () => {
  const limit = (name: string, used: number, full_again: number | null = null) => ({ name, used, full_again, runs_out: null })
  const left = (...limits: ReturnType<typeof limit>[]) => whatIsLeft({ at: 0, limits }, 1000).map((one) => `${one.name} ${String(one.left)}`)
  expect(left(limit('5 hours', 12), limit('This week', 91), limit('Over', 80, 500))).toEqual(['This week 9', '5 hours 88'])
  expect(left(limit('A', 104), limit('B', 99.7), limit('C', NaN))).toEqual(['A 0', 'B 1'])
  expect(whatIsLeft(null, 0)).toEqual([])
})

test('nobody says that words stay on this Mac unless they do', () => {
  expect(whereItRuns({ mac: { model: 1 } }).runs).toBe('Runs on this Mac.')
  expect(whereItRuns({ mac: { model: 1 } }, { is: 'shut_in' }).runs).toBe('Stays on this Mac.')
  expect(whereItRuns({ mac: { model: 1 } }, { is: 'at_company', company: 'Ollama' })).toMatchObject({ isMoney: true })
})

test('nobody says that a model costs nothing unless that is known', () => {
  const costs = (runs?: Parameters<typeof whereItRuns>[1]) => whereItRuns({ mac: { model: 1 } }, runs).costs
  expect(costs({ is: 'shut_in' })).toBe('Costs nothing.')
  expect(costs({ is: 'in_program', program: 'Ollama' })).toBe('Costs nothing.')
  expect(costs()).toBe('May cost money.')
  expect(costs({ is: 'maybe_elsewhere' })).toBe('May cost money.')
  expect(costs({ is: 'at_company', company: 'Ollama' })).toBe('Costs money by use.')
})

test('a chat finds its model by its name and its place', () => {
  expect(modelOf({ place: at('claude', 7), model: 'Model A' }, models)?.id).toBe(2)
  expect(modelOf({ place: { mac: { model: 9 } }, model: 'Small One' }, models)).toBeUndefined()
  expect(modelOf({ place: { mac: { model: 1 } }, model: 'Before renaming' }, models)?.id).toBe(4)
})

const step = (value: string) => ({ value, label: value })
const can: ChatSetting[] = [
  { steps: { name: 's', label: 'Effort', steps: [step('Low'), step('High')], usual: 'Low' } },
  { switch: { name: 'f', label: 'Fast', says: '', on: false } },
  { pick: { name: 'p', label: 'Answers', says: '', choices: [step('Short'), step('Long')], usual: 'Long' } },
  { number: { name: 'n', label: 'One', says: '', from: 0, to: 2, usual: 1 } },
  { number: { name: 'm', label: 'Two', says: '', from: 0, to: 200, usual: 64 } },
  { words: { name: 'w', label: 'Stops at', says: '', usual: '' } },
]

test('the button says how the model is set, and a value that isn’t on the list counts as none', () => {
  expect(tuningWords(can, {})).toBe('Low')
  expect(tuningWords(can, { s: 'High', f: true, p: 'Short' })).toBe('High, Fast, Short')
  expect(tuningWords(can, { s: 'Gone', f: 'yes', p: 3 })).toBe('Low')
  const sets = [{ id: 'c', name: 'Careful', tuning: { n: 0.2 } }, { id: 'n', name: 'Normal', tuning: { n: 1 } }]
  expect(tuningWords(can, {}, sets)).toBe('Low, Normal')
  expect(setOf(can, { n: 0.3 }, sets)).toBeUndefined()
  expect(tuningWords([], {})).toBe('')
})

test('the small window has the first number, and says how many more there are', () => {
  const { small, more: others } = inSmallWindow(can)
  expect(small.map(({ name }) => name)).toEqual(['s', 'f', 'p', 'n'])
  expect(others).toBe(2)
})

test('a very long line of digits is read without slowing down', () => {
  const began = performance.now()
  expect(asNumber(`${'1'.repeat(100_000)}a`)).toBeUndefined()
  expect(asNumber(`0.${'0'.repeat(100_000)}`)).toBe(0)
  expect(performance.now() - began).toBeLessThan(200)
})

test('a number outside of its limits says what they are', () => {
  expect(numberTrouble('3', { from: 0, to: 2 })).toBe('A number from 0 to 2.')
  expect(numberTrouble('', { from: 0, to: 48_000 })).toBe('A number from 0 to 48,000.')
  expect(numberTrouble('1.2', { from: 0, to: 2 })).toBeUndefined()
  expect(asNumber('0,5')).toBe(0.5)
  expect([asNumber('48,000'), asNumber('-1.5'), asNumber('1e3'), asNumber('a')]).toEqual([48_000, -1.5, undefined, undefined])
  expect([asNumber('12.'), asNumber('.5'), asNumber('.'), asNumber('1.2.3')]).toEqual([12, 0.5, undefined, undefined])
  expect(stepOf({ from: 0, to: 1, usual: 0.95 })).toBe(0.01)
  expect(stepOf({ from: 0, to: 2, usual: 1 })).toBe(0.02)
  expect(stepOf({ from: 0, to: 200, usual: 64 })).toBe(2)
  expect(stepOf({ from: 0, to: 48_000, usual: 100 })).toBe(500)
})

test('a paid switch is told from the other settings, and so is one of which nobody says what it costs', () => {
  const claude = model(1, 'Model A', at('claude'), can)
  const here = model(4, 'Small One', { mac: { model: 1 } }, can)
  const set = { s: 'High', f: true, n: 1, w: 'x' }
  expect(besidesMoney(set, claude, { money: ['f'] })).toEqual({ s: 'High', n: 1, w: 'x' })
  expect(onlyMoney(set, claude, { money: ['f'] })).toEqual({ f: true })
  expect(besidesMoney(set, claude, { money: [] })).toEqual(set)
  // Nobody said it, or not yet.
  expect(onlyMoney(set, claude, {})).toEqual({ f: true })
  expect(onlyMoney({ f: false }, claude, undefined)).toEqual({ f: false })
  // What runs here for nothing has no such switch.
  expect(besidesMoney(set, here, { runs: { is: 'shut_in' } })).toEqual(set)
  expect(onlyMoney(set, here, undefined)).toEqual({ f: true })
  // It isn’t listed any more, or the whole model isn’t.
  expect(onlyMoney({ ...set, old: true }, claude, { money: [] })).toEqual({ old: true })
  expect(onlyMoney(set, undefined, undefined)).toEqual({ f: true })
})

const page: ChatPage = {
  chat: { id: 1, name: 'A chat', place: at('codex'), model: 'Model B', used_at: 0, state: 'writes', found: null, has_open_ask: false },
  tuning: {}, instructions: '', more: false, limit: null,
  said: [
    { id: 1, by: 'owner', words: 'One?\nTwo?', files: [], state: 'whole', model: null, at: 0 },
    { id: 2, by: 'model', words: 'Yes', files: [], state: 'coming', model: 'Model B', at: 0 },
  ],
}

test('news go behind what is there, and a gap is noticed', () => {
  const news = (piece: number, words: string, whole = false) => ({ chat: 1, said: 2, piece, words, whole })
  expect(withNews(page, news(3, ', no'), 2)?.said[1]?.words).toBe('Yes, no')
  expect(withNews(page, news(4, ', no'), 2)).toBeNull()
  // The first piece is always a whole one. So whoever has heard none yet has missed something.
  expect(withNews(page, news(1, ', no'), undefined)).toBeNull()
  expect(withNews(page, news(7, ', no'), undefined)).toBeNull()
  expect(withNews(page, news(1, 'Yes', true), undefined)?.said[1]?.words).toBe('Yes')
  expect(withNews(page, news(9, 'All of it', true), 2)?.said[1]?.words).toBe('All of it')
  expect(withNews(page, { chat: 1, said: 3, piece: 0, words: '', whole: true }, undefined)).toBeNull()
  expect(withNews(page, { chat: 2, state: 'quiet' }, undefined)).toBe(page)
  expect(withNews(page, { chat: 1, state: 'quiet' }, undefined)?.chat.state).toBe('quiet')
})

test('new replies keep the middle of an expanded chat, but a gap still offers earlier messages', () => {
  const whole = (id: number): ChatPage['said'][number] => ({ id, by: 'model', words: 'Yes', files: [], state: 'whole', model: 'Model B', at: 0 })
  const next = { ...page, more: true, said: [whole(2), whole(4)] }
  const expanded = withEarlier(page, next)
  expect(expanded.said).toEqual([page.said[0], ...next.said])
  expect(expanded.more).toBe(false)
  const later = { ...next, said: [whole(4), whole(7)] }
  expect(withEarlier(expanded, later).said.map(({ id }) => id)).toEqual([1, 2, 4, 7])
  expect(withEarlier(page, later)).toEqual(later)
})

test('an issue from a chat begins with the last question and its answer', () => {
  expect(issueFrom(page)).toEqual({ title: 'A chat', description: '> One?\n> Two?\n\nModel B:\n\nYes' })
  const waiting: ChatPage['said'][number] = { id: 2, by: 'owner', words: 'Next?', files: [], state: 'waits', model: null, at: 0 }
  const queued = page.said.flatMap((one) => one.by === 'model' ? [waiting, { ...one, id: 3 }] : [one])
  expect(issueFrom({ ...page, said: queued })).toEqual(issueFrom(page))
  const begun: ChatPage['said'] = [
    ...queued.map((one) => ({ ...one, state: 'whole' as const })),
    { id: 4, by: 'model', words: '', files: [], state: 'coming', model: 'Model B', at: 0 },
  ]
  expect(issueFrom({ ...page, said: begun }).description).toBe('> Next?')
  expect(issueFrom({ ...page, said: [] })).toEqual({ title: 'A chat', description: '' })
})
