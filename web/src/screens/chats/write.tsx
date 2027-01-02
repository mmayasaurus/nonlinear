import { use, useMemo, useRef, type ReactNode } from 'react'
import { FileTrigger } from 'react-aria-components/FileTrigger'
import { InputContext } from 'react-aria-components/Input'
import { Icon } from '../../icons/icon.tsx'
import { sendKeyHint, sendsHere } from '../../keys.ts'
import { Button, IconButton } from '../../parts/button.tsx'
import { textOf } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { AllOff } from '../../parts/off.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useSendGuard, useSendWith } from '../../parts/send-with.ts'
import { composeWithQuotes, readQuotesDraft, removeQuoteFromDraft, removeSentQuotesFromDraft, type CodeQuote } from '../../parts/side-tabs/code-quote.ts'
import { DraftQuoteTags } from '../../parts/side-tabs/quote-tags.tsx'
import { inSmallWindow, isTextPaste, mayAttach, pastedFiles, taken } from '../files/drop.tsx'
import { plainSize } from '../files/kinds.ts'
import { Goes, useKeepsFocus } from './keeps-focus.tsx'
import type { ChatSaid } from '../../wire/ChatSaid.ts'
import { useMessage } from './message.tsx'
import { WORDS, type ChatDoes, type ChatSaving, type ChatWriting, type GoingAlong } from './props.ts'

interface WriteProps {
  said?: readonly ChatSaid[]
  /** The model. */
  to: string
  writing: ChatWriting
  files: readonly GoingAlong[]
  saving: ChatSaving
  /** An answer is on its way, so there is something to stop. */
  isBusy: boolean
  /** Why nothing can be sent now. What is written stays. */
  notNow: string | undefined
  /** Shared with whatever else sends here, so that two presses never send twice. */
  guard?: ReturnType<typeof useSendGuard>
  /** This model takes no pictures. */
  noPictures: boolean
  textOnly?: boolean
  /** The model and how it is set. */
  tune: ReactNode
  /** Where the words go, what the model can do and what it costs. */
  foot: ReactNode
  /** Another chat with a model that sees pictures. */
  onAskOther?: (() => void) | undefined
  onOpenQuote?: ((quote: CodeQuote) => void) | undefined
  onPasteText?: ((text: string) => void) | undefined
  does: Pick<ChatDoes, 'onSay' | 'onStop' | 'onAddFiles' | 'onLeaveOut'>
}

/** Why what stands in the line can't go anywhere yet. */
export function whyHeld(files: readonly GoingAlong[]): string | undefined {
  if (files.some(({ state }) => state === 'sending')) return 'Not before the files are here'
  return files.some(({ state }) => state !== 'here') ? 'Leave out the file that didn’t get here' : undefined
}

export const TEXT_ONLY = 'This chat only accepts text. Paste the part you want to discuss.'

