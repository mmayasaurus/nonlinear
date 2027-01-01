import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

vi.mock('../../parts/dialog.tsx', () => ({
  Dialog: ({
    title,
    sub,
    note,
    actions,
    children,
  }: {
    title?: ReactNode
    sub?: ReactNode
    note?: ReactNode
    actions?: ReactNode
    children?: ReactNode
  }) => (
    <div role="dialog">
      {title && <h1>{title}</h1>}
      {sub && <p>{sub}</p>}
      {children}
      {note && <p>{note}</p>}
      {actions}
    </div>
  ),
}))
import {
  sampleCompanies,
  sampleCompanyKeys,
  sampleCompanyKeysEmpty,
  sampleCompanyKeysPaused,
  sampleKeyChat,
  sampleKeyChatAtLimit,
  sampleKeyChatPaused,
  sampleKeyModelViews,
  sampleKeyPrices,
  sampleKeyRows,
  sampleModels420,
  sampleModelsWithError,
} from '../../gallery/keys-samples.ts'
import type { ChatPage } from '../../wire/ChatPage.ts'
import { FirstChat } from '../chats/first-chat.tsx'
import { NewChat, OtherModel } from '../chats/pick.tsx'
import { Trouble, whyNoSending } from '../chats/trouble.tsx'
import { KeyChatFoot, ReplyBill } from './chat-spend.tsx'
import { KeyReplaceDialog } from './key-dialogs.tsx'
import { KeyFormDialog } from './key-form.tsx'
import { KeyModelsDialog } from './key-models.tsx'
import { KeysSection } from './keys-section.tsx'

const noop = () => undefined
const words = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
const pick = <T,>(list: readonly T[], index: number): T => {
  const item = list[index]
  if (item === undefined) throw new Error(`missing sample at ${String(index)}`)
  return item
}

