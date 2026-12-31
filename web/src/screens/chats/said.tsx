import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { copyHere } from '../../parts/copy.ts'
import { useGoesAway } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { parseCodeQuotes, type ParsedCodeQuote } from '../../parts/side-tabs/code-quote.ts'
import { MessageQuoteTags } from '../../parts/side-tabs/quote-tags.tsx'
import { toast } from '../../parts/toast.tsx'
import type { ChatFile } from '../../wire/ChatFile.ts'
import type { ChatSaid } from '../../wire/ChatSaid.ts'
import { plainSize } from '../files/kinds.ts'
import { ReplyBill } from '../keys/chat-spend.tsx'
import { inBlocks, inPieces, wholeInPieces } from './in-pieces.ts'

interface SaidProps {
  one: ChatSaid
  /** The model of the chat, if the message doesn't name its own. */
  model: string
  /** What a message that waits is waiting for. */
  waitsFor: string
  isLast: boolean
  pictureOf?: ((file: ChatFile) => string | undefined) | undefined
  onOpenQuote?: ((quote: ParsedCodeQuote) => void) | undefined
}

/** One message. The owner's stands at the right, on a ground of its own. */
export const Said = memo(function Said({ one, model, waitsFor, isLast, pictureOf, onOpenQuote }: SaidProps) {
  const { by, words, state } = one
  if (by === 'note') {
    return (
      <li className="said-note">
        {one.memory === undefined ? <Words>{words}</Words> : (
          <Memory words={words} text={one.memory} />
        )}
      </li>
    )
  }
  if (by === 'owner') {
    const parsed = parseCodeQuotes(words)
    return (
      <li className="said-owner">
        <span className="unseen">You:</span>
        <div className="said-ground">
          {one.files.map((file) => <Along key={file.id} file={file} src={pictureOf?.(file)} />)}
          <MessageQuoteTags quotes={parsed.quotes} onOpen={onOpenQuote} />
          <AsWritten text={parsed.rest} />
        </div>
        {state === 'waits' && <p className="said-state">{waitsFor}</p>}
      </li>
    )
  }
  const name = one.model ?? model
  return (
    <li className="said-model" aria-busy={state === 'coming' || undefined}>
      <span className="unseen"><Words>{name}</Words>:</span>
      <Answer text={words} isComing={state === 'coming'} />
      {state !== 'coming' && words !== '' && <Copy text={words} />}
      {state !== 'coming' && one.bill !== undefined && <ReplyBill bill={one.bill} />}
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
            <span className="said-caret" />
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
function AsWritten({ text }: { text: string }) {
  const blocks = useMemo(() => inBlocks(text), [text])
  const [isAll, setAll] = useState(false)
  if (text === '') return null
  const shown = isAll ? blocks : blocks.slice(0, FIRST)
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

/** Copies the answer as it was written, with its signs for bold, code and tables. */
function Copy({ text }: { text: string }) {
  return (
    <span className="said-copy">
      <IconButton
        icon="docs"
        label="Copy the answer"
        size={26}
        onPress={() => {
          copyHere(text).then(
            () => toast({ text: 'Copied', icon: 'check' }),
            () => toast({ text: 'It couldn’t be copied', note: 'Mark the words with the pointer, and press ⌘C.', wrong: true }),
          )
        }}
      />
    </span>
  )
}
