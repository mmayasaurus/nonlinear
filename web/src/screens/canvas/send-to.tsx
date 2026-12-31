import { useRef, useState, type ComponentProps, type ReactElement } from 'react'
import type { IconName } from '../../icons/icons.ts'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuSection } from '../../parts/menu.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Problem, useSending } from '../panes/sending.tsx'
import { WhatToTake, type Part } from './take.tsx'

// "Send to…". Where something can go is a list that the page is given, so a new kind of place, such as a
// room, is another entry in `useDestinations` in live.tsx, and nothing changes here.

/** What goes there. */
export interface ToSend {
  part: Part
  /** The picture as it is now, kept by the server already. */
  picture: { name: string; sha: string }
  /** What the owner wrote. It can be empty. */
  text: string
  /** The place also shows the canvas from now on, always as it is then. */
  isLinked: boolean
}

export interface Destination {
  /** Its own among all of them: "issue TST-14". */
  id: string
  name: string
  /** Smaller, below the name. */
  note?: string | undefined
  icon: IconName | ReactElement
  /** The title that it stands under: "Issues". */
  group: string
  /** What a link does there. `null`: there is nothing that could show one. */
  linked: string | null
  /** Sends it. It breaks with the reason in words for the owner. */
  send: (what: ToSend) => Promise<unknown>
}

export function SendTo({ startsLinked, parts, first, draw, keep, places, onFind, drafting, onSent, onClose, returnTo, off }: {
  /** Somebody came to link it, and not to send a picture. */
  startsLinked: boolean
  parts: readonly Part[]
  first: Part
  draw: ComponentProps<typeof WhatToTake>['draw']
  /** Hands the picture to the server. */
  keep: (picture: Blob) => Promise<string>
  /** Those that fit what was typed last. */
  places: readonly Destination[]
  onFind: (typed: string) => void
  /** Its draft is `send`. */
  drafting: Drafting
  onSent: (to: Destination, what: ToSend) => void
  onClose: () => void
  returnTo: ComponentProps<typeof Dialog>['returnTo'] & {}
  off: string | undefined
}) {
  const [part, setPart] = useState(first)
  const [to, setTo] = useState<Destination | null>(null)
  const [way, setWay] = useState<'now' | 'linked'>(startsLinked ? 'linked' : 'now')
  const chooser = useRef<HTMLSpanElement>(null)
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('send')
  const text = drafting.drafts['send']?.text ?? ''
  const canLink = to !== null && to.linked !== null && (part.ids === null || part.thing !== null)
  const isLinked = way === 'linked' && canLink
  const sendIt = () => {
    if (!to) return
    send('send', async () => {
      const name = part.ids === null ? 'canvas.png' : `${part.name.replace(/[“”/:\\]/g, '').trim() || 'design'}.png`
      const what: ToSend = { part, picture: { name, sha: await keep(await draw(part)) }, text: text.trim(), isLinked }
      await to.send(what)
      onSent(to, what)
    }, () => {
      drafting.putAway('send', text)
      onClose()
    })
  }
  const groups = [...new Set(places.map(({ group }) => group))]
  return (
    <Dialog
      title="Send to"
      isOpen
      width={480}
      onClose={onClose}
      returnTo={returnTo}
      actions={
        <>
          <Button onPress={onClose}>Cancel</Button>
          <Button look="primary" isDisabled={to === null} isPending={isSending} off={off} onPress={sendIt}>Send</Button>
        </>
      }
    >
      <div className="canvas-form">
        <WhatToTake {...{ parts, draw }} value={part} onChange={setPart} />
        <div className="canvas-form-line">
          <span>To</span>
          <span ref={chooser}>
            <Menu
              label="Who or what gets it"
              side="bottom start"
              width={400}
              search="Find an issue or an agent"
              onSearch={onFind}
              filter={false}
              nothing="No matches"
              button={<Button {...(to && { icon: to.icon })}>{to ? to.name : 'Choose where…'}</Button>}
            >
              {groups.map((group) => (
                <MenuSection key={group} title={group}>
                  {places.filter((one) => one.group === group).map((one) => (
                    <MenuItem key={one.id} text={one.name} icon={one.icon} note={one.note === undefined ? undefined : <Words>{one.note}</Words>} onAction={() => { setTo(one) }}><Words>{one.name}</Words></MenuItem>
                  ))}
                </MenuSection>
              ))}
            </Menu>
          </span>
        </div>
        {canLink && (
          <div className="canvas-form-line">
            <span>Send</span>
            <div>
              <Segments label="What it shows" size="medium" choices={[{ id: 'now', name: 'As it is now' }, { id: 'linked', name: 'Linked' }]} value={way} onChange={setWay} />
              <p>{isLinked ? to.linked : 'A picture. Later changes to the canvas don’t show there.'}</p>
            </div>
          </div>
        )}
        <Field label="Message (optional)" look="medium" lines={2} value={text} onChange={(now) => { drafting.write('send', now) }} />
        <Problem>{problem}</Problem>
      </div>
    </Dialog>
  )
}