beforeEach(() => {
  vi.stubGlobal('document', { activeElement: null })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

test('a form for a new API key shows again what was filled in before', () => {
  const custom = pick(sampleCompanies.filter((one) => one.custom), 0)
  const kept = JSON.stringify({ companyId: custom.id, address: 'https://example.com/v1', customName: 'My service', dayLimit: { mode: 'amount', text: '7' } })
  const html = renderToStaticMarkup(
    <KeyFormDialog mode="add" companies={sampleCompanies} existingKeys={sampleKeyRows} kept={kept} onSave={noop} onClose={noop} />,
  )
  for (const text of ['https://example.com/v1', 'My service', 'value="7"']) expect(html).toContain(text)
})

test('API key forms and lists never render a password input and always state real-money cost', () => {
  const addHtml = renderToStaticMarkup(
    <KeyFormDialog mode="add" companies={sampleCompanies} existingKeys={sampleKeyRows} onSave={noop} onClose={noop} />,
  )
  const editHtml = renderToStaticMarkup(
    <KeyFormDialog mode="edit" companies={sampleCompanies} existingKeys={sampleKeyRows} row={sampleKeyRows[0]} onSave={noop} onClose={noop} />,
  )
  const replaceHtml = renderToStaticMarkup(
    <KeyReplaceDialog row={pick(sampleKeyRows, 0)} companies={sampleCompanies} onReplace={noop} onClose={noop} />,
  )
  const sectionHtml = renderToStaticMarkup(
    <KeysSection
      data={sampleCompanyKeys}
      onAdd={noop}
      onEdit={noop}
      onReplace={noop}
      onModels={noop}
      onRemove={noop}
      onEnterKey={noop}
      onConfirmNoKey={noop}
      onAllLimit={noop}
    />,
  )

  for (const html of [addHtml, editHtml, replaceHtml, sectionHtml]) {
    expect(html).not.toMatch(/type="password"/i)
    expect(html).not.toMatch(/api[_ -]?key[_ -]?secret/i)
  }

  // Add dialog shows server companies, real-money notice, and Mac password window explanation.
  const addWords = words(addHtml)
  expect(addWords).toContain('Company A')
  expect(addWords).toContain('Router Service')
  expect(addWords).toContain('Another service')
  expect(addWords).toContain('cost real money')
  expect(addWords).toContain('This page never asks for your API key')

  // Section shows spending, limits, company-reported balance, and removed spending history.
  const sectionWords = words(sectionHtml)
  expect(sectionWords).toContain('API keys')
  expect(sectionWords).toContain('$31.40 of $200 this month')
  expect(sectionWords).toContain('$34.80 left at Router Service')
  expect(sectionWords).toContain('Removed keys (kept for spending history)')
  expect(sectionWords).toContain('Old test key')
})

test('chat pickers and FirstChat never default to an API key', () => {
  const onlyKeyLast = { place: { key: { id: 1 } } as const, model: 'model-a' }

  const newChatHtml = renderToStaticMarkup(
    <NewChat
      models={sampleKeyModelViews}
      accounts={[]}
      companyKeys={sampleCompanyKeys}
      keyPrices={sampleKeyPrices}
      last={onlyKeyLast}
      onStart={noop}
      onSignIn={noop}
      onBrowseKeyModels={noop}
      onManageKeys={noop}
      onClose={noop}
    />,
  )
  // Key section and prices are offered, but nothing is pre-selected and primary CTA stays disabled.
  expect(newChatHtml).not.toContain('aria-selected="true"')
  const pickWords = words(newChatHtml)
  expect(pickWords).toContain('API keys')
  expect(pickWords).toContain('May cost money')
  expect(pickWords).toContain('$0.60 in · $2.40 out')
  expect(pickWords).toContain('Price not reported')
  expect(pickWords).toContain('Choose a model')
  expect(pickWords).not.toContain('Start model-a')

  const otherHtml = renderToStaticMarkup(
    <OtherModel
      what="goes_on"
      models={sampleKeyModelViews}
      accounts={[]}
      companyKeys={sampleCompanyKeys}
      keyPrices={sampleKeyPrices}
      last={onlyKeyLast}
      onPick={noop}
      onSignIn={noop}
      onClose={noop}
    />,
  )
  expect(otherHtml).not.toContain('aria-selected="true"')

  // FirstChat with no signed-in accounts offers "Add an API key" and never puts a key in one-click offers.
  const firstEmpty = words(renderToStaticMarkup(
    <FirstChat
      models={sampleKeyModelViews}
      accounts={[]}
      companyKeys={sampleCompanyKeysEmpty}
      accountsHref="/crew/accounts"
      onStart={noop}
      onEvery={noop}
      onAddKey={noop}
    />,
  ))
  expect(firstEmpty).toContain('Add an API key')
  expect(firstEmpty).toContain('Open AI accounts')
  expect(firstEmpty).not.toContain('model-a')
})

test('chat spend footer, reply bill, and trouble states handle limit, paused, waiting, removed, and retry errors', () => {
  const footWords = words(renderToStaticMarkup(
    <KeyChatFoot place={sampleKeyChat.chat.place} said={sampleKeyChat.said} companyKeys={sampleCompanyKeys} />,
  ))
  expect(footWords).toContain('Costs real money.')
  expect(footWords).toContain('Work key')
  expect(footWords).toContain('$0.02 spent in this chat')
  expect(footWords).toContain('$6.20 of $25 today')
  expect(footWords).toContain('$31.40 of $200 this month')

  const billWords = words(renderToStaticMarkup(
    <>
      <ReplyBill bill={{ key_id: 1, input: 140, output: 42, cost: { reported: 18_500 } }} />
      <ReplyBill bill={{ key_id: 1, input: null, output: null, cost: { estimated: 5_000 } }} />
      <ReplyBill bill={{ key_id: 1, input: null, output: null, cost: 'unknown' }} />
    </>,
  ))
  expect(billWords).toContain('$0.02 · 140 in, 42 out')
  expect(billWords).toContain('About $0.005 (estimated)')
  expect(billWords).toContain('Cost not reported')

  const does = { onGoOn: noop, onAskAgain: noop, onSignIn: noop, onStop: noop }

  // Limit reached
  expect(whyNoSending(sampleKeyChatAtLimit, undefined, sampleCompanyKeys)).toBe('Not while this API key is at its spending limit')
  const limitWords = words(renderToStaticMarkup(
    <Trouble page={sampleKeyChatAtLimit} accounts={[]} companyKeys={sampleCompanyKeys} accountsHref="/crew/accounts" model={undefined} saving={{}} returnTo={() => null} onOther={noop} does={does} />,
  ))
  expect(limitWords).toContain('“Fast key” reached its spending limit')
  expect(limitWords).toContain('Change limits…')
  expect(limitWords).toContain('Go on with another model…')

  // Paused after backup restore
  expect(whyNoSending(sampleKeyChatPaused, undefined, sampleCompanyKeysPaused)).toBe('Not while this API key is paused')
  const pausedWords = words(renderToStaticMarkup(
    <Trouble page={sampleKeyChatPaused} accounts={[]} companyKeys={sampleCompanyKeysPaused} accountsHref="/crew/accounts" model={undefined} saving={{}} returnTo={() => null} onOther={noop} does={does} />,
  ))
  expect(pausedWords).toContain('“Work key” is paused')
  expect(pausedWords).toContain('Open AI accounts')

  // Waiting for key & removed key
  const waitingPage: ChatPage = { ...sampleKeyChat, chat: { ...sampleKeyChat.chat, place: { key: { id: 4 } } } }
  expect(whyNoSending(waitingPage, undefined, sampleCompanyKeys)).toBe('Not before this API key is entered')
  const removedPage: ChatPage = { ...sampleKeyChat, chat: { ...sampleKeyChat.chat, place: { key: { id: 5 } } } }
  expect(whyNoSending(removedPage, undefined, sampleCompanyKeys)).toBe('This API key was removed')

  // Retry wait shows server problem verbatim and keeps Stop available
  const retryPage: ChatPage = {
    ...sampleKeyChat,
    chat: { ...sampleKeyChat.chat, state: { waits: { problem: 'The service is busy. Retrying in 5 seconds.' } } },
  }
  const retryWords = words(renderToStaticMarkup(
    <Trouble page={retryPage} accounts={[]} companyKeys={sampleCompanyKeys} accountsHref="/crew/accounts" model={undefined} saving={{}} returnTo={() => null} onOther={noop} does={does} />,
  ))
  expect(retryWords).toContain('The service is busy. Retrying in 5 seconds.')
  expect(retryWords).toContain('Stop')

  // The waiting question can have been saved before the previous reply started.
  const queued: ChatPage = {
    ...sampleKeyChat,
    chat: { ...sampleKeyChat.chat, state: 'quiet' },
    said: [
      { id: 2, by: 'owner', words: 'Next?', files: [], state: 'waits', model: null, at: 0 },
      { id: 3, by: 'model', words: 'Part', files: [], state: 'stopped', model: null, at: 0 },
    ],
  }
  const next = words(renderToStaticMarkup(
    <Trouble page={queued} accounts={[]} companyKeys={sampleCompanyKeys} model={undefined} saving={{}} returnTo={() => null} onOther={noop} does={does} />,
  ))
  expect(next).toContain('Send now')
  expect(next).not.toContain('Ask again')
})

test('models list handles 420 items and shows refresh errors beside cached data', () => {
  const errHtml = renderToStaticMarkup(
    <KeyModelsDialog
      row={pick(sampleKeyRows, 2)}
      company={sampleCompanies[2]}
      data={sampleModelsWithError}
      starred={['model-a']}
      onToggleStar={noop}
      onRefresh={noop}
      onPick={noop}
      onClose={noop}
    />,
  )
  const errWords = words(errHtml)
  expect(errWords).toContain('Couldn’t reach the service. Showing the cached list.')
  expect(errWords).toContain('Model Alpha')
  expect(errWords).toContain('Price not reported')
  expect(errWords).toContain('Refresh')

  // Custom service with lists_models: false hides Refresh and explains typed entry.
  const customHtml = renderToStaticMarkup(
    <KeyModelsDialog
      row={pick(sampleKeyRows, 3)}
      company={sampleCompanies[3]}
      data={{ models: [], as_of: null, problem: null }}
      starred={[]}
      onToggleStar={noop}
      onPick={noop}
      onClose={noop}
    />,
  )
  const customWords = words(customHtml)
  expect(customWords).not.toContain('Refresh')
  expect(customWords).not.toContain('Couldn’t refresh models.')
  expect(customWords).toContain('This service doesn’t list models.')

  // 420 models list renders cleanly under Virtualizer and counts all 420 items.
  const bigWords = words(renderToStaticMarkup(
    <KeyModelsDialog
      row={pick(sampleKeyRows, 2)}
      company={sampleCompanies[2]}
      data={sampleModels420}
      starred={[]}
      onToggleStar={noop}
      onRefresh={noop}
      onPick={noop}
      onClose={noop}
    />,
  ))
  expect(bigWords).toContain('420 models')
  expect(bigWords).toContain('Prices for 1M tokens')
})
