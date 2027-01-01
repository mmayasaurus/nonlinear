import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import type { AccountView } from '../../wire/AccountView.ts'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { ChatPlace } from '../../wire/ChatPlace.ts'
import type { ChatWait } from '../../wire/ChatWait.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import { FirstChat } from './first-chat.tsx'
import type { MoreOfModels } from './not-in-wire.ts'
import { Trouble, whyNoSending } from './trouble.tsx'
import type { ChatAccount } from './words.ts'

const nothing = () => undefined
const at = (program: 'claude' | 'codex'): ChatPlace => ({ account: { program, account: null } })
const model = (id: number, name: string, place: ChatPlace, some: Partial<ModelView> = {}): ModelView => ({ id, name, place, can: [], usual: {}, note: null, ...some })
const account = (label: string, program: AccountView['program'], signed_in: AccountView['signed_in']): ChatAccount => ({
  account: {
    id: null, label, program, family: label, signed_in, installed: true, version: null, own_folder: false, own_key: false,
    guide: null, at_work: [], held: null, sign_out_warning: null,
  },
  limits: null,
})
const words = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')

const first = (models: ModelView[], accounts: ChatAccount[], more: MoreOfModels, last?: ModelView, accountsHref?: string) =>
  words(renderToStaticMarkup(<FirstChat models={models} accounts={accounts} more={more} last={last && { place: last.place, model: last.name }} accountsHref={accountsHref} onStart={nothing} onEvery={nothing} />))

test('“Start a chat” offers the model that was used last only if one can talk with it now', () => {
  const [a, b] = [model(1, 'Model A', at('claude')), model(2, 'Model B', at('codex'))]
  const accounts = (how: AccountView['signed_in']) => [account('Claude', 'claude', 'plan'), account('Codex', 'codex', how)]
  expect(first([a, b], accounts('plan'), {}, b)).toMatch(/Model B.*Model A/)
  expect(first([a, b], accounts('no'), {}, b)).not.toContain('Model B')
  expect(first([], [account('Claude', 'claude', 'no')], {}, undefined, '/crew/accounts')).toMatch(/sign in with a plan.*Open AI accounts/)
})

test('“Start a chat” says what costs money, and a free model hides no paid one', () => {
  const [here, there] = [model(4, 'Small One', { mac: { model: 1 } }), model(5, 'Big One', { mac: { model: 2 } })]
  const both = first([here, there], [], { 4: { runs: { is: 'on_computer', computer: 'Ollama' } }, 5: { runs: { is: 'at_company', company: 'Ollama' } } })
  expect(both).toMatch(/Small One.*Big One.*Costs money by use\./)
  // Its paid switch is on from the start.
  const fast = model(1, 'Model A', at('claude'), { can: [{ switch: { name: 'fast', label: 'Fast mode', says: '', on: true } }] })
  expect(first([fast], [account('Claude', 'claude', 'plan')], { 1: { money: ['fast'] } })).toContain('Fast mode is on. This is real money, also on a plan.')
})

test('when a plan starts again is said as one says it', () => {
  const now = new Date('2026-12-28T12:00:00')
  vi.useFakeTimers({ now })
  const until = (day: string) => {
    const page: ChatPage = {
      chat: { id: 1, name: 'A chat', place: at('codex'), model: 'Model B', used_at: 0, state: { waits: { limit: { until: new Date(day).getTime() } } }, found: null, has_open_ask: false },
      tuning: {}, instructions: '', more: false, limit: null, said: [],
    }
    const does = { onGoOn: nothing, onAskAgain: nothing, onSignIn: nothing, onStop: nothing }
    return words(renderToStaticMarkup(<Trouble page={page} accounts={[]} model={undefined} saving={{}} returnTo={() => null} onOther={nothing} does={does} />))
  }
  expect(until('2026-12-28T18:00:00')).toMatch(/It starts again today at 6:00\sPM ?\./)
  expect(until('2026-12-29T09:00:00')).toMatch(/It starts again tomorrow at 9:00\sAM ?\./)
  expect(until('2026-12-31T09:00:00')).toMatch(/It starts again on Thursday at 9:00\sAM ?\./)
  expect(until('2026-12-27T09:00:00')).toMatch(/It should have started again yesterday at 9:00\sAM ?\./)
  expect(until('2026-12-25T09:00:00')).toMatch(/It should have started again on Friday at 9:00\sAM ?\./)
  vi.useRealTimers()
})

test('a chat with a model on this Mac says when it waits for its turn, and that the model isn’t running', () => {
  const strip = (waits: ChatWait) => {
    const place = { mac: { model: 1 } }
    const page: ChatPage = {
      chat: { id: 1, name: 'A chat', place, model: 'Small One', used_at: 0, state: { waits }, found: null, has_open_ask: false },
      tuning: {}, instructions: '', more: false, limit: null, said: [],
    }
    const does = { onGoOn: nothing, onAskAgain: nothing, onSignIn: nothing, onStop: nothing, onModelSettings: nothing, onStartModel: nothing }
    const html = renderToStaticMarkup(<Trouble page={page} accounts={[]} model={model(1, 'Small One', place)} saving={{}} returnTo={() => null} onOther={nothing} does={does} />)
    return { says: words(html), no: whyNoSending(page) }
  }
  expect(strip({ turn: { before: 0 } }).says).toMatch(/Waits for Small One\. Next up\..*Cancel/)
  expect(strip({ turn: { before: 1 } }).says).toContain('Waits for Small One. 1 is before it.')
  expect(strip({ turn: { before: 2 } })).toEqual({ says: expect.stringContaining('2 are before it.') as string, no: undefined })
  const start = strip({ start: { model: 1 } })
  expect(start.says).toMatch(/Small One isn’t running.*hasn’t been sent\..*Start it.*Its settings….*Go on with another model…/)
  expect(start.no).toBe('Not while Small One isn’t running')
})
