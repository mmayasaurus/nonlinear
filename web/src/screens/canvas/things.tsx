import { Counted } from '../../parts/counted.tsx'
import type { Shown } from './screens.tsx'
import { whereIs } from './marks.ts'
import { useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { Button as Folds } from 'react-aria-components/Button'
import { Collection } from 'react-aria-components/Collection'
import { Tree, TreeItem, TreeItemContent } from 'react-aria-components/Tree'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { Keys } from '../../parts/keys.tsx'
import { lettersAreShortcuts, useLines } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { Face, NoteList, NoteSign, type People } from '../../parts/notes/notes.tsx'
import { Popup } from '../../parts/popup.tsx'
import type { Area } from '../../wire/Area.ts'
import type { CanvasPick } from '../../wire/CanvasPick.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { CanvasNote } from '../../parts/notes/said.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'
import { counted } from '../said/said.ts'
import { calledPart, partAtKey, partKey, roleOf, titledPart, type Chosen } from './called.ts'
import { boxOf, insideOf, kindOf, nameOf, screensOf, typeOf } from './said.ts'

// Everything on a canvas as a list: whoever can't see the drawing, or uses the keyboard alone, finds each
// thing here, and does with it all that a hand does on the drawing.

const icons: Record<string, IconName> = { text: 'text', freedraw: 'write', image: 'proof', frame: 'mock', arrow: 'shape', line: 'shape' }

export interface ThingsProps {
  things: readonly CanvasThing[]
  notes: readonly CanvasNote[]
  people: People
  picked: CanvasPick | null
  /** What was picked looks otherwise now. */
  hasChanged: boolean
  selected: ReadonlySet<string>
  onShow: (id: string) => void
  /** The keyboard is on this one now, or on none. */
  onPoint: (id: string | null) => void
  /** Asks why, first. `null`: none is picked anymore. */
  onPick: (thing: CanvasThing | null) => void
  /** Makes an issue of the picked one. Nothing once it has one. */
  onBuild: (() => void) | undefined
  /** Why this one can’t be picked yet. */
  noPick: (thing: CanvasThing) => string | undefined
  onOpenNote: (id: number) => void
  onNote: (thing: CanvasThing, within?: Area) => void
  /** The screens that are HTML, by the ID of their thing: their parts stand below them. */
  screens: ReadonlyMap<string, Shown>
  /** Opens what can be done with a part. */
  onPart: (part: Chosen, several: boolean) => void
  onNotePart: (part: Chosen) => void
  onName: (id: string, name: string) => void
  onMove: (id: string, x: number, y: number) => void
  onCopy: (id: string) => void
  onDelete: (id: string) => void
  /** Opens a picture to change it. */
  onTouchUp: (id: string) => void
  /** Saves or sends just this one. */
  onTake: (what: 'save' | 'send', id: string) => void
  onAdd: (type: 'rectangle' | 'text', words: string) => void
  /** Why nothing can be drawn. */
  off: string | undefined
  /** The same, and while the server is away. */
  offline: string | undefined
}

const steps: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

export function Things({ things, notes, people, picked, hasChanged, selected, onShow, onPoint, onPick, onBuild, noPick, onNote, onOpenNote, screens, onPart, onNotePart, onName, onMove, onCopy, onDelete, onTouchUp, onTake, onAdd, off, offline }: ThingsProps) {
  const [find, setFind] = useState('')
  const [open, setOpen] = useState<{ id: string; what: 'menu' | 'name' | 'area' } | null>(null)
  const [adding, setAdding] = useState<'rectangle' | 'text' | null>(null)
  const [words, setWords] = useState('')
  const around = useRef<HTMLDivElement>(null)
  const adder = useRef<HTMLSpanElement>(null)
  const own = useRef(new Set<string>())
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set())
  /** The arrows move this one, until Enter or Esc. */
  const [moving, setMoving] = useState<string | null>(null)
  /** The words in a box are read with the box, and not once more by themselves. */
  const { all, inside, on } = useMemo(() => {
    const ids = new Set(things.map(({ id }) => id))
    const isInBox = (thing: CanvasThing) => {
      const box = boxOf(thing)
      return box !== undefined && ids.has(box)
    }
    return { all: things.filter((thing) => !isInBox(thing)).toSorted((one, other) => other.n - one.n), inside: insideOf(things), on: screensOf(things) }
  }, [things])
  const notesOn = useMemo(() => {
    const byNumber = new Map<number, CanvasNote[]>()
    for (const note of notes) {
      if (note.state === 'settled') continue
      for (const { thing } of note.pin.canvas.spot.on) {
        const list = byNumber.get(thing) ?? []
        if (!list.includes(note)) list.push(note)
        byNumber.set(thing, list)
      }
    }
    return byNumber
  }, [notes])
  const signs = (its: CanvasNote[]) => {
    const mark = (note: CanvasNote) => <NoteSign key={note.id} number={note.id} state={note.state} found={note.found} size={20} />
    if (its.length <= 2) return its.map(mark)
    return (
      <Counted label="Open notes" count={its.length} preview={its.slice(0, 2).map(mark)}>
        {(close) => <NoteList notes={its} now={null} where={({ pin }) => whereIs(pin.canvas.spot.mark, pin.canvas.spot.on, things)}
          onOpen={(id) => { close(); onOpenNote(id) }} />}
      </Counted>
    )
  }
  const called = (thing: CanvasThing) => nameOf(thing, inside.get(thing.id))
  const typed = find.trim().toLowerCase()
  const hits = all.filter((thing) => typed === '' || `${called(thing).name} ${kindOf(thing)} #${String(thing.n)}`.toLowerCase().includes(typed))
  // A part that was found stands below its screen, or nobody would know which one it is.
  const isHit = new Set(hits.flatMap(({ id }) => [id, on.get(id) ?? id]))
  const partsOf = new Map<string, CanvasThing[]>()
  for (const thing of all) {
    const screen = on.get(thing.id)
    if (screen !== undefined && isHit.has(thing.id)) partsOf.set(screen, [...(partsOf.get(screen) ?? []), thing])
  }
  // As they are read on the screen: from the top, and from the left.
  const at = ({ body }: CanvasThing, side: 'x' | 'y') => Number((body as Record<string, unknown>)[side] ?? 0)
  for (const parts of partsOf.values()) parts.sort((one, other) => at(one, 'y') - at(other, 'y') || at(one, 'x') - at(other, 'x'))
  /** The parts of a screen that is HTML. What only holds others has nothing to say here, unless it has a name. */
  const inScreen = new Map([...screens].map(([id, { parts }]) => [id, [...parts.values()].filter((part) =>
    (part.name !== null || part.text !== '') && (typed === '' || `${titledPart(part)} ${part.name ?? ''} ${part.id ?? ''}`.toLowerCase().includes(typed)))]))
  const top = all.filter(({ id }) => (isHit.has(id) || (typed !== '' && (inScreen.get(id)?.length ?? 0) > 0)) && !on.has(id))
  const unfolded = top.flatMap(({ id }) => (typed !== '' || !folded.has(id) ? [id] : []))
  const inOrder = top.flatMap(({ id }) => [id, ...(unfolded.includes(id) ? [...(partsOf.get(id) ?? []).map((part) => part.id), ...(inScreen.get(id) ?? []).map(({ path }) => partKey({ id, path }))] : [])])
  // By what it says: the list is made anew at each draw.
  const keys = JSON.stringify(inOrder)
  /** What whoever sits here has folded or looks for. */
  const view = JSON.stringify([typed, [...folded]])
  const [lines, setLines] = useState({ keys, view, isOwn: false, shown: [{ id: 'things', keys: inOrder }] })
  if (lines.keys !== keys || lines.view !== view) setLines({ keys, view, isOwn: lines.view !== view, shown: lines.keys === keys ? lines.shown : [{ id: 'things', keys: inOrder }] })
  const { line, returnTo } = useLines({ around, shown: lines.shown, isOwn: (id) => lines.isOwn || own.current.has(id) })
  const now = open && things.find(({ id }) => id === open.id)
  const [name, setName] = useState('')
  const [box, setBox] = useState(['0', '0', '100', '100'])
  const [x = 0, y = 0, w = 0, h = 0] = box.map((n) => n.trim() ? Number(n) / 100 : NaN)
  const fits = x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1 && y + h <= 1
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
  const show = (id: string) => {
    const part = partAtKey(id)
    onShow(part?.id ?? id)
    if (part) onPart(part, false)
    else setOpen({ id, what: 'menu' })
  }
  const context = (event: MouseEvent | KeyboardEvent) => {
    if (!(event.target instanceof Element) || event.target.closest('button, input') !== null || !event.currentTarget.contains(event.target)) return
    const row = event.target.closest<HTMLElement>('.canvas-thing[data-key]')
    const id = row?.dataset['key']
    if (!row || !id) return
    event.preventDefault()
    event.stopPropagation()
    row.focus({ preventScroll: true })
    show(id)
  }
  const drawPart = (id: string, thing: CanvasThing, part: ScreenPart) => {
    const screen = screens.get(thing.id)
    const saved = screen?.originals.get(part)
    const its = (notesOn.get(thing.n) ?? []).filter((note) => note.found !== 'lost' && note.pin.canvas.spot.on.some((one) => {
      if (!saved || !one.part || one.thing !== thing.n) return false
      if (one.part.name !== null) return one.part.name === saved.name
      return saved.name === null && one.part.path === saved.path && (one.html === undefined || one.html === screen?.html)
    }))
    const text = [titledPart(part), part.name, part.id, part.hidden && 'hidden', its.length > 0 && counted(its.length, 'open note')].filter(Boolean).join(', ')
    const says = calledPart(part)
    return (
      <TreeItem id={id} aria-label={text}
        render={(line) => <div {...line} aria-selected={selected.has(id)} />} textValue={text} className="canvas-thing" data-key={id} data-hidden={part.hidden || undefined} style={{ paddingLeft: 32 }} onFocus={() => { onPoint(id); setMoving(null) }}>
        <TreeItemContent>
          <span className="canvas-folds" />
          <span className="canvas-thing-name"><strong><Words>{says}</Words></strong> {says !== roleOf(part) && roleOf(part)}{part.id && <Words>{` #${part.id}`}</Words>}{part.hidden && ', hidden'}</span>
          {selected.has(id) && <Icon name="check" size={16} color="done" />}
          {signs(its)}
        </TreeItemContent>
      </TreeItem>
    )
  }
  const drawThing = (thing: CanvasThing) => {
    const its = notesOn.get(thing.n) ?? []
    const { name: says, isNamed } = called(thing)
    const parts = partsOf.get(thing.id) ?? []
    const inHtml = inScreen.get(thing.id) ?? []
    const count = parts.length + inHtml.length
    const maker = thing.screen?.by ?? thing.screen?.waits_for ?? thing.by
    const isPicked = picked?.thing === thing.n
    const text = [
      says, isNamed && kindOf(thing), thing.screen?.waits_for ? `waiting for ${thing.screen.waits_for}` : thing.screen?.ended ? `not made: ${thing.screen.ended.why}` : `by ${maker === 'owner' ? 'you' : maker}`, isPicked && (hasChanged ? 'changed since you picked it' : 'picked'),
      count > 0 && counted(count, 'part'), its.length > 0 && counted(its.length, 'open note'),
    ].filter(Boolean).join(', ')
    return (
      <TreeItem
        id={thing.id}
        textValue={text}
        className="canvas-thing"
        data-key={thing.id}
        data-moving={moving === thing.id || undefined}
        style={({ level }) => ({ paddingLeft: level > 1 ? 32 : 4 })}
        onFocus={() => {
          onPoint(thing.id)
          if (moving !== null && moving !== thing.id) setMoving(null)
        }}
      >
        <TreeItemContent>
          {count > 0
            ? <Folds slot="chevron" className="canvas-folds"><Icon name="chevron" size={12} color="mut" /></Folds>
            : <span className="canvas-folds" />}
          <Icon name={icons[typeOf(thing)] ?? 'shape'} size={16} color="mut" />
          <span className="canvas-thing-name"><strong><Words>{says}</Words></strong> {isNamed && kindOf(thing)}</span>
          {isPicked && <Icon name="check" size={16} color={hasChanged ? 'mut' : 'done'} />}
          {signs(its)}
          <Face who={maker} people={people} size={20} />
        </TreeItemContent>
        <Collection items={parts} dependencies={[notes, things, people, picked, hasChanged, moving, selected]}>{drawThing}</Collection>
        <Collection items={inHtml.map((part) => ({ id: partKey({ id: thing.id, path: part.path }), part }))} dependencies={[notes, screens, selected]}>{({ id, part }) => drawPart(id, thing, part)}</Collection>
      </TreeItem>
    )
  }
  return (
    <div
      className="canvas-things"
      onBlur={({ currentTarget, relatedTarget }) => {
        if (currentTarget.contains(relatedTarget)) return
        onPoint(null)
        setMoving(null)
      }}
      ref={around}
      onContextMenu={context}
      // Before the list, which takes the arrows to the right and left for itself.
      onKeyDownCapture={(event) => {
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
          context(event)
          return
        }
        if (event.target instanceof Element && event.target.closest('button')) return
        const id = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-key]')?.dataset['key'] : undefined
        const part = id === undefined ? null : partAtKey(id)
        if (part && event.shiftKey && event.key === ' ' && event.currentTarget.contains(event.target as Node)) {
          event.preventDefault()
          event.stopPropagation()
          onPart(part, true)
          return
        }
        if (part && event.key === 'n' && !event.metaKey && !event.ctrlKey && off === undefined && event.currentTarget.contains(event.target as Node)) {
          event.preventDefault()
          event.stopPropagation()
          onNotePart(part)
          return
        }
        const thing = things.find((one) => one.id === id)
        if (!event.currentTarget.contains(event.target as Node) || !thing || event.metaKey || event.ctrlKey) return
        const step = steps[event.key]
        const isMoving = moving === thing.id
        if (isMoving && ['Enter', 'Escape', ' '].includes(event.key)) {
          event.preventDefault()
          event.stopPropagation()
          setMoving(null)
          return
        }
        const does =
          (event.altKey || isMoving) && step ? () => { onMove(thing.id, step[0] * (event.shiftKey ? 1 : 8), step[1] * (event.shiftKey ? 1 : 8)) }
          : event.key === 'n' ? () => { onNote(thing) }
          : event.key === 'Backspace' || event.key === 'Delete' ? () => { remove(thing.id) }
          : undefined
        if (!does || off !== undefined) return
        event.preventDefault()
        event.stopPropagation()
        does()
      }}
    >
      <p className="canvas-moving" role="status">{things.some(({ id }) => id === moving) && 'Use the arrow keys to move. Hold ⇧ for smaller steps. Press Enter to finish.'}</p>
      <div className="canvas-things-head">
        <Field label="Find a thing" hideLabel placeholder="Find a thing" look="medium" icon="search" value={find} onChange={setFind} />
        <span ref={adder}>
          <Menu label="Add to the canvas" width={170} button={<Button icon="plus" size="tall" off={off}>Add</Button>}>
            <MenuItem icon="shape" onAction={() => { setAdding('rectangle') }}>Box…</MenuItem>
            <MenuItem icon="text" onAction={() => { setAdding('text') }}>Text…</MenuItem>
          </Menu>
        </span>
      </div>
      <Tree
        {...lettersAreShortcuts}
        aria-label="Everything on this canvas"
        render={(tree) => <div {...tree} aria-multiselectable="true" />}
        className="canvas-things-list"
        items={top}
        dependencies={[notes, things, people, picked, hasChanged, typed, moving, screens, selected]}
        expandedKeys={unfolded}
        onExpandedChange={(open) => { if (typed === '') setFolded(new Set(top.flatMap(({ id }) => (open.has(id) ? [] : [id])))) }}
        onAction={(id) => { show(String(id)) }}
        renderEmptyState={() => (
          <Empty title={all.length === 0 ? 'Nothing here yet' : 'No matches'}>
            {all.length === 0 ? 'Draw on the canvas, or press Add.' : 'Try another word.'}
          </Empty>
        )}
      >
        {drawThing}
      </Tree>
      <section className="canvas-keys" aria-label="Keys">
        <h2>With the keyboard</h2>
        {[...screens.values()].some(({ parts }) => parts.size >= 400) && <p role="status">Only the first 400 parts of each screen are listed. Mark an area for anything else.</p>}
        <dl>
          <dt><Keys press={['↑', '↓']} /></dt><dd>Go through the list</dd>
          <dt><Keys press={['⇧', 'Space']} /></dt><dd>Select or deselect a part</dd>
          <dt><Keys press={['⏎']} /></dt><dd>Open the actions menu</dd>
          <dt><Keys press={['←', '→']} /></dt><dd>Collapse or expand a screen</dd>
          <dt><Keys press={['⌥', '←', '→']} /></dt><dd>Move. Hold ⇧ for smaller steps</dd>
          <dt><Keys press={['N']} /></dt><dd>Add a note</dd>
          <dt><Keys press={['⌫']} /></dt><dd>Delete item</dd>
          <dt><Keys press={['F6']} /></dt><dd>Switch between the canvas and the panel</dd>
        </dl>
      </section>
      {now && open.what === 'menu' && (
        <Menu label={called(now).name} anchor={line} isOpen side="bottom start" width={230} returnTo={returnTo} onOpenChange={(isOpen) => { if (!isOpen) setOpen((was) => (was?.what === 'menu' ? null : was)) }}>
          <MenuItem icon="comment" off={off} right={<Keys press={['N']} />} onAction={() => { onNote(now) }}>Write a note</MenuItem>
          {now.screen && <MenuItem icon="point" off={off} onAction={() => { setOpen({ id: now.id, what: 'area' }) }}>Mark an area…</MenuItem>}
          <MenuItem icon="text" off={off} onAction={() => { setName(now.name); setOpen({ id: now.id, what: 'name' }) }}>{now.name === '' ? 'Name…' : 'Rename…'}</MenuItem>
          <MenuItem icon="point" off={off} right={<Keys press={['←', '↑', '↓', '→']} />} onAction={() => { setMoving(now.id) }}>Move item</MenuItem>
          <MenuItem icon="docs" off={off} onAction={() => { onCopy(now.id) }}>Duplicate</MenuItem>
          {typeOf(now) === 'image' && <MenuItem icon="brush" off={off} onAction={() => { onTouchUp(now.id) }}>Touch up…</MenuItem>}
          {['frame', 'image'].includes(typeOf(now)) && <MenuItem icon="file" off={offline} onAction={() => { onTake('save', now.id) }}>Save as…</MenuItem>}
          {['frame', 'image'].includes(typeOf(now)) && <MenuItem icon="send" off={offline} onAction={() => { onTake('send', now.id) }}>Send to…</MenuItem>}
          {picked?.thing === now.n && onBuild && <MenuItem icon="mine" off={offline} onAction={onBuild}>Build this…</MenuItem>}
          {picked?.thing === now.n
            ? <MenuItem icon="undo" off={offline} onAction={() => { onPick(null) }}>Clear design choice</MenuItem>
            : <MenuItem icon="check" off={offline ?? noPick(now)} onAction={() => { onPick(now) }}>Pick this design…</MenuItem>}
          <MenuRule />
          <MenuItem icon="trash" off={off} right={<Keys press={['⌫']} />} onAction={() => { remove(now.id) }}>Delete</MenuItem>
        </Menu>
      )}
      {now && open.what === 'area' && (
        <Popup label="Mark an area" anchor={line} isOpen side="bottom start" returnTo={returnTo} onOpenChange={(isOpen) => { if (!isOpen) close() }}>
          <div className="canvas-ask">
            {['Left (%)', 'Top (%)', 'Width (%)', 'Height (%)'].map((label, i) => (
              <Field key={label} label={label} look="medium" autoFocus={i === 0} value={box[i] ?? ''} onChange={(n) => { setBox(box.with(i, n)) }} />
            ))}
            {!fits && <p role="alert">Keep the area inside the screen.</p>}
            <Button look="primary" off={off} isDisabled={!fits} onPress={() => { close(); onNote(now, { x, y, w, h }) }}>Write a note</Button>
          </div>
        </Popup>
      )}
      {now && open.what === 'name' && (
        <Popup label={`Name ${called(now).name}`} anchor={line} isOpen side="bottom start" returnTo={returnTo} onOpenChange={(isOpen) => { if (!isOpen) close() }}>
          <div className="canvas-ask">
            <Field label="Name" look="medium" autoFocus value={name} onChange={setName} hint="Agents can use this name to find it." onKeyDown={(event) => { if (event.key === 'Enter') sayName(); else event.continuePropagation() /* Esc closes the window around it. */ }} />
            <Button look="primary" off={off} onPress={sayName}>Save</Button>
          </div>
        </Popup>
      )}
      {adding && (
        <Popup label={adding === 'text' ? 'Add text' : 'Add a box'} anchor={adder} isOpen onOpenChange={(isOpen) => { if (!isOpen) setAdding(null) }}>
          <div className="canvas-ask">
            <Field label={adding === 'text' ? 'Text' : 'Box text (optional)'} look="medium" autoFocus value={words} onChange={setWords} onKeyDown={(event) => { if (event.key === 'Enter') add(); else event.continuePropagation() }} />
            <Button look="primary" off={off} isDisabled={adding === 'text' && words.trim() === ''} onPress={add}>Add</Button>
          </div>
        </Popup>
      )}
    </div>
  )
}
