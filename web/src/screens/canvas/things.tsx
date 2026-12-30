import { useMemo, useRef, useState } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { Keys } from '../../parts/keys.tsx'
import { lettersAreShortcuts, useLines } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { Face, NoteSign, type People } from '../../parts/notes/notes.tsx'
import { Popup } from '../../parts/popup.tsx'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { NoteView } from '../../wire/NoteView.ts'
import { kindOf, nameOf, typeOf, wordsOf } from './said.ts'

// Everything on a canvas as a list: whoever can't see the drawing, or uses the keyboard alone, finds each
// thing here, and does with it all that a hand does on the drawing.

const icons: Record<string, IconName> = { text: 'text', freedraw: 'write', image: 'mock', frame: 'window', arrow: 'shape', line: 'shape' }

export interface ThingsProps {
  things: readonly CanvasThing[]
  notes: readonly NoteView[]
  people: People
  onShow: (id: string) => void
  onNote: (thing: CanvasThing) => void
  onName: (id: string, name: string) => void
  onMove: (id: string, x: number, y: number) => void
  onCopy: (id: string) => void
  onDelete: (id: string) => void
  onAdd: (type: 'rectangle' | 'text', words: string) => void
  /** Why nothing can be drawn. */
  off: string | undefined
}

const steps: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