/** The line to write in, with what goes along above it. */
export function Write({ said = [], to, writing, files, saving, isBusy, notNow, guard: shared, noPictures, textOnly, tune, foot, onAskOther, onOpenQuote, onPasteText, does }: WriteProps) {
  const field = useRef<HTMLTextAreaElement>(null)
  const message = useMessage(writing, field, said)
  const around = use(AllOff)
  const sendWith = useSendWith('enter')
  const text = textOf(writing, WORDS)
  const quotes = useMemo(() => readQuotesDraft(writing), [writing])
  const isSaving = saving.say?.isSaving ?? false
  const pictures = noPictures ? files.filter(({ isPicture }) => isPicture) : []
  const isEmpty = text.trim() === '' && files.length === 0 && quotes.length === 0
  const why =
    notNow ??
    (textOnly && files.length ? 'Remove the files or switch to a model that accepts them.' : undefined) ??
    (pictures.length > 0 ? `${to} reads text only` : undefined) ??
    whyHeld(files)

  const isNothing = isEmpty && why === undefined && around === undefined
  const sending = useKeepsFocus<HTMLDivElement>(isNothing, () => field.current)
  const own = useSendGuard(isSaving)
  const guard = shared ?? own

  const send = () => {
    // A key sends as little as the button does.
    if (isEmpty || isSaving || why !== undefined || around !== undefined) return
    guard.run(() => {
      const sentText = composeWithQuotes(quotes, text)
      const started = does.onSay(sentText, () => {
        writing.takeOut(WORDS, text)
        removeSentQuotesFromDraft(writing, quotes)
      })
      // The button turns itself off when the field is empty again.
      if (started !== false) field.current?.focus()
      return started
    })
  }

  return (
    <div
      className="chat-write"
      onPaste={(event) => {
        // The settings hang on a button in here, and what is pasted there isn't for the message.
        if (inSmallWindow(event.target)) return
        if (isTextPaste(event.target, event.clipboardData)) {
          const pastedText = event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')
          if (pastedText.length > 0) onPasteText?.(pastedText)
          message.paste(event)
          return
        }
        const { files: pasted, folders } = taken(event.clipboardData)
        if (pasted.length === 0 && folders === 0) return
        event.preventDefault()
        if (mayAttach(pasted, folders, textOnly ? TEXT_ONLY : around)) does.onAddFiles(pastedFiles(pasted))
      }}
    >
      {message.pieces}
      <div role="status">
      {pictures.length > 0 && (
        <Goes returnTo={() => field.current}>
        <div className="chat-cannot">
          <strong><Words>{to}</Words> reads text only.</strong> {pictures.length === 1 ? 'The picture can’t go along.' : 'The pictures can’t go along.'}
          <div>
            {onAskOther && <Button size="snug" onPress={onAskOther}>Ask a model that sees pictures…</Button>}
            <Button
              size="snug"
              onPress={() => {
                for (const { key } of pictures) does.onLeaveOut(key)
                field.current?.focus()
              }}
            >
              {pictures.length === 1 ? 'Leave the picture out' : 'Leave the pictures out'}
            </Button>
          </div>
        </div>
        </Goes>
      )}
      </div>
      {(quotes.length > 0 || files.length > 0) && (
        <>
          <DraftQuoteTags quotes={quotes} onRemove={(key) => { removeQuoteFromDraft(writing, key) }} onOpen={onOpenQuote} />
          {files.length > 0 && <Goes returnTo={() => field.current}><Files files={files} noPictures={noPictures} onLeaveOut={does.onLeaveOut} /></Goes>}
        </>
      )}
      <div
        onKeyDown={(event) => {
          if (typeof Node !== 'undefined' && event.target instanceof Node && !event.currentTarget.contains(event.target)) return
          message.recall(event)
          if (!sendsHere(event, sendWith)) return
          event.preventDefault()
          if (!event.repeat) send()
        }}
      >
        <Field
          label={`Write to ${to}`}
          hideLabel
          placeholder={`Write to ${to}`}
          hint={sendKeyHint(sendWith)}
          lines={1}
          inputRef={field}
          value={message.visible}
          onChange={message.onChange}
          end={
            <>
              {tune}
              {!textOnly && <Goes returnTo={() => field.current}><AddFile onAdd={does.onAddFiles} /></Goes>}
              {isBusy && (
                <Goes returnTo={() => field.current}>
                  <Button size="medium" label="Stop" keys="Esc" aria-keyshortcuts="Escape" isPending={saving.stop?.isSaving ?? false} onPress={() => { does.onStop(); field.current?.focus() }}>
                    <span className="chat-stop" title="Stop (Esc)" />
                  </Button>
                </Goes>
              )}
              {(!isBusy || !isEmpty) && (
                <Goes returnTo={() => field.current}>
                  <div ref={sending} className="chat-goes">
                    <Button look="primary" label="Send" icon="send" isDisabled={isNothing} isPending={isSaving} off={why} onPress={send}>
                      {null}
                    </Button>
                  </div>
                </Goes>
              )}
            </>
          }
        />
      </div>
      <Refused isKept>{saving.say?.refused}</Refused>
      {isBusy && <Refused what="Not stopped.">{saving.stop?.refused}</Refused>}
      <div className="chat-foot">{foot}</div>
    </div>
  )
}

/** Opens the Mac's window to choose files. Its hidden input is one of React Aria's, and inside a
    `Field` it would take the field's text for its own. So it is told that there is none. */
function AddFile({ onAdd }: { onAdd: (files: File[]) => void }) {
  return (
    <InputContext value={null}>
      <FileTrigger
        allowsMultiple
        onSelect={(files) => {
          if (files?.length) onAdd([...files])
        }}
      >
        <IconButton icon="clip" label="Add a file" size={28} />
      </FileTrigger>
    </InputContext>
  )
}

function Files({ files, noPictures, onLeaveOut }: { files: readonly GoingAlong[]; noPictures: boolean; onLeaveOut: (key: string) => void }) {
  const list = useNextLine()
  return (
    <ul ref={list} className="chat-along" aria-label={files.some((file) => file.check) ? 'Attachments' : 'Goes along'}>
      {files.map(({ key, name, size, isPicture, state, check }) => {
        const isWrong = typeof state === 'object' || (noPictures && isPicture)
        return (
          <li key={key} data-key={key} data-wrong={isWrong || undefined}>
            <Icon name={isWrong ? 'blocked' : isPicture ? 'proof' : 'text'} size={16} />
            <span>
              <strong><Words>{name}</Words></strong>{' '}
              {state === 'sending' ? 'On its way…' : typeof state === 'object' ? <Words>{state.refused}</Words> : noPictures && isPicture ? 'can’t go along' : check ? 'only if changed' : isPicture ? 'picture' : plainSize(size)}
            </span>
            <IconButton icon="close" iconSize={12} label={`Leave out ${name}`} size={26} onPress={() => { onLeaveOut(key) }} />
          </li>
        )
      })}
    </ul>
  )
}
