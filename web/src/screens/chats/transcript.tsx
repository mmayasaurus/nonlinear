import { When } from '../../parts/ago.tsx'
import { copyText } from '../../parts/copy-button.tsx'
import { OUTSIDE } from '../../parts/markdown.tsx'
import { MenuItem } from '../../parts/menu.tsx'
import { toast } from '../../parts/toast.tsx'
import type { Store } from '../../store/store.ts'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { ChatSaid } from '../../wire/ChatSaid.ts'
import { fenceAfter } from './in-pieces.ts'
import type { ChatDoes } from './props.ts'
import { chatName, ownerInCopy } from './words.ts'

export function DayLine({ at, before }: { at: number; before: number | undefined }) {
  if (!Number.isFinite(at) || before === undefined || !Number.isFinite(before) || new Date(before).toDateString() === new Date(at).toDateString()) return null
  return <li className="chat-day"><When at={at} form="date" /></li>
}

// The answer to a card is already a message of its own.
export function questionText({ ask }: ChatSaid) {
  return ask ? [ask.question, ...ask.choices.map((choice) => `- ${choice}`)].join('\n') : ''
}

function markdown({ chat, said }: ChatPage) {
  const outside = 'brought' in chat.place
  const owner = outside ? ownerInCopy(chat.model) : 'You'
  const lines = said.map((one) => {
    const { by, at, model, words, files } = one
    const who = by === 'owner' ? owner : by === 'note' ? 'Nonlinear' : model ?? chat.model
    const names = files.map(({ name }) => `Attachment: ${name}`)
    const when = (by !== 'note' || one.handoff) && Number.isFinite(at) ? ` · ${new Date(at).toISOString()}` : ''
    const fence = words.split(/\r?\n/).reduce<string | undefined>(fenceAfter, undefined)
    const body = fence ? `${words}${words.endsWith('\n') ? '' : '\n'}${fence}` : words
    return [`## ${who}${when}`, body, questionText(one), ...names].filter(Boolean).join('\n\n')
  })
  return [`# ${chatName(chat)}`, ...(outside ? [OUTSIDE] : []), ...lines].join('\n\n') + '\n'
}

export function Transcript({ page, does, off, find }: { page: ChatPage; does: ChatDoes; off: string | undefined; find: () => void }) {
  const missing = page.more ? 'Choose “Show what was said before” until the whole chat is here.' : undefined
  return (
    <>
      <MenuItem icon="search" right="⌘F" onAction={find}>Find in this chat</MenuItem>
      <MenuItem icon="docs" off={missing} onAction={() => { copyText(markdown(page)) }}>Copy as Markdown</MenuItem>
      {does.onSaveMarkdown && <MenuItem icon="file" off={missing ?? off} onAction={() => { does.onSaveMarkdown?.(markdown(page)) }}>Save as Markdown…</MenuItem>}
    </>
  )
}

export async function saveMarkdown(store: Store, chat: number, words: string) {
  const data = store.whichData()
  const name = `Chat ${String(chat)}.md`
  const { sha } = await store.sendFile(new File([words], name, { type: 'text/markdown' }))
  if (data !== store.whichData()) throw new Error('Reopen the chat and try again.')
  const to = await store.call({ window: { save_made: { sha, name } } })
  if (to !== null) toast({ text: 'Saved the chat as Markdown.', icon: 'check' })
}
