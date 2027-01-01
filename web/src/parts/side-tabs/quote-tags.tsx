import { Fragment, useState } from 'react'
import { beginningOf } from '../../screens/canvas/said.ts'
import { CodeLine } from '../../screens/code/changes.tsx'
import type { OpenQuote } from './talk-sidebar.ts'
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
            {onOpen && quote.issue && quote.folder ? (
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
  onOpen?: OpenQuote | undefined
}

/** Clickable file/line tags shown above an owner's sent message words; pressing opens the file
    in the sidebar at those lines. */
export function MessageQuoteTags({ quotes, onOpen }: MessageQuoteTagsProps) {
  const [opened, open] = useState<{ quote: ParsedCodeQuote; now?: string | null; failed?: boolean }>()
  const check = (quote: ParsedCodeQuote) => {
    if (!quote.issue || !quote.folder) open({ quote })
    else onOpen?.(quote, (result) => { open({ quote, ...result }) })
  }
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
            onPress={() => { check(quote) }}
          >
            <Icon name="code" size={13} color="acc" />
            <span><Words>{tagText}</Words></span>
          </MayBeOff>
        )
      })}
      {opened && <AsSent {...opened} close={() => { open(undefined) }} retry={() => { open(undefined); check(opened.quote) }} />}
    </div>
  )
}

function Excerpt({ text }: { text: string }) {
  const lines = beginningOf(text, 16000).split('\n').slice(0, 200)
  return <pre>{lines.map((body, i) => <Fragment key={i}>{i > 0 && '\n'}<CodeLine body={body} color={false} /></Fragment>)}{lines.join('\n') !== text && '…'}</pre>
}

function AsSent({ quote, now, failed, close, retry }: { quote: ParsedCodeQuote; now?: string | null; failed?: boolean; close: () => void; retry: () => void }) {
  return (
    <Dialog isOpen width={now == null ? 540 : 900} title={quoteLabel(quote)} onClose={close}
      actions={<><Button onPress={close}>Close</Button>{failed && <Button look="primary" onPress={retry}>Try again</Button>}</>}>
      <p>{failed ? 'The file can’t be checked right now, so only the sent lines are shown.'
        : now === undefined ? 'This quote has no work folder, so only the sent lines are shown.'
        : now === null ? 'The file or work folder is unavailable, so only the sent lines are shown.'
        : 'These lines have changed since you sent them.'}</p>
      <div className="squote-compare">
        <section><h3>As sent</h3><Excerpt text={quote.code} /></section>
        {now != null && <section><h3>{quote.side === 'before' ? 'Before' : 'Now'}</h3><Excerpt text={now} /></section>}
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
