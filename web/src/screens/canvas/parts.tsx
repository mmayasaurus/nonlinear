import { useRef, useState } from 'react'
import { Button, IconButton } from '../../parts/button.tsx'
import { Swatches } from '../../parts/choices.tsx'
import { Field } from '../../parts/field.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import type { PartTo } from '../../wire/PartTo.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'
import { Problem } from '../panes/sending.tsx'
import { lower, titledPart } from './called.ts'
import { EXAMPLE, usual } from './palette.ts'

// One part of a screen: what it is called, and what can be done with it. The menu hangs on the part, also when
// its line in "Things" opens it.

/** What a press in the menu asks for. */
export interface PartDoes {
  onNote: () => void
  onDraw: () => void
  onChange: () => void
  onVersions: () => void
  onAround: (() => void) | undefined
  onCopy: () => void
  /** A small change without an agent. */
  onTo: (to: PartTo, saved?: () => void) => void
}

type Small = 'text' | 'color' | null

export function PartMenu({ part, does, writing, look, isOpen, onOpenChange, returnTo, isSending, problem, off, readOnly }: {
  part: ScreenPart
  does: PartDoes
  /** Its new text, which is a draft until the server has it. */
  writing: { text: string; onChange: (text: string) => void; onSaved: (text: string) => void }
  look: ProjectLook | null
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  returnTo?: ReturnTo
  isSending: boolean
  problem: string | undefined
  off: string | undefined
  readOnly: string | undefined
}) {
  const [small, setSmall] = useState<Small>(null)
  // Beside the part and not over it: whoever changes its color wants to see it.
  const button = useRef<HTMLSpanElement>(null)
  const hangs = { anchor: button, side: 'right top' } as const
  const { text } = writing
  const no = readOnly ?? off ?? (isSending ? 'Saving…' : undefined)
  const title = lower(titledPart(part))
  const save = () => {
    does.onTo({ text }, () => {
      writing.onSaved(text)
      setSmall(null)
    })
  }
  const back = returnTo ? { returnTo } : {}
  return (
    <>
      <span ref={button} className="canvas-ring-more"><IconButton icon="more" label={`More about ${title}`} size={26} aria-expanded={isOpen} onPress={() => { onOpenChange(!isOpen) }} /></span>
      <Menu label={title} {...hangs} isOpen={isOpen} width={250} onOpenChange={onOpenChange} {...back}>
        <MenuItem icon="comment" off={readOnly} right={<Keys press={['N']} />} onAction={does.onNote}>Add a note</MenuItem>
        <MenuItem icon="write" off={readOnly} onAction={does.onDraw}>Draw on this part</MenuItem>
        <MenuItem icon="crew" off={no} onAction={does.onChange}>Change this…</MenuItem>
        <MenuItem icon="mock" off={no} onAction={does.onVersions}>Ask for versions of this part…</MenuItem>
        <MenuRule />
        <MenuItem icon="text" off={no} onAction={() => { setSmall('text') }}>Edit text…</MenuItem>
        <MenuItem icon="brush" off={no} onAction={() => { setSmall('color') }}>Change color…</MenuItem>
        <MenuItem icon="nobody" off={no} onAction={() => { does.onTo({ hidden: !part.hidden }) }}>{part.hidden ? 'Show' : 'Hide'}</MenuItem>
        <MenuRule />
        <MenuItem icon="point" off={does.onAround ? undefined : 'There’s no larger part to select.'} right={<Keys press={['⌥', '↑']} />} onAction={() => { does.onAround?.() }}>Select enclosing part</MenuItem>
        <MenuItem icon="docs" onAction={does.onCopy}>Copy HTML</MenuItem>
      </Menu>
      {small !== null && (
        <Popup label={small === 'text' ? `Text of ${title}` : `Colors of ${title}`} {...hangs} isOpen width={300} onOpenChange={(open) => { if (!open && !isSending) setSmall(null) }} {...back}>
          <div className="canvas-ask canvas-small">
            {small === 'text' && (
              <>
                <Field
                  label="Text"
                  look="medium"
                  autoFocus
                  value={text}
                  onChange={writing.onChange}
                  off={no}
                  onKeyDown={(event) => {
                    // Esc goes on to the window around it, which closes.
                    if (event.key !== 'Enter') event.continuePropagation()
                    else if (text.trim() !== '' && no === undefined) save()
                  }}
                />
                <Button look="primary" isPending={isSending} isDisabled={text.trim() === ''} off={no} onPress={save}>Save</Button>
              </>
            )}
            {small === 'color' && <Colors look={look} onTo={does.onTo} off={no} />}
            <Problem>{problem}</Problem>
          </div>
        </Popup>
      )}
    </>
  )
}

function Colors({ look, onTo, off }: { look: ProjectLook | null; onTo: PartDoes['onTo']; off: string | undefined }) {
  const [own, setOwn] = useState('')
  const [of, setOf] = useState<'text_color' | 'background'>('text_color')
  const choices = look && look.colors.length > 0
    ? look.colors.map(({ name, light }) => ({ id: `var(--${name})`, name, show: <span className="canvas-swatch" style={{ background: light }} /> }))
    : usual.map((color) => ({ id: color, name: color, show: <span className="canvas-swatch" style={{ background: color }} /> }))
  const to = (color: string | null) => { onTo(of === 'text_color' ? { text_color: color } : { background: color }) }
  return (
    <>
      <Segments label="Apply color to" choices={[{ id: 'text_color', name: 'Text' }, { id: 'background', name: 'Background' }]} value={of} onChange={setOf} size="medium" />
      <Swatches label={look && look.colors.length > 0 ? 'Project colors' : 'Colors'} choices={choices} value={null} onChange={to} off={off} />
      <div className="canvas-small-row">
        <Field label="Another color" look="medium" placeholder={EXAMPLE} value={own} onChange={setOwn} off={off} onKeyDown={(event) => { if (event.key !== 'Enter') event.continuePropagation(); else if (off === undefined && own.trim() !== '') to(own.trim()) }} />
        <Button isDisabled={own.trim() === ''} off={off} onPress={() => { to(own.trim()) }}>Use color</Button>
      </div>
      <Button look="text" off={off} onPress={() => { to(null) }}>Remove this color</Button>
    </>
  )
}
