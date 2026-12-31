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
  onAdd: (address: URL, close: () => void) => void
  onRemove: (id: number) => void
}

export function WebLinks({ answer, problem, again, writing, onAdd, onRemove }: WebLinksProps) {
  const off = use(AllOff)
  const [open, setOpen] = useState(false)
  const url = textOf(writing, 'web link')
  const title = textOf(writing, 'link title')
  const address = webAddress(url.trim())
  const invalid = url.trim() !== '' && (!address || !!address.username || !!address.password)
  const change = (field: string, text: string) => {
    if (writing.saving['web link']?.state === 'refused') writing.onLeave('web link')
    writing.write(field, text)
  }
  const note = <SavingNote place="web link" writing={writing} isWriting />
  const add = (
    <StillWrites>
      <FieldAsk
        title="Add web link"
        button={<Button look="quiet" size="small" icon="plus">{url || title ? 'Resume web link' : 'Add web link'}</Button>}
        isOpen={open}
        onOpenChange={setOpen}
        answers={(close) => <>
          <Button look="quiet" onPress={close}>Cancel</Button>
          <Button look="primary" off={off} isDisabled={!address || invalid} isPending={isOnItsWay(writing, 'web link')} onPress={() => {
            if (address && !invalid) onAdd(address, close)
          }}>Add link</Button>
        </>}
      >
        <Field off={off} label="Web address" value={url} error={invalid && 'Use a web address starting with https:// or http://, without a sign-in.'} onChange={(text) => { change('web link', text) }} />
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
          <li className="issue-other" key={link.id} data-key={link.id} tabIndex={-1}>
            <Leads className="issue-other-link" href={webAddress(link.url)?.href ?? ''}>
              <span className="issue-other-title">
                {link.title && link.title !== link.url && <><Words>{link.title}</Words><br /></>}
                <Words>{link.url}</Words>
              </span>
              {link.outside && <FromOutside />}
            </Leads>
            <SavingNote place={placeOf('link', link.id)} writing={writing} />
            <IconButton icon="trash" label={`Remove web link, ${link.title || link.url}`}
              isPending={isOnItsWay(writing, placeOf('link', link.id))}
              onPress={() => { onRemove(link.id) }} />
          </li>
        ))}
      </ul>
      {!open && note}
    </Part>
  )
}
