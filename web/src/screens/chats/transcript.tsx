import { When } from '../../parts/ago.tsx'
import { copyText } from '../../parts/copy-button.tsx'
import { MenuItem } from '../../parts/menu.tsx'
import { toast } from '../../parts/toast.tsx'
import type { Store } from '../../store/store.ts'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { ChatDoes } from './props.ts'
import { chatName } from './words.ts'

export function DayLine({ at, before }: { at: number; before: number | undefined }) {
  if (before === undefined || new Date(before).toDateString() === new Date(at).toDateString()) return null
  return <li className="chat-day"><When at={at} form="date" /></li>
}

function markdown({ chat, said }: ChatPage) {
  const lines = said.map(({ by, at, model, words, files }) => {
    const who = by === 'owner' ? 'You' : by === 'note' ? 'Nonlinear' : model ?? chat.model
    const names = files.map(({ name }) => `Attachment: ${name}`)
    return [`## ${who} · ${new Date(at).toISOString()}`, words, ...names].join('\n\n')
  })
  return [`# ${chatName(chat)}`, ...lines].join('\n\n') + '\n'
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
