import { useRef, useState } from 'react'
import { Button, IconButton } from '../../parts/button.tsx'
import { Swatches } from '../../parts/choices.tsx'
import { Field } from '../../parts/field.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule, SubMenu } from '../../parts/menu.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import type { PartTo } from '../../wire/PartTo.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'
import { allowed, lockedStyle } from './hand.ts'
import { lower, titledPart } from './called.ts'
import { inDark } from './look-values.ts'
import { EXAMPLE, usual } from './palette.ts'

// One part of a screen: what it is called, and what can be done with it. The menu hangs on the part, also when
// its line in "Things" opens it.

/** What a press in the menu asks for. */
export interface PartDoes {
  destinations: readonly string[]
  destination: string | null
  onNote: () => void
  onDraw: () => void
  onChange: () => void
  onVersions: () => void
  onAround: (() => void) | undefined
  onCopy: () => void
  /** A small change without an agent. */
  onTo: (to: PartTo) => void
  onText: () => void
  onColor: () => void
  onEdit: () => void
}

export function PartMenu({ part, does, isOpen, onOpenChange, returnTo, off, readOnly, why, noText }: {
  part: ScreenPart
  does: PartDoes
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  returnTo?: ReturnTo
  off: string | undefined
  readOnly: string | undefined
  why: string | undefined
  noText: string | undefined
}) {
  const button = useRef<HTMLSpanElement>(null)
  const hangs = { anchor: button, side: 'right top' } as const
  const no = readOnly ?? off
  const title = lower(titledPart(part))
  const back = returnTo ? { returnTo } : {}
  return (
    <>
      <span ref={button} className="canvas-ring-more"><IconButton icon="more" label={`More about ${title}`} size={26} aria-expanded={isOpen} onPress={() => { onOpenChange(!isOpen) }} /></span>
      <Menu label={title} {...hangs} isOpen={isOpen} width={250} onOpenChange={onOpenChange} {...back}>
        <MenuItem icon="comment" off={readOnly} right={<Keys press={['N']} />} onAction={does.onNote}>Add a note</MenuItem>
        <MenuItem icon="write" off={readOnly} onAction={does.onDraw}>Draw on this part</MenuItem>
        <MenuItem icon="crew" off={no} onAction={does.onChange}>Change this…</MenuItem>
        <MenuItem icon="mock" off={no} onAction={does.onVersions}>Ask for alternatives to this part…</MenuItem>
        <MenuRule />
        <SubMenu label="Go to screen" icon="play" off={why} search={does.destinations.length > 12 ? 'Find a screen' : undefined}>
          <MenuItem id="none" {...(!does.destination && { icon: 'check' })} onAction={() => { does.onTo({ go: null }) }}>No destination</MenuItem>
          {does.destinations.map((name) => <MenuItem key={name} id={`to ${name}`} text={name} {...(does.destination === name && { icon: 'check' })} onAction={() => { does.onTo({ go: name }) }}><Words>{name}</Words></MenuItem>)}
        </SubMenu>
        <MenuItem icon="write" off={why} onAction={does.onEdit}>Edit by hand…</MenuItem>
        <MenuItem icon="text" off={noText} onAction={does.onText}>Edit text…</MenuItem>
        <MenuItem icon="brush" off={why} onAction={does.onColor}>Change color…</MenuItem>
        <MenuItem icon="nobody" off={why} onAction={() => { does.onTo({ hidden: !part.hidden }) }}>{part.hidden ? 'Show' : 'Hide'}</MenuItem>
        <MenuRule />
        <MenuItem icon="point" off={does.onAround ? undefined : 'There’s no larger part to select.'} right={<Keys press={['⌥', '↑']} />} onAction={() => { does.onAround?.() }}>Select enclosing part</MenuItem>
        <MenuItem icon="docs" onAction={does.onCopy}>Copy HTML</MenuItem>
      </Menu>
    </>
  )
}

