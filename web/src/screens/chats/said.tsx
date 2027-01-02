import { memo, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { When, useClock } from '../../parts/ago.tsx'
import { formatDuration } from '../../parts/side-tabs/running.ts'
import { Icon } from '../../icons/icon.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { copyText } from '../../parts/copy-button.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { clean, Markdown, OUTSIDE } from '../../parts/markdown.tsx'
import type { OpenQuote } from '../../parts/side-tabs/talk-sidebar.ts'
import { parseCodeQuotes } from '../../parts/side-tabs/code-quote.ts'
import { MessageQuoteTags } from '../../parts/side-tabs/quote-tags.tsx'
import type { ChatFile } from '../../wire/ChatFile.ts'
import type { ChatSaid } from '../../wire/ChatSaid.ts'
import { plainSize } from '../files/kinds.ts'
import { ReplyBill } from '../keys/chat-spend.tsx'
import { ownerInCopy } from './words.ts'
import { AtMessage, type MessageActs } from './at-message.tsx'
import { Boundary } from './handoff.tsx'
import type { ChatDoes } from './props.ts'
import { TurnFiles } from './turn-files.tsx'
import { added } from './fill.tsx'
import { inBlocks, inPieces, wholeInPieces } from './in-pieces.ts'

interface SaidProps {
  onRestore?: (() => void) | undefined
  onHandoff?: (id: number) => void
  one: ChatSaid
  free?: boolean
  outside?: boolean
  ended?: number | undefined
  found?: boolean
  /** The model of the chat, if the message doesn't name its own. */
  model: string
  /** What a message that waits is waiting for. */
  waitsFor: string
  isLast: boolean
  pictureOf?: ((file: ChatFile) => string | undefined) | undefined
  onOpenQuote?: OpenQuote | undefined
  /** The chat it stands in, and what can be done with one of its messages. */
  chat?: number
  project?: number | undefined
  /** Without it there is only the way to copy it, as in a project's conversation. */
  acts?: MessageActs
  noBranch?: string | undefined
  noQuote?: string | undefined
  onMoreFiles?: ChatDoes['onMoreFiles']
  onTurnFile?: ((said: number, ...paths: readonly string[]) => void) | undefined
  chapter?: string | undefined
  off?: string | undefined
}

/** One message. The owner's stands at the right, on a ground of its own. */
export const Said = memo(function Said({ one, onHandoff, onRestore, free, outside = false, ended, found = false, model, waitsFor, isLast, pictureOf, onOpenQuote, chat, project, acts, noBranch, noQuote, onTurnFile, onMoreFiles, chapter, off }: SaidProps) {
  const { by, words, state } = one
  const here = { 'data-said': one.id, 'data-match': found || undefined }
  // A right-click on marked words is for those words, and the Mac's own menu copies them.
  const row = {
    'data-actions': acts && true,
    onContextMenu: (event: MouseEvent) => { if (window.getSelection()?.isCollapsed === false) event.stopPropagation() },
  }
  const beside = state !== 'coming' && (acts && chat !== undefined
    ? <AtMessage {...{ one, chat, project, acts, noBranch, noQuote, chapter, off }} />
    : words !== '' && <CopyOnly text={words} label={by === 'owner' ? outside ? 'Copy message' : 'Copy your message' : 'Copy reply'} />)
  const time = Number.isFinite(one.at) && <span className="said-time"><When at={one.at} form="time" /></span>
  const bill = state !== 'coming' && one.bill !== undefined && <ReplyBill bill={one.bill} />
  if (one.handoff && onHandoff) return <li {...here}><Boundary restore={onRestore} at={one.at} open={() => { onHandoff(one.id) }} />{bill}</li>
  if (by === 'note') {
    return (
      <li {...here} className="said-note">
        {one.memory === undefined ? <Words>{words}</Words> : (
          <Memory words={words} text={one.memory} />
        )}
        {bill}
      </li>
    )
  }
  if (by === 'owner') {
    const parsed = outside ? { rest: clean(words), quotes: [] } : parseCodeQuotes(words)
    return (
      <li {...here} {...row} className="said-owner">
        {outside ? <span><Words>{ownerInCopy(model)}</Words></span> : <span className="unseen">You:</span>}
        <div className={outside ? 'said-ground outside' : 'said-ground'}>
          {outside && <p className="outside-says">{OUTSIDE}</p>}
          {one.files.map((file) => <Along key={file.id} file={file} src={pictureOf?.(file)} />)}
          <MessageQuoteTags quotes={parsed.quotes} onOpen={onOpenQuote} />
          <AsWritten text={parsed.rest} found={found} />
        </div>
        {beside}
        {time}
        {state === 'waits' && <p className="said-state">{waitsFor}</p>}
      </li>
    )
  }
  if (state === 'whole' && words.trimStart().startsWith('{') && words.includes('"look_up_earlier_messages"')) {
    let term
    try {
      const lookup = JSON.parse(words) as { look_up_earlier_messages?: unknown }
      if (Object.keys(lookup).length === 1) term = lookup.look_up_earlier_messages
    } catch { /* Show the answer as it came. */ }
    if (typeof term === 'string') return <li {...here} className="said-note">Requested a search of earlier messages · <Words>{term}</Words> {time}{bill}</li>
  }
  const name = one.model ?? model
  return (
    <li {...here} {...row} className="said-model" aria-busy={state === 'coming' || undefined}>
      <span className="unseen"><Words>{name}</Words>:</span>
      {outside ? <Markdown text={words} outside /> : <Answer text={words} isComing={state === 'coming'} />}
      {one.turn_use?.changed && <TurnFiles changed={one.turn_use.changed} onOpen={onTurnFile && ((...paths) => { onTurnFile(one.id, ...paths) })} onMore={onMoreFiles && ((from) => onMoreFiles(one.id, from))} />}
      <div className="said-meta">
        <Duration one={one} ended={ended} />
        {time}
      </div>
      {beside}
      {one.turn_use && name !== one.turn_use.requested && <p className="said-state">Answered by <Words>{name}</Words> instead of <Words>{one.turn_use.requested}</Words>.</p>}
      {one.turn_use && (one.turn_use.earlier + one.turn_use.instructions + one.turn_use.project_text + one.turn_use.files > 0) && <p className="said-bill">{added(one.turn_use)}</p>}
      {bill}
      {state === 'whole' && !one.bill && free && <p className="said-bill">Free</p>}
      {!isLast && (state === 'stopped' || typeof state === 'object') && <p className="said-state">Stopped here</p>}
    </li>
  )
})

/** Read once, and then never again as long as its text is the same. */
const Part = memo(Markdown)

/** An answer. What is finished of it is read once, and stays when the answer is over. The rest
    stands below as it is written, so a long answer doesn't make the page stand still. */
function Answer({ text, isComing }: { text: string; isComing: boolean }) {
  const { done, coming } = useMemo(() => (isComing ? inPieces(text) : { done: wholeInPieces(text), coming: '' }), [text, isComing])
  const blocks = inBlocks(coming)
  return (
    <div className="said-parts">
      {done.map((part, i) => <Part key={i} text={part} />)}
      {isComing && (
        <div className="said-coming">
          {blocks.slice(0, -1).map((block, i) => <Block key={i} text={block} />)}
          <div className="said-block">
            <Words>{blocks.at(-1) ?? ''}</Words>
          </div>
        </div>
      )}
    </div>
  )
}

const Block = memo(function Block({ text }: { text: string }) {
  return (
    <div className="said-block">
      <Words>{text}</Words>
    </div>
  )
})

/** So much of a long text of one's own shows at once. */
const FIRST = 5

/** The owner's words are shown as they were typed, and nothing in them becomes anything else. */
function AsWritten({ text, found }: { text: string; found: boolean }) {
  const blocks = useMemo(() => inBlocks(text), [text])
  const [isAll, setAll] = useState(false)
  if (text === '') return null
  const shown = isAll || found ? blocks : blocks.slice(0, FIRST)
  return (
    <div className="said-written">
      {shown.map((block, i) => <Block key={i} text={block} />)}
      {shown.length < blocks.length && (
        <More onPress={() => { setAll(true) }}>Show all of it</More>
      )}
    </div>
  )
}

interface MoreProps {
  off?: string | undefined
  again?: boolean
  isPending?: boolean
  look?: 'text' | 'quiet'
  size?: 'small'
  onPress: () => void
  children: ReactNode
}

function useReturnToChat<T extends HTMLElement>() {
  const said = useRef<Element>(null)
  const box = useGoesAway<T>(() => (said.current instanceof HTMLElement ? said.current : null))
  useEffect(() => {
    said.current = box.current?.closest('.chat-said') ?? null
  }, [box])
  return box
}

function Memory({ words, text }: { words: string; text: string }) {
  const box = useReturnToChat<HTMLDetailsElement>()
  return (
    <details ref={box}>
      <summary><Words>{words}</Words></summary>
      <pre><Words>{text}</Words></pre>
    </details>
  )
}

/** Shows more, and is gone then. Whoever reads goes on reading with the same keys. */
export function More({ children, ...button }: MoreProps) {
  const box = useReturnToChat<HTMLDivElement>()
  return (
    <div ref={box} className="said-more">
      <Button look="text" {...button}>{children}</Button>
    </div>
  )
}

function Along({ file: { name, size }, src }: { file: ChatFile; src: string | undefined }) {
  if (src !== undefined) return <img className="said-picture" src={src} alt={name} />
  return (
    <span className="said-file">
      <Icon name="file" size={16} color="mut" />
      <strong>
        <Words>{name}</Words>
      </strong>
      <span>{plainSize(size)}</span>
    </span>
  )
}

function CopyOnly({ text, label }: { text: string; label: string }) {
  return <span className="said-acts"><IconButton icon="docs" label={label} size={26} onPress={() => { copyText(text) }} /></span>
}

function Working({ at }: { at: number }) {
  const time = useClock((now) => formatDuration(now - at), true)
  return <span aria-live="off">Working for {time}</span>
}

function Duration({ one, ended }: { one: ChatSaid; ended: number | undefined }) {
  if (one.state === 'coming') return Number.isFinite(one.at) ? <Working at={one.at} /> : <span>Working</span>
  return ended !== undefined && ended >= one.at ? <span>Took {formatDuration(ended - one.at)}</span> : null
}
