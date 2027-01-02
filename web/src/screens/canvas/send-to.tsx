import { useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import type { IconName } from '../../icons/icons.ts'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuSection } from '../../parts/menu.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Problem, useSending } from '../panes/sending.tsx'
import { fileNameOf, WhatToTake, type Part } from './take.tsx'

/** What goes there. */
export interface ToSend {
  part: Part
  /** The picture as it is now, which the server has then. A card on an issue needs none. `change`: the last
      one that is in it. */
  getPicture: () => Promise<{ name: string; sha: string; words: string; change: number; look: ProjectLook | null }>
  /** Does one step of the sending. If a later one fails and somebody presses Send again, what is done is done,
      and nothing is said or attached twice. */
  once: (step: string, act: () => Promise<unknown>) => Promise<void>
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
  wholeOnly?: boolean
  /** Sends it. It breaks with the reason in words for the owner. */
  send: (what: ToSend) => Promise<unknown>
}

export function SendTo({ check, startsLinked, parts, first, draw, keep, seen, look, places, nothing, foot, onFind, drafting, onSent, onClose, returnTo, off }: {
  /** Somebody came to link it, and not to send a picture. */
  check: (part: Part) => string | undefined
  startsLinked: boolean
  parts: readonly Part[]
  first: Part
  draw: ComponentProps<typeof WhatToTake>['draw']
  /** Hands the picture to the server. */
  keep: (picture: Blob) => Promise<string>
  /** The last change of the server's that is on the drawing. */
  seen: () => number
  look: ProjectLook | null
  /** Those that fit what was typed last. */
  places: readonly Destination[]
  /** What to say if nothing fits. */
  nothing?: string | undefined
  foot?: ReactNode
  onFind: (typed: string, open: boolean) => void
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
  /** What was done already of sending this part to this place. */
  const done = useRef({ of: '', steps: new Map<string, unknown>() })
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('send')
  const text = drafting.drafts['send']?.text ?? ''
  const canLink = to !== null && to.linked !== null && (part.ids === null || part.thing !== null)
  const isLinked = way === 'linked' && canLink
  const needsWhole = to?.wholeOnly === true && part.ids !== null
  const sendIt = () => {
    if (!to || needsWhole) return
    send('send', async () => {
      const of = JSON.stringify([to.id, part.id, isLinked])
      if (done.current.of !== of) done.current = { of, steps: new Map() }
      const { steps } = done.current
      const kept = async <T,>(step: string, act: () => Promise<T>): Promise<T> => {
        if (!steps.has(step)) steps.set(step, await act())
        return steps.get(step) as T
      }
      const words = text.trim()
      const what: ToSend = {
        part, text: words, isLinked,
        getPicture: () => kept('picture', async () => {
          const change = seen()
          const { picture, words } = await draw(part)
          return { name: `${part.ids === null ? 'canvas' : fileNameOf(part.name, 'design')}.png`, sha: await keep(picture), words, change, look }
        }),
        // A retry with new words sends another message. The picture and link are still the same.
        once: async (step, act) => { await kept(step === 'message' ? `message ${words}` : `send ${step}`, act) },
      }
      // The place as it is now, and not as it was when it was chosen.
      await (places.find(({ id }) => id === to.id) ?? to).send(what)
      onSent(to, what)
    }, () => {
      drafting.putAway('send', text)
      onClose()
    })
  }
  const summary = to?.group === 'Chats' ? check(part) : undefined
  const groups = [...new Set(places.map(({ group }) => group))]
  return (
    <Dialog
      title="Send to"
      isOpen
      width={480}
      stays={isSending}
      onClose={() => { if (!isSending) onClose() }}
      returnTo={returnTo}
      actions={
        <>
          <Button isDisabled={isSending} onPress={onClose}>Cancel</Button>
          <Button look="primary" isDisabled={to === null || needsWhole} isPending={isSending} off={off} onPress={sendIt}>Send</Button>
        </>
      }
    >
      <div className="canvas-form" inert={isSending}>
        <WhatToTake {...{ parts, draw }} value={part} onChange={setPart} />
        {summary && <p className="canvas-form-says" role="status">{summary}</p>}
        <div className="canvas-form-line">
          <span>To</span>
          <span ref={chooser}>
            <Menu
              label="Destination"
              side="bottom start"
              width={400}
              search="Find an issue, agent, chat, room, or page"
              onOpenChange={(open) => { if (!open) onFind('', false) }}
              onSearch={(typed) => { onFind(typed, true) }}
              foot={foot}
              filter={false}
              nothing={nothing}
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
        {to?.wholeOnly && <p className="canvas-form-says">{needsWhole ? 'Choose Whole canvas to send a link.' : 'Sends a link to the whole canvas. Only people with access can open it.'}</p>}
        {canLink && (
          <div className="canvas-form-line">
            <span>Send</span>
            <div>
              <Segments label="Content" size="medium" choices={[{ id: 'now', name: 'Current drawing' }, { id: 'linked', name: 'Linked' }]} value={way} onChange={setWay} />
              <p>{isLinked ? to.linked : 'Send a copy of the drawing as it looks now.'}</p>
            </div>
          </div>
        )}
        <Field label="Message (optional)" look="medium" lines={2} value={text} onChange={(now) => { drafting.write('send', now) }} />
        <Problem>{problem}</Problem>
      </div>
    </Dialog>
  )
}