function Colors({ look, onTo, off, dark }: { dark: boolean; look: ProjectLook | null; onTo: PartDoes['onTo']; off: string | undefined }) {
  const [own, setOwn] = useState('')
  const [of, setOf] = useState<'text_color' | 'background'>('text_color')
  const choices = look && look.colors.length > 0
    ? look.colors.map(({ name, light, dark: night }) => ({ id: `var(--${name})`, name, show: <span className="canvas-swatch" style={{ background: dark && night ? night : light }} /> }))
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

const rows = {
  padding: 'Spacing', 'font-size': 'Text', 'font-weight': 'Weight', 'border-radius': 'Corners', 'border': 'Border',
  height: 'Height', width: 'Width', gap: 'Gap', margin: 'Margin',
}
type Property = keyof typeof rows
const weights = { '300': 'Light', '400': 'Regular', '500': 'Medium', '600': 'Semibold', '700': 'Bold', '800': 'Extra bold' }
const borders = { none: 'None', '1px solid': 'Thin', '2px solid': 'Thick', '1px dashed': 'Dashed' }

/** A value as the browser has it, as somebody would write it: "50.390625px" is "50.4 px". */
const measured = (value: string) => ({ '': 'Default', normal: 'None', auto: 'Automatic' })[value]
  ?? value.replace(/(\d+(?:\.\d+)?)px/g, (_, n: string) => `${String(Math.round(Number(n) * 10) / 10)} px`)

function Setting({ dark, styles, property, look, off, onTo }: {
  dark: boolean
  styles: CSSStyleDeclaration[]
  property: Property
  look: ProjectLook | null
  off: string | undefined
  onTo: PartDoes['onTo']
}) {
  const label = rows[property]
  const values = styles.map((style) => property !== 'border' ? style.getPropertyValue(property)
    : style.borderTopStyle === 'none' ? 'none' : `${style.borderTopWidth} ${style.borderTopStyle}`)
  const first = values[0] ?? ''
  const fixed = property === 'border' ? borders : property === 'font-weight' ? weights : null
  const space = ['padding', 'gap', 'margin'].includes(property) && look?.spacing?.length
  const named = property === 'border-radius' ? look?.corners : space ? look.spacing : look?.sizes
  const options = fixed ? Object.entries(fixed).map(([id, name]) => ({ id, name })) : [
    ...(named ?? []).map((one) => ({ id: `var(--${property === 'border-radius' ? 'corner' : space ? 'space' : 'size'}-${one.name})`, name: `${one.name} · ${inDark(one, dark)}` })),
    ...[0, 4, 8, 10, 12, 14, 16, 20, 24, 32, 40, 48, 56, 64].map((n) => ({ id: `${String(n)}px`, name: `${String(n)} px` })),
    { id: 'other', name: 'Custom size…' },
  ]
  const shown = values.some((value) => value !== first) ? 'Mixed' : options.find(({ id }) => id === first)?.name ?? measured(first)
  const [own, setOwn] = useState<string | null>(null)
  const size = own?.trim() ?? ''
  const value = /^\d+(?:\.\d+)?$/.test(size) ? `${size}px` : size
  const send = (to: string) => {
    if (to === 'other') setOwn('')
    else { onTo({ style: { property, value: to } }); setOwn(null) }
  }
  return (
    <>
      <div className="canvas-setting">
        <span>{label}</span>
        <Picker label={label} none={shown} look="pill" caret choices={options} width={200} value={null} onChange={send} off={off} />
      </div>
      {own !== null && <div className="canvas-small-row">
        <Field label={`Custom ${label.toLowerCase()}`} look="medium" autoFocus placeholder="12px" value={own} onChange={setOwn} onKeyDown={(event) => {
          if (event.key === 'Escape') setOwn(null)
          else if (event.key === 'Enter' && allowed({ style: { property, value } })) send(value)
          else event.continuePropagation()
        }} />
        <Button size="small" off={off} isDisabled={!allowed({ style: { property, value } })} onPress={() => { send(value) }}>Apply</Button>
      </div>}
    </>
  )
}

export function HandPanel({ parts, elements, look, dark, more, onMore, onTo, onDone, onAsk, off, picture }: {
  parts: ScreenPart[]
  elements: Element[]
  look: ProjectLook | null
  dark: boolean
  more: boolean
  onMore: (open: boolean) => void
  onTo: PartDoes['onTo']
  onDone: () => void
  onAsk: () => void
  off: string | undefined
  picture: React.ReactNode
}) {
  const styles = elements.flatMap((element) => element.ownerDocument.defaultView?.getComputedStyle(element) ?? [])
  const several = parts.length > 1
  const title = !several && parts[0] ? titledPart(parts[0]) : `${String(parts.length)} parts selected`
  const available = (property: string) => elements.every((element) => !lockedStyle((element as HTMLElement).style, property))
  const first: Property[] = several ? ['height', 'padding'] : ['padding', 'font-size', 'font-weight', 'border-radius', 'border']
  const shown = more ? [...first, ...(Object.keys(rows) as Property[]).filter((key) => !first.includes(key))] : first
  return (
    <div className="canvas-hand" role="group" aria-label={title} tabIndex={-1} onKeyDown={(event) => {
      if (event.key === 'Escape' && event.currentTarget.contains(event.target as Node)) { event.stopPropagation(); onDone() }
    }}>
      <div className="canvas-setting"><strong><Words>{title}</Words></strong><IconButton icon="close" label="Close part panel" size={26} iconSize={12} onPress={onDone} /></div>
      {shown.filter(available).map((property) => <Setting key={property} {...{ property, styles, look, dark, off, onTo }} />)}
      {several && <Button onPress={onAsk}>Request a change for all…</Button>}
      {picture}
      {more && available('color') && <Colors {...{ look, dark, off, onTo }} />}
      {more && !several && elements[0] && <>
        <div className="canvas-small-row">
          <Button size="small" isDisabled={!elements[0].previousElementSibling} onPress={() => { onTo({ arrange: 'up' }) }}>Move up</Button>
          <Button size="small" isDisabled={!elements[0].nextElementSibling} onPress={() => { onTo({ arrange: 'down' }) }}>Move down</Button>
        </div>
        <div className="canvas-small-row">
          <Button size="small" onPress={() => { onTo({ arrange: 'copy' }) }}>Duplicate</Button>
          <Button size="small" onPress={() => { onTo({ arrange: 'remove' }) }}>Delete</Button>
        </div>
      </>}
      <div className="canvas-setting">
        <Button look="text" aria-expanded={more} onPress={() => { onMore(!more) }}>{more ? 'Less' : 'More'}</Button>
        <Button look="primary" onPress={onDone}>Done</Button>
      </div>
    </div>
  )
}

export function LabelEditor({ text, onWrite, onFinish }: { text: string; onWrite: (text: string) => void; onFinish: (save: boolean) => void }) {
  const ended = useRef(false)
  const end = (save: boolean) => {
    if (ended.current) return
    ended.current = true
    onFinish(save)
  }
  return <Field look="bare" hideLabel label="Text" autoFocus value={text} onChange={onWrite} onBlur={() => { end(true) }} onKeyDown={(event) => {
    if (event.key === 'Escape' || event.key === 'Enter') {
      event.preventDefault()
      end(event.key === 'Enter')
    } else event.continuePropagation()
  }} />
}
