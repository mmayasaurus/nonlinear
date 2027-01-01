import { useEffect, useEffectEvent, useState } from 'react'
import { useCalledNow, useStore } from '../../store/hooks.tsx'
import { Icon } from '../../icons/icon.tsx'
import { Button, IconButton, MayBeOff } from '../button.tsx'
import { Dialog } from '../dialog.tsx'
import { Words } from '../long-words.tsx'
import { quoteLabel, type CodeQuote, type ParsedCodeQuote } from './code-quote.ts'

// Compact code quote tags above the input box and inside sent owner messages (CodeChat.png),
// plus the confirmation dialog when quoting a file that may hold passwords.

export interface DraftQuoteTagsProps {
  quotes: readonly CodeQuote[]
  onRemove: (key: string) => void
  onOpen?: ((quote: CodeQuote) => void) | undefined
}

/** Removable quote pills rendered above the chat or room text box ("claims.rs, lines 41 to 46 ×"). */
export function DraftQuoteTags({ quotes, onRemove, onOpen }: DraftQuoteTagsProps) {
  if (quotes.length === 0) return null
  return (
    <ul className="squote-drafts" aria-label="Quoted code">
      {quotes.map((quote) => {
        const tagText = quoteLabel(quote)
        return (
          <li key={quote.key} className="squote-pill">
            {onOpen ? (
              <MayBeOff className="squote-pill-open" onPress={() => { onOpen(quote) }}>
                <Icon name="code" size={14} color="acc" />
                <span><Words>{tagText}</Words></span>
              </MayBeOff>
            ) : (
              <span className="squote-pill-static">
                <Icon name="code" size={14} color="acc" />
                <span><Words>{tagText}</Words></span>
              </span>
            )}
            <IconButton
              icon="close"
              iconSize={11}
              size={26}
              label={`Remove quote ${tagText}`}
              onPress={() => { onRemove(quote.key) }}
            />
          </li>
        )
      })}
    </ul>
  )
}

export interface MessageQuoteTagsProps {
  quotes: readonly ParsedCodeQuote[]
  onOpen?: ((quote: ParsedCodeQuote) => void) | undefined
}

/** Clickable file/line tags shown above an owner's sent message words; pressing opens the file
    in the sidebar at those lines. */
export function MessageQuoteTags({ quotes, onOpen }: MessageQuoteTagsProps) {
  const [opened, open] = useState<ParsedCodeQuote>()
  if (quotes.length === 0) return null
  return (
    <div className="squote-sent" aria-label="Quoted lines">
      {quotes.map((quote, index) => {
        const tagText = quoteLabel(quote)
        if (!onOpen) {
          return (
            <span key={`${quote.path}-${String(index)}`} className="squote-tag">
              <Icon name="code" size={13} color="acc" />
              <span><Words>{tagText}</Words></span>
            </span>
          )
        }
        return (
          <MayBeOff
            key={`${quote.path}-${String(index)}`}
            className="squote-tag squote-tag-button"
            onPress={() => { open(quote) }}
          >
            <Icon name="code" size={13} color="acc" />
            <span><Words>{tagText}</Words></span>
          </MayBeOff>
        )
      })}
      {opened && onOpen && (opened.issue && opened.folder
        ? <SentLines key={JSON.stringify([opened.issue, opened.folder, opened.path, opened.from, opened.to])} quote={opened} onOpen={onOpen} close={() => { open(undefined) }} />
        : <AsSent quote={opened} close={() => { open(undefined) }} />)}
    </div>
  )
}

// A sidebar can now be showing an entirely different issue. Only follow a
// folder named in the message, and let the server check the file as usual.
function SentLines({ quote, onOpen, close }: { quote: ParsedCodeQuote; onOpen: (quote: ParsedCodeQuote) => void; close: () => void }) {
  const store = useStore()
  const id = useCalledNow(quote.issue ?? '')
  const { folder, path, from, to, code } = quote
  const [now, show] = useState<string | null>()
  const follow = useEffectEvent(() => { close(); onOpen(quote) })
  useEffect(() => {
    if (!id || !folder) return
    let here = true
    store.call({ window: { code_file: { id, folder, path, was: null, against: 'start', anyway: false } } }).then(
      (file) => {
        if (!here) return
        const text = file.kind === 'text' || file.kind === 'generated' ? file.now?.replace(/\r\n?/g, '\n') ?? null : null
        const lines = from ? text?.split('\n').slice(from - 1, to).join('\n') : text?.replace(/\n$/, '')
        if (lines === code) {
          follow()
        } else show(text)
      },
      () => { if (here) show(null) },
    )
    return () => { here = false }
  }, [store, id, folder, path, from, to, code])
  return now === undefined ? null : <AsSent quote={quote} now={now} close={close} />
}

function AsSent({ quote, now, close }: { quote: ParsedCodeQuote; now?: string | null; close: () => void }) {
  return (
    <Dialog isOpen width={now == null ? 540 : 900} title={quoteLabel(quote)} onClose={close}
      actions={<Button onPress={close}>Close</Button>}>
      <p>{now === undefined ? 'This quote has no work folder, so only the sent lines are shown.' : now === null
        ? 'The file or work folder is unavailable, so only the sent lines are shown.'
        : 'These lines have changed since you sent them.'}</p>
      <div className="squote-compare">
        <section><h3>As sent</h3><pre>{quote.code}</pre></section>
        {now != null && <section><h3>Now</h3><pre>{now}</pre></section>}
      </div>
    </Dialog>
  )
}

export interface SecretQuoteDialogProps {
  /** Path of the file waiting for confirmation, or `null` when closed. */
  filePath: string | null
  /** Name of the external company if chatting with a company's model (e.g. "Anthropic"). */
  company?: string | undefined
  onConfirm: () => void
  onCancel: () => void
}

/** Confirms before quoting a file that may hold passwords or private keys. */
export function SecretQuoteDialog({ filePath, company, onConfirm, onCancel }: SecretQuoteDialogProps) {
  if (filePath === null) return null
  const destination =
    company !== undefined && company !== ''
      ? `The quoted lines will be sent to ${company} when you send this message.`
      : 'Anyone reading this conversation will see the quoted lines when you send this message.'
  return (
    <Dialog
      isOpen
      role="alertdialog"
      stays
      width={460}
      title="This file may hold passwords"
      onClose={onCancel}
      actions={
        <>
          <Button onPress={onCancel}>Cancel</Button>
          <Button look="danger" onPress={onConfirm}>Quote anyway</Button>
        </>
      }
    >
      <p>
        <strong><Words>{filePath}</Words></strong> may contain passwords, keys or other secrets.
      </p>
      <p><Words>{destination}</Words></p>
    </Dialog>
  )
}
