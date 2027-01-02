import { use, useState } from 'react'
import { FromOutside } from '../../icons/marks.tsx'
import { whileAway } from '../../parts/away.ts'
import { Button, IconButton } from '../../parts/button.tsx'
import { textOf } from '../../parts/drafts.ts'
import { FieldAsk } from '../../parts/field-ask.tsx'
import { Field } from '../../parts/field.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Leads, webAddress } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { AllOff, StillWrites } from '../../parts/off.tsx'
import type { WebLink } from '../../wire/WebLink.ts'
import { Goes, Part } from './pieces.tsx'
import { isOnItsWay, placeOf, type Writing } from './props.ts'
import { SavingNote } from './saving.tsx'

interface WebLinksProps {
  answer: readonly WebLink[] | undefined
  problem: string | undefined
  again: () => void
  writing: Writing
  onAdd: (address: URL, close: () => void, restore?: import('../../store/store.ts').Unsaved['linkInTrash']) => void
  onRemove: (id: number) => void
}

// Check the address as typed. URL alone fixes up spaces, slashes and empty sign-ins.
function addressError(text: string, address: URL | undefined) {
  if (!text) return undefined
  const host = /^https?:\/\/([^/?#]*)/.exec(text)?.[1]
  if (host === undefined) return 'Start the web address with https:// or http://.'
  if (host.includes('@')) return 'Remove the sign-in from the web address.'
  if (/\p{White_Space}/u.test(text)) return 'Remove spaces from the web address.'
  if (text.includes('\\')) return 'Use forward slashes instead of backslashes.'
  if (/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(text)) return 'Remove hidden control characters from the web address.'
  if (!host || !address) return 'Check the site name and port in the web address.'
  if (new TextEncoder().encode(text).length > 8192) return 'Use a shorter web address. The limit is 8,192 bytes.'
  return undefined
}

export function WebLinks({ answer, problem, again, writing, onAdd, onRemove }: WebLinksProps) {
  const off = use(AllOff)
  const [open, setOpen] = useState(false)
  const url = textOf(writing, 'web link')
  const title = textOf(writing, 'link title')
  const trimmed = url.trim()
  const address = webAddress(trimmed)
  const error = addressError(trimmed, address)
  const change = (field: string, text: string) => {
    if (writing.saving['web link']?.state === 'refused') writing.onLeave('web link')
    writing.write(field, text)
  }
  const saving = writing.saving['web link']
  const restore = saving?.state === 'refused' && saving.sent === url ? saving.linkInTrash : undefined
  const note = restore && saving?.state === 'refused' ? <p role="status"><Words>{saving.says}</Words> <Words>{restore.title}</Words></p> : <SavingNote place="web link" writing={writing} isWriting />
  const add = (
    <StillWrites>
      <FieldAsk
        title="Add web link"
        button={<Button look="quiet" size="small" icon="plus">{url || title ? 'Resume web link' : 'Add web link'}</Button>}
        isOpen={open}
        onOpenChange={setOpen}
        answers={(close) => <>
          <Button look="quiet" onPress={close}>Cancel</Button>
          <Button look="primary" off={off} isDisabled={!address || !!error} isPending={isOnItsWay(writing, 'web link')} onPress={() => {
            if (address && !error) onAdd(address, close, restore)
          }}>{restore ? 'Restore link' : 'Add link'}</Button>
        </>}
      >
        <Field off={off} label="Web address" value={url} error={error} onChange={(text) => { change('web link', text) }} />
        <Field off={off} label="Link title (optional)" value={title} onChange={(text) => { change('link title', text) }} />
        {note}
      </FieldAsk>
    </StillWrites>
  )
  return (
    <Part name="Web links" add={add}>
      {problem ? (
        <AllOff value={undefined}>
          <Goes>
            <span role="alert" className="issue-note"><Words>{problem}</Words></span>
            <Button look="quiet" size="small" off={whileAway(off)} onPress={again}>Try again</Button>
          </Goes>
        </AllOff>
      ) : answer === undefined && <span role="status" className="issue-note">Loading web links…</span>}
      <ul ref={useNextLine()} className="issue-lines">
        {answer?.map((link) => (
          <li className="issue-other issue-web-link" key={link.id} data-key={link.id} tabIndex={-1}>
            <Leads className="issue-other-link" href={webAddress(link.url)?.href ?? ''}>
              <span className="issue-other-title">
                {link.title && link.title !== link.url && <><Words>{link.title}</Words><br /></>}
                <Words>{link.url}</Words>
              </span>
              {link.outside && <FromOutside />}
            </Leads>
            <IconButton icon="trash" label={`Remove web link, ${link.title || link.url}`}
              isPending={isOnItsWay(writing, placeOf('link', link.id))}
              onPress={() => { onRemove(link.id) }} />
            <SavingNote place={placeOf('link', link.id)} writing={writing} />
          </li>
        ))}
      </ul>
      {!open && note}
    </Part>
  )
}
