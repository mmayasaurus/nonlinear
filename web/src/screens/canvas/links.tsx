import type { ComponentProps } from 'react'
import { Button, IconButton } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { CanvasLink } from '../../wire/CanvasLink.ts'
import { Problem, useSending } from '../panes/sending.tsx'
import type { LinkRow } from './places.tsx'

/** Where a canvas is linked, each with a way to end that. */
export function Links({ links, onTakeOff, onAdd, onClose, returnTo, off }: {
  links: readonly LinkRow[]
  onTakeOff: (link: CanvasLink) => Promise<unknown>
  onAdd: () => void
  onClose: () => void
  returnTo: ComponentProps<typeof Dialog>['returnTo'] & {}
  off: string | undefined
}) {
  const list = useNextLine()
  const { send, stateOf } = useSending()
  return (
    <Dialog
      title="Linked places"
      sub="They always show the newest version. Nobody else sees this canvas."
      isOpen
      width={480}
      onClose={onClose}
      returnTo={returnTo}
      actions={
        <>
          <Button icon="plus" off={off} onPress={onAdd}>Link to…</Button>
          <Button look="primary" onPress={onClose}>Done</Button>
        </>
      }
    >
      {links.length === 0
        ? <Empty title="Not linked yet">Link it to an issue, and a card there opens this canvas.</Empty>
        : (
          <ul className="canvas-links" ref={list}>
            {links.map(({ link, name, href }) => {
              const key = JSON.stringify(link)
              return (
                <li key={key} data-key={key}>
                  <span>{href === undefined ? <Words>{name}</Words> : <TextLink href={href}><Words>{name}</Words></TextLink>}</span>
                  <IconButton icon="close" iconSize={12} label={`Remove link to ${name}`} off={off} isPending={stateOf(key).isSending} onPress={() => { send(key, async () => { await onTakeOff(link) }) }} />
                  <Problem>{stateOf(key).problem}</Problem>
                </li>
              )
            })}
          </ul>
        )}
    </Dialog>
  )
}
