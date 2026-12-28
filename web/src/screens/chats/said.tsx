import { memo, useMemo, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { toast } from '../../parts/toast.tsx'
import type { ChatFile } from '../../wire/ChatFile.ts'
import type { ChatSaid } from '../../wire/ChatSaid.ts'
import { inBlocks, inPieces, wholeInPieces } from './in-pieces.ts'

interface SaidProps {
  one: ChatSaid
  /** The model of the chat, if the message doesn't name its own. */
  model: string
  /** What a message that waits is waiting for. */
  waitsFor: string
  isLast: boolean
  pictureOf?: ((file: ChatFile) => string | undefined) | undefined
}

/** One message. The owner's stands at the right, on a ground of its own. */
export const Said = memo(function Said({ one, model, waitsFor, isLast, pictureOf }: SaidProps) {
  const { by, words, state } = one
  if (by === 'note') {
    return (
      <li className="said-note">
        <Words>{words}</Words>
      </li>
    )
  }
  if (by === 'owner') {
    return (
      <li className="said-owner">
        <span className="unseen">You:</span>
        <div className="said-ground">
          {one.files.map((file) => <Along key={file.id} file={file} src={pictureOf?.(file)} />)}
          <AsWritten text={words} />
        </div>
        {state === 'waits' && <p className="said-state">{waitsFor}</p>}
      </li>
    )
  }
  const name = one.model ?? model
  return (
    <li className="said-model" aria-busy={state === 'coming' || undefined}>
      <span className="unseen"><Words>{name}</Words>:</span>
      {state === 'coming' ? <Coming text={words} /> : <Whole text={words} />}
      {state !== 'coming' && words !== '' && <Copy text={words} />}
      {!isLast && (state === 'stopped' || typeof state === 'object') && <p className="said-state">Stopped here</p>}
    </li>
  )
})

/** Read once, and then never again as long as its text is the same. */
const Part = memo(Markdown)

function Whole({ text }: { text: string }) {
  const parts = useMemo(() => wholeInPieces(text), [text])
  return <div className="said-parts">{parts.map((part, i) => <Part key={i} text={part} />)}</div>
}

/** What is just being written. What is finished of it is read once. The rest stands below as it
    is written, so a long answer doesn't make the page stand still. */
function Coming({ text }: { text: string }) {
  const { done, coming } = inPieces(text)
  const blocks = inBlocks(coming)
  return (
    <div className="said-parts">
      {done.map((part, i) => <Part key={i} text={part} />)}
      <div className="said-coming">
        {blocks.slice(0, -1).map((block, i) => <Block key={i} text={block} />)}
        <div className="said-block">
          <Words>{blocks.at(-1) ?? ''}</Words>
          <span className="said-caret" />
        </div>
      </div>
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
        <Button look="text" onPress={() => { setAll(true) }}>
          Show all of it
        </Button>
      )}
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
      <span>{bytes(size)}</span>
    </span>
  )
}

/** "4 KB", as the Mac counts it. */
export function bytes(size: number): string {
  if (size < 1000) return `${String(size)} bytes`
  if (size < 999_500) return `${String(Math.round(size / 1000))} KB`
  return `${(size / 1e6).toFixed(1).replace(/\.0$/, '')} MB`
}

// `async`, so that it is also a no if the page may not do that at all.
const copyHere = async (text: string) => {
  await navigator.clipboard.writeText(text)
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