export function Things({ things, notes, people, onShow, onNote, onName, onMove, onCopy, onDelete, onAdd, off }: ThingsProps) {
  const [find, setFind] = useState('')
  const [open, setOpen] = useState<{ id: string; what: 'menu' | 'name' } | null>(null)
  const [adding, setAdding] = useState<'rectangle' | 'text' | null>(null)
  const [words, setWords] = useState('')
  const around = useRef<HTMLDivElement>(null)
  const adder = useRef<HTMLSpanElement>(null)
  const own = useRef(new Set<string>())
  /** The words in a box are read with the box, and not once more by themselves. */
  const { all, inside } = useMemo(() => {
    const ids = new Set(things.map(({ id }) => id))
    const boxOf = (thing: CanvasThing) => {
      const box = (thing.body as { containerId?: unknown }).containerId
      return typeof box === 'string' && ids.has(box) ? box : null
    }
    const inside = new Map<string, string>()
    for (const thing of things) {
      const box = boxOf(thing) ?? (thing.id.endsWith(':label') ? thing.id.slice(0, -':label'.length) : undefined)
      if (box) inside.set(box, wordsOf(thing))
    }
    return { all: things.filter((thing) => boxOf(thing) === null).toSorted((one, other) => other.n - one.n), inside }
  }, [things])
  const notesOn = useMemo(() => {
    const byNumber = new Map<number, NoteView[]>()
    for (const note of notes) {
      if (note.state === 'settled') continue
      for (const { thing } of note.pin.canvas.spot.on) {
        const list = byNumber.get(thing) ?? []
        list.push(note)
        byNumber.set(thing, list)
      }
    }
    return byNumber
  }, [notes])
  const called = (thing: CanvasThing) => nameOf(thing, inside.get(thing.id))
  const typed = find.trim().toLowerCase()
  const found = all.filter((thing) => typed === '' || `${called(thing)} ${kindOf(thing)} #${String(thing.n)}`.toLowerCase().includes(typed))
  // By what it says: the list is made anew at each draw.
  const keys = JSON.stringify(found.map(({ id }) => id))
  const [lines, setLines] = useState({ keys, shown: [{ id: 'things', keys: found.map(({ id }) => id) }] })
  if (lines.keys !== keys) setLines({ keys, shown: [{ id: 'things', keys: found.map(({ id }) => id) }] })
  const { line, returnTo } = useLines({ around, shown: lines.shown, isOwn: (id) => own.current.has(id) })
  const now = open && things.find(({ id }) => id === open.id)
  const [name, setName] = useState('')
  const remove = (id: string) => {
    own.current.add(id)
    onDelete(id)
  }
  const close = () => { setOpen(null) }
  const sayName = () => {
    if (off !== undefined) return
    if (now) onName(now.id, name.trim())
    close()
  }
  const add = () => {
    if (off !== undefined) return
    if (adding && (adding === 'rectangle' || words.trim() !== '')) onAdd(adding, words.trim())
    setAdding(null)
    setWords('')
  }
  return (
    <div
      className="canvas-things"
      ref={around}
      // Before the list, which takes the arrows to the right and left for itself.
      onKeyDownCapture={(event) => {
        const id = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-key]')?.dataset['key'] : undefined
        const thing = things.find((one) => one.id === id)
        if (!event.currentTarget.contains(event.target as Node) || !thing || event.metaKey || event.ctrlKey) return
        const step = steps[event.key]
        const does =
          event.altKey && step ? () => { onMove(thing.id, step[0] * (event.shiftKey ? 1 : 8), step[1] * (event.shiftKey ? 1 : 8)) }
          : event.key === 'n' ? () => { onNote(thing) }
          : event.key === 'Backspace' || event.key === 'Delete' ? () => { remove(thing.id) }
          : undefined
        if (!does || off !== undefined) return
        event.preventDefault()
        event.stopPropagation()
        does()
      }}
    >
      <div className="canvas-things-head">
        <Field label="Find a thing" hideLabel placeholder="Find a thing" look="medium" icon="search" value={find} onChange={setFind} />
        <span ref={adder}>
          <Menu label="Add to the canvas" width={170} button={<Button icon="plus" size="tall" off={off}>Add</Button>}>
            <MenuItem icon="shape" onAction={() => { setAdding('rectangle') }}>Box…</MenuItem>
            <MenuItem icon="text" onAction={() => { setAdding('text') }}>Text…</MenuItem>
          </Menu>
        </span>
      </div>
      <GridList
        {...lettersAreShortcuts}
        aria-label="Everything on this canvas"
        className="canvas-things-list"
        items={found.map((thing) => ({ thing, id: thing.id }))}
        dependencies={[notes, things, people]}
        onAction={(id) => {
          onShow(String(id))
          setOpen({ id: String(id), what: 'menu' })
        }}
        renderEmptyState={() => (
          <Empty title={all.length === 0 ? 'Nothing here yet' : 'Nothing found'}>
            {all.length === 0 ? 'Draw on the canvas, or press Add.' : 'Try another word.'}
          </Empty>
        )}
      >
        {({ thing }) => {
          const its = notesOn.get(thing.n) ?? []
          const says = called(thing)
          const isNamed = thing.name !== '' || says.startsWith('“')
          const text = [says, isNamed && kindOf(thing), `by ${thing.by === 'owner' ? 'you' : thing.by}`, its.length > 0 && `${String(its.length)} open ${its.length === 1 ? 'note' : 'notes'}`].filter(Boolean).join(', ')
          return (
            <GridListItem id={thing.id} textValue={text} className="canvas-thing" data-key={thing.id}>
              <Icon name={icons[typeOf(thing)] ?? 'shape'} size={16} color="mut" />
              <span className="canvas-thing-name"><strong><Words>{says}</Words></strong> {isNamed && kindOf(thing)}</span>
              {its.slice(0, 2).map((note) => <NoteSign key={note.id} number={note.id} state={note.state} found={note.found} size={20} />)}
              <Face who={thing.by} people={people} size={20} />
            </GridListItem>
          )
        }}
      </GridList>
      <section className="canvas-keys" aria-label="Keys">
        <h2>With the keyboard</h2>
        <dl>
          <dt><Keys press={['↑', '↓']} /></dt><dd>Go through the list</dd>
          <dt><Keys press={['⏎']} /></dt><dd>Name it, copy it and more</dd>
          <dt><Keys press={['⌥', '←', '→']} /></dt><dd>Move it. Add ⇧ for small steps</dd>
          <dt><Keys press={['N']} /></dt><dd>Write a note on it</dd>
          <dt><Keys press={['⌫']} /></dt><dd>Delete it</dd>
          <dt><Keys press={['F6']} /></dt><dd>Go to the canvas and back</dd>
        </dl>
      </section>
      {now && open.what === 'menu' && (
        <Menu label={called(now)} anchor={line} isOpen side="bottom start" width={230} returnTo={returnTo} onOpenChange={(isOpen) => { if (!isOpen) setOpen((was) => (was?.what === 'menu' ? null : was)) }}>
          <MenuItem icon="comment" off={off} right={<Keys press={['N']} />} onAction={() => { onNote(now) }}>Write a note</MenuItem>
          <MenuItem icon="text" off={off} onAction={() => { setName(now.name); setOpen({ id: now.id, what: 'name' }) }}>{now.name === '' ? 'Name it…' : 'Rename it…'}</MenuItem>
          <MenuItem icon="docs" off={off} onAction={() => { onCopy(now.id) }}>Make a copy</MenuItem>
          <MenuRule />
          <MenuItem icon="trash" off={off} right={<Keys press={['⌫']} />} onAction={() => { remove(now.id) }}>Delete</MenuItem>
        </Menu>
      )}
      {now && open.what === 'name' && (
        <Popup label={`Name ${called(now)}`} anchor={line} isOpen side="bottom start" returnTo={returnTo} onOpenChange={(isOpen) => { if (!isOpen) close() }}>
          <div className="canvas-ask">
            <Field label="Name" look="medium" autoFocus value={name} onChange={setName} hint="Agents can call it by this name." onKeyDown={({ key }) => { if (key === 'Enter') sayName() }} />
            <Button look="primary" off={off} onPress={sayName}>Save</Button>
          </div>
        </Popup>
      )}
      {adding && (
        <Popup label={adding === 'text' ? 'Add text' : 'Add a box'} anchor={adder} isOpen onOpenChange={(isOpen) => { if (!isOpen) setAdding(null) }}>
          <div className="canvas-ask">
            <Field label={adding === 'text' ? 'Text' : 'Words in the box (optional)'} look="medium" autoFocus value={words} onChange={setWords} onKeyDown={({ key }) => { if (key === 'Enter') add() }} />
            <Button look="primary" off={off} isDisabled={adding === 'text' && words.trim() === ''} onPress={add}>Add</Button>
          </div>
        </Popup>
      )}
    </div>
  )
}
