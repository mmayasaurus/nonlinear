import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { IconName } from '../../../icons/icons.ts'
import { Button, IconButton } from '../../../parts/button.tsx'
import { Swatches } from '../../../parts/choices.tsx'
import type { Drafting } from '../../../parts/drafts.ts'
import { Field } from '../../../parts/field.tsx'
import { Words } from '../../../parts/long-words.tsx'
import { Picker } from '../../../parts/picker.tsx'
import { Segments } from '../../../parts/segments.tsx'
import { Slider } from '../../../parts/slider.tsx'
import { Tick } from '../../../parts/tick.tsx'
import { toast, useBelowToasts } from '../../../parts/toast.tsx'
import type { Area } from '../../../wire/Area.ts'
import { Problem, useSending } from '../../panes/sending.tsx'
import { WRITING } from '../../shortcuts/use-shortcuts.ts'
import { original, paint, saved, smaller, Steps } from './draw.ts'
import { hexOf } from './pixels.ts'
import { inside, isUntouched, middleOf, plain, readTouched, scaled, sizeAfter, type Cut, type Filter, type Look, type ShapeKind, type Step, type Touched } from './steps.ts'
import './editor.css'

// A picture of the canvas, touched up in its place. The original stays as it came, and everything here is a
// step that can be taken back.

type Tool = 'crop' | 'brush' | 'eraser' | 'fill' | 'pick' | 'shape' | 'text'
const tools: readonly { id: Tool; icon: IconName; name: string; says: string }[] = [
  { id: 'crop', icon: 'crop', name: 'Crop', says: 'Drag over the part you want to keep.' },
  { id: 'brush', icon: 'brush', name: 'Brush', says: 'Drag to paint.' },
  { id: 'eraser', icon: 'eraser', name: 'Eraser', says: 'Drag over what you want to erase. The canvas shows through.' },
  { id: 'fill', icon: 'bucket', name: 'Fill', says: 'Click an area to fill it with the color.' },
  { id: 'pick', icon: 'dropper', name: 'Pick a color', says: 'Click a color in the picture to use it.' },
  { id: 'shape', icon: 'shape', name: 'Shapes', says: 'Drag to draw a shape. The arrow keys move it.' },
  { id: 'text', icon: 'text', name: 'Text', says: 'Enter text, then click to place it. Use the arrow keys to move it.' },
]

/* eslint-disable no-restricted-syntax -- What somebody paints with on their own picture. No theme changes it. */
const colors = [
  { id: '#1e1e1e', name: 'Black' }, { id: '#ffffff', name: 'White' }, { id: '#e03131', name: 'Red' }, { id: '#f08c00', name: 'Orange' },
  { id: '#ffd43b', name: 'Yellow' }, { id: '#2f9e44', name: 'Green' }, { id: '#1971c2', name: 'Blue' }, { id: '#9c36b5', name: 'Purple' },
] as const
/* eslint-enable no-restricted-syntax */

const filters: readonly { id: Filter; name: string }[] = [
  { id: 'none', name: 'No filter' }, { id: 'vivid', name: 'Vivid' }, { id: 'warm', name: 'Warm' }, { id: 'cool', name: 'Cool' }, { id: 'faded', name: 'Faded' },
  { id: 'gray', name: 'Black and white' }, { id: 'sepia', name: 'Sepia' }, { id: 'negative', name: 'Negative' },
]
const cuts: readonly { id: Cut; name: string }[] = [
  { id: 'rounded', name: 'Rounded corners' }, { id: 'circle', name: 'Circle' }, { id: 'diamond', name: 'Diamond' }, { id: 'heart', name: 'Heart' }, { id: 'star', name: 'Star' },
]
const sliders = [['brightness', 'Brightness', -100], ['contrast', 'Contrast', -100], ['saturation', 'Saturation', -100], ['warmth', 'Warmth', -100], ['blur', 'Blur', 0]] as const
const ratios = [{ id: '1', name: 'Square' }, { id: '4:3', name: '4:3' }, { id: '16:9', name: '16:9' }, { id: '9:16', name: '9:16' }] as const
const ratioOf = (id: string) => { const [w = 1, h = 1] = id.split(':').map(Number); return w / h }

export interface Result {
  picture: Blob
  /** How many pixels it shows now, and how many it showed when it was opened. */
  size: { w: number; h: number }
  before: { w: number; h: number }
  /** `null`: it is its original again. */
  touched: Touched | null
}
export interface EditorProps {
  /** Its own among the pictures of this canvas. The draft is called `picture` and this. */
  id: string
  name: string
  start: Touched
  getPicture: (sha: string) => Promise<Blob>
  keepPicture: (picture: Blob, name: string) => Promise<string>
  /** Takes the background out of a picture that the server has. */
  onCutOut: (sha: string) => Promise<string>
  onSave: (result: Result, asCopy: boolean) => Promise<void>
  onClose: () => void
  /** Opens this picture again, after somebody took back that they discarded their changes. */
  onOpenAgain: () => void
  drafting: Drafting
  off: string | undefined
}

const isSame = (one: Touched, other: Touched) => JSON.stringify(one) === JSON.stringify(other)
const pngOf = (sheet: HTMLCanvasElement) => new Promise<Blob>((done, fail) => { sheet.toBlob((blob) => { if (blob) done(blob); else fail(new Error('This picture is too large for this tool.')) }, 'image/png') })

export function PictureEditor({ id, name, start, getPicture, keepPicture, onCutOut, onSave, onClose, onOpenAgain, drafting, off }: EditorProps) {
  const draft = `picture ${id}`
  const [{ all, at }, setPast] = useState<{ all: readonly Touched[]; at: number }>(() => {
    const text = drafting.drafts[draft]?.text
    let kept: Touched | null = null
    try {
      kept = text === undefined ? null : readTouched({ touched: JSON.parse(text) as unknown })
    } catch {
      // It isn't ours, so it is left alone.
    }
    const goesOn = kept?.from === start.from && !isSame(kept, start)
    return kept && goesOn ? { all: [start, kept], at: 1 } : { all: [start], at: 0 }
  })
  const now = all[at] ?? start
  /** Somebody comes back to changes that they hadn't saved. */
  const [isBack] = useState(at > 0)
  /** What the picture was when these changes were begun. Another window or an agent can have changed it since. */
  const [isOther] = useState(() => { const from = drafting.drafts[draft]?.from; return at > 0 && from !== undefined && from !== '' && from !== JSON.stringify(start) })
  const [first, setFirst] = useState<{ sheet: HTMLCanvasElement; type: string } | string | null>(null)
  const [without, setWithout] = useState<{ sha: string; sheet: HTMLCanvasElement } | null>(null)
  const [steps] = useState(() => new Steps())
  const [quickSteps] = useState(() => new Steps())
  const [tool, setTool] = useState<Tool | null>(null)
  const [color, setColor] = useState<string>(colors[2].id)
  const [width, setWidth] = useState(3)
  const [kind, setKind] = useState<ShapeKind>('box')
  const [isFull, setFull] = useState(false)
  const [words, setWords] = useState('')
  const [textSize, setTextSize] = useState(8)
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null)
  const [picked, setArea] = useState<Area | null>(null)
  /** What the hand draws right now. */
  const [way, setWay] = useState<readonly (readonly [number, number])[]>([])
  /** A slider that is being dragged. */
  const [moving, setMoving] = useState<Look | null>(null)
  const [isComparing, setComparing] = useState(false)
  const [room, setRoom] = useState({ w: 0, h: 0 })
  const stage = useRef<HTMLDivElement>(null)
  const view = useRef<HTMLCanvasElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const textField = useRef<HTMLTextAreaElement>(null)
  useBelowToasts(bar)
  const { send, stateOf } = useSending()
  const isSaving = stateOf('save').isSending || stateOf('copy').isSending
  const isBusy = isSaving || stateOf('cut').isSending

  // ---- The original, and the one without its background ----

  const bring = useEffectEvent((sha: string) => getPicture(sha))
  useEffect(() => {
    let isOver = false
    bring(start.from).then(async (blob) => ({ sheet: await original(blob), type: blob.type })).then(
      (its) => { if (!isOver) setFirst(its) },
      () => { if (!isOver) setFirst('This picture couldn’t be opened. Close it and try again.') },
    )
    return () => { isOver = true }
  }, [start.from])
  const sheet = first !== null && typeof first !== 'string' ? first.sheet : null
  const { cut } = now
  useEffect(() => {
    if (cut === undefined || !sheet) return
    let isOver = false
    bring(cut).then(original).then((its) => { if (!isOver) setWithout({ sha: cut, sheet: its }) }, () => {
      if (!isOver) setFirst('The version without a background couldn’t be opened. Close it and try again.')
    })
    return () => { isOver = true }
  }, [cut, sheet])
  const below = cut === undefined ? sheet : without?.sha === cut ? without.sheet : null

  // ---- Steps ----

  // By what is there then: the background can be gone a second later, and somebody has gone on meanwhile.
  const change = (to: (was: Touched) => Touched) => {
    setPast((was) => {
      const old = was.all[was.at] ?? start
      const next = to(old)
      return isSame(next, old) ? was : { all: [...was.all.slice(0, was.at + 1), next], at: was.at + 1 }
    })
  }
  const put = (next: Touched) => { change(() => next) }
  const add = (step: Step) => { put({ ...now, steps: [...now.steps, step] }) }
  const look = moving ?? now.look
  const setLook = (to: Partial<Look>, isDone: boolean) => {
    const next = { ...now.look, ...to }
    setMoving(isDone ? null : next)
    if (isDone) put({ ...now, look: next })
  }
  const go = (to: number) => { setPast({ all, at: Math.min(all.length - 1, Math.max(0, to)) }) }
  const size = useMemo(() => (below ? now.steps.reduce(sizeAfter, { w: below.width, h: below.height }) : null), [below, now.steps])
  // Turning, resizing or undoing can change the bounds while the crop tool is open.
  const area = picked && size ? inside(picked, size) : null
  /** How big a line or a letter is in this picture: the same share of a small one and of a big one. */
  const share = size ? Math.max(size.w, size.h) / 400 : 1
  const thick = Math.max(1, width * share)
  const text = useMemo(() => (size && tool === 'text' && words.trim() !== ''
    ? { text: { words, color, size: textSize * 4 * share, ...(spot ?? { x: size.w * 0.1, y: size.h * 0.4 }) } }
    : null), [size, tool, words, color, textSize, share, spot])
  /** All that is seen, so also a text that nobody has pressed "Add text" for. */
  const whole = useMemo<Touched>(() => (text ? { ...now, steps: [...now.steps, text] } : now), [now, text])
  // Nothing is lost if the window goes, and whoever comes back goes on here.
  const keep = useEffectEvent((what: Touched) => {
    if (!isSame(what, start)) drafting.write(draft, JSON.stringify(what), JSON.stringify(start), 'choice')
    else if (drafting.drafts[draft] !== undefined) drafting.throwAway(draft)
  })
  const hasWritten = useRef(false)
  useEffect(() => {
    if (text) hasWritten.current = true
    if (at > 0 || all.length > 1 || hasWritten.current) keep(whole)
  }, [whole, text, at, all.length])
  const [begin, end] = [way[0], way.at(-1)]
  const drawing: Step | null = !begin || !end ? text
    : tool === 'brush' ? { stroke: { way, width: thick * 2, color } }
    : tool === 'eraser' ? { erase: { way, width: thick * 3 } }
    : tool === 'shape' ? { shape: { kind, from: begin, to: end, width: thick, color, isFull } }
    : text

  // ---- What is seen ----

  // The colors of a big picture take too long for each pixel that a slider moves.
  const quick = useMemo(() => below && smaller(below), [below])
  const stepsOfQuick = useMemo(() => (quick ? now.steps.map((step) => scaled(step, quick.by)) : []), [quick, now.steps])
  useEffect(() => {
    const box = stage.current
    if (!box) return
    const sees = new ResizeObserver(() => { setRoom({ w: box.clientWidth, h: box.clientHeight }) })
    sees.observe(box)
    box.focus()
    return () => { sees.disconnect() }
  }, [])
  const shown = isComparing && sheet ? { w: sheet.width, h: sheet.height } : size
  // Space for the tool bar below it.
  const zoom = shown && room.w > 0 ? Math.min(2, (room.w - 48) / shown.w, (room.h - 132) / shown.h) : 0
  useLayoutEffect(() => {
    const to = view.current
    if (!to || !below || !shown || zoom <= 0) return
    const picture = isComparing && sheet ? sheet
      : moving && quick ? quickSteps.draw(quick.picture, { look, steps: stepsOfQuick })
      : steps.draw(below, { look, steps: now.steps })
    const sharp = zoom * window.devicePixelRatio
    to.width = Math.max(1, Math.round(shown.w * sharp))
    to.height = Math.max(1, Math.round(shown.h * sharp))
    const on = to.getContext('2d')
    if (!on) return
    on.imageSmoothingQuality = 'high'
    on.scale(to.width / shown.w, to.height / shown.h)
    on.drawImage(picture, 0, 0, shown.w, shown.h)
    if (drawing && !isComparing) paint(on, drawing)
  })
  const spotAt = ({ clientX, clientY }: { clientX: number; clientY: number }): readonly [number, number] => {
    const box = view.current?.getBoundingClientRect()
    return [Math.round((clientX - (box?.left ?? 0)) / zoom), Math.round((clientY - (box?.top ?? 0)) / zoom)]
  }

  // ---- The hand ----

  const choose = (to: Tool) => {
    const next = tool === to ? null : to
    addText()
    setTool(next)
    setWay([])
    setArea(next === 'crop' && size ? middleOf(size, size.w / size.h) : null)
  }
  const press = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 || !size || !below || tool === null || off !== undefined || isBusy) return
    const [x, y] = spotAt(event)
    const isIn = x >= 0 && y >= 0 && x < size.w && y < size.h
    if (tool === 'text') setSpot({ x, y })
    else if (tool === 'fill') { if (isIn) add({ fill: { x, y, color } }) }
    else if (tool === 'pick') {
      if (!isIn) return
      const [r = 0, g = 0, b = 0, a = 0] = steps.draw(below, { look, steps: now.steps }).getContext('2d')?.getImageData(x, y, 1, 1).data ?? []
      if (a > 0) setColor(hexOf(r, g, b))
    } else {
      event.currentTarget.setPointerCapture(event.pointerId)
      setWay([[x, y]])
    }
  }
  const move = (event: PointerEvent) => {
    if (!begin || !size) return
    const [x, y] = spotAt(event)
    // Close together they only take room.
    if (end && Math.hypot(x - end[0], y - end[1]) * zoom < 2) return
    setWay([...way, [x, y]])
    if (tool === 'crop') setArea(inside({ x: Math.min(begin[0], x), y: Math.min(begin[1], y), w: Math.abs(x - begin[0]), h: Math.abs(y - begin[1]) }, size))
  }
  const release = () => {
    setWay([])
    if (!begin || !drawing || tool === 'crop' || tool === 'text') return
    if ('shape' in drawing && way.length < 2) return
    add(drawing)
  }
  const crop = () => {
    if (!area || !size) return
    if (area.w < size.w || area.h < size.h) add({ crop: area })
    setTool(null)
    setArea(null)
    // The button that was pressed goes away.
    stage.current?.focus()
  }
  const addText = () => {
    if (!text) return
    put(whole)
    setWords('')
    setSpot(null)
  }
  const addShape = () => {
    if (!size) return
    const its = middleOf(size, 1.6)
    add({ shape: { kind, from: [Math.round(its.x + its.w * 0.25), Math.round(its.y + its.h * 0.25)], to: [Math.round(its.x + its.w * 0.75), Math.round(its.y + its.h * 0.75)], width: thick, color, isFull } })
  }
  /** The arrow keys move what was placed last: the area to crop, or a text, or a shape. */
  const nudge = (x: number, y: number) => {
    if (!size) return
    if (tool === 'crop' && area) {
      setArea({ ...area, x: Math.min(size.w - area.w, Math.max(0, area.x + x)), y: Math.min(size.h - area.h, Math.max(0, area.y + y)) })
      return
    }
    if (text) {
      setSpot({ x: text.text.x + x, y: text.text.y + y })
      return
    }
    const last = now.steps.at(-1)
    const moved: Step | null = !last ? null
      : 'shape' in last ? { shape: { ...last.shape, from: [last.shape.from[0] + x, last.shape.from[1] + y], to: [last.shape.to[0] + x, last.shape.to[1] + y] } }
      : 'text' in last ? { text: { ...last.text, x: last.text.x + x, y: last.text.y + y } }
      : null
    if (moved) put({ ...now, steps: [...now.steps.slice(0, -1), moved] })
  }
  const onKeyDown = (event: KeyboardEvent) => {
    // As from a dialog, no key goes on to the canvas or the window behind it. A list that is open has its own.
    event.stopPropagation()
    if (isSaving || event.defaultPrevented || !(event.target instanceof Element) || !event.currentTarget.contains(event.target)) return
    const inField = event.target.closest(WRITING) !== null
    if (event.metaKey && event.key.toLowerCase() === 'z' && !inField) {
      event.preventDefault()
      go(at + (event.shiftKey ? 1 : -1))
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      if (tool !== null) choose(tool)
      else if (!inField && !isBusy) {
        leave()
        return
      }
      stage.current?.focus()
      return
    }
    if (event.target !== stage.current) return
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (by) {
      event.preventDefault()
      const far = Math.max(1, Math.round((event.shiftKey ? 1 : 8) * share))
      nudge((by[0] ?? 0) * far, (by[1] ?? 0) * far)
    } else if (event.key === 'Enter' && tool === 'crop') crop()
  }

  // ---- Sending ----

  const removeBackground = () => {
    if (!sheet || isBusy) return
    send('cut', async () => {
      // As it is seen here: turned as the camera noted it, and in a form that the Mac can read.
      const cutOut = await onCutOut(await keepPicture(await pngOf(sheet), 'original.png'))
      change((was) => ({ ...was, cut: cutOut }))
    })
  }
  const save = (asCopy: boolean) => {
    if (isBusy || !below || !size || first === null || typeof first === 'string') return
    send(asCopy ? 'copy' : 'save', async () => {
      const touched = isUntouched(whole) ? null : whole
      const picture = touched ? await saved(steps.draw(below, whole), first.type) : await getPicture(whole.from)
      await onSave({ picture, size, touched, before: start.steps.reduce(sizeAfter, { w: first.sheet.width, h: first.sheet.height }) }, asCopy)
      drafting.putAway(draft, JSON.stringify(whole))
      onClose()
    })
  }
  const isNew = !isSame(whole, start)
  const leave = () => {
    if (isBusy) return
    onClose()
    if (!isNew) return
    drafting.throwAway(draft)
    toast({ text: 'Picture edits discarded.', onlyWayBack: true, action: { name: 'Undo', icon: 'undo', onPress: () => {
      drafting.write(draft, JSON.stringify(whole), JSON.stringify(start), 'choice')
      onOpenAgain()
    } } })
  }
  const its = tools.find((one) => one.id === tool)
  const noRoom = below === null
  const canSave = !noRoom && !isBusy && way.length === 0 && moving === null
  const paints = tool === 'brush' || tool === 'fill' || tool === 'shape' || tool === 'text' || tool === 'pick'
  const problem = stateOf('save').problem ?? stateOf('copy').problem ?? (typeof first === 'string' ? first : undefined)

  return (
    <div className="picture-editor" role="group" aria-label={`Touch up ${name}`} onKeyDown={onKeyDown}>
      <div className="picture-stage" inert={isSaving} ref={stage} tabIndex={0} role="application" aria-label={its ? `${name}. ${its.says}` : name}>
        {noRoom && typeof first !== 'string' && <p role="status">Loading picture…</p>}
        {!noRoom && shown && zoom > 0 && (
          <div className="picture-sheet" data-tool={tool ?? undefined} style={{ width: shown.w * zoom, height: shown.h * zoom }}>
            <canvas ref={view} onPointerDown={press} onPointerMove={move} onPointerUp={release} onPointerCancel={() => { setWay([]) }} />
            {tool === 'crop' && area && !isComparing && <span className="picture-crop" style={{ left: area.x * zoom, top: area.y * zoom, width: area.w * zoom, height: area.h * zoom }} />}
          </div>
        )}
        {isComparing && <span className="picture-says" role="status">Original</span>}
        <div className="canvas-tools" ref={bar}>
          <div className="canvas-bar" role="toolbar" aria-label="Picture tools">
            {tools.map((one) => (
              <span key={one.id} className="canvas-tool" title={one.name} data-on={tool === one.id || undefined}>
                <IconButton icon={one.icon} label={one.name} size={34} iconSize={19} aria-pressed={tool === one.id} off={off} onPress={() => { choose(one.id) }} />
              </span>
            ))}
            <span className="canvas-tool"><IconButton icon="undo" label="Undo (⌘Z)" size={34} iconSize={19} again isDisabled={at === 0} onPress={() => { go(at - 1) }} /></span>
            <span className="canvas-tool"><IconButton icon="redo" label="Redo (⇧⌘Z)" size={34} iconSize={19} again isDisabled={at === all.length - 1} onPress={() => { go(at + 1) }} /></span>
          </div>
        </div>
      </div>
      <aside className="canvas-side picture-side" aria-label="Touch up">
        <div className="canvas-side-head picture-head">
          <strong><Words>{name}</Words></strong>
          <Button size="small" isDisabled={isUntouched(whole)} onPressStart={() => { setComparing(true) }} onPressEnd={() => { setComparing(false) }}>Hold to see the original</Button>
        </div>
        <div className="canvas-side-body picture-body" inert={isSaving}>
          {!its && (
            <p className="picture-part">
              {isBack && isNew ? (isOther ? 'The picture changed since your last edits. Save your edits as a copy to keep both versions.' : 'Your previous edits are here but haven’t been saved yet.') : 'Pick a tool below the picture, or make a change here.'} You can always restore the original.
            </p>
          )}
          {its && (
            <Part called={its.name}>
              <p>{its.says}</p>
              {tool === 'text' && <Field label="Text" hideLabel look="medium" lines={2} autoFocus inputRef={textField} value={words} onChange={setWords} />}
              {paints && (
                <>
                  <Swatches label="Color" hideLabel choices={colors.map((one) => ({ ...one, show: <span className="picture-color" style={{ background: one.id }} /> }))} value={colors.find((one) => one.id === color)?.id ?? null} onChange={setColor} />
                  <ColorNumber color={color} onColor={setColor} />
                </>
              )}
              {tool === 'shape' && (
                <>
                  <Segments label="Shape" choices={[{ id: 'box', name: 'Box' }, { id: 'ellipse', name: 'Circle' }, { id: 'line', name: 'Line' }, { id: 'arrow', name: 'Arrow' }]} value={kind} onChange={setKind} />
                  {(kind === 'box' || kind === 'ellipse') && <Tick label="Fill the shape" isSelected={isFull} onChange={setFull} />}
                </>
              )}
              {(tool === 'brush' || tool === 'eraser' || tool === 'shape') && <Line name="Width" value={width} from={1} to={20} onMove={setWidth} onDone={setWidth} />}
              {tool === 'shape' && <Button size="small" icon="plus" off={off} isDisabled={noRoom} onPress={addShape}>Add in the middle</Button>}
              {tool === 'text' && (
                <>
                  <Line name="Size" value={textSize} from={2} to={30} onMove={setTextSize} onDone={setTextSize} />
                  <Button size="small" icon="plus" off={off} isDisabled={text === null} onPress={() => { addText(); textField.current?.focus() }}>Add text</Button>
                </>
              )}
              {tool === 'crop' && size && area && (
                <>
                  <div className="picture-row">{ratios.map(({ id: ratio, name: called }) => <Button key={ratio} size="small" onPress={() => { setArea(middleOf(size, ratioOf(ratio))) }}>{called}</Button>)}</div>
                  <Numbers label="Part to keep" value={{ w: area.w, h: area.h }} most={size} onChange={({ w, h }) => { setArea(inside({ ...area, w, h }, size)) }} />
                  <Button size="small" look="primary" icon="check" off={off} onPress={crop}>Crop</Button>
                </>
              )}
            </Part>
          )}
          <Part called="Background">
            {/* One button for both, so that it keeps the focus. */}
            <Button size="small" icon={now.cut === undefined ? 'person' : 'undo'} off={off} isDisabled={now.cut === undefined && noRoom} isPending={stateOf('cut').isSending} onPress={() => { if (now.cut === undefined) removeBackground(); else put({ from: now.from, look: now.look, steps: now.steps }) }}>{now.cut === undefined ? 'Remove background' : 'Restore background'}</Button>
            <Problem>{stateOf('cut').problem}</Problem>
            {now.cut === undefined && stateOf('cut').problem === undefined && <p>This happens on your Mac. The picture isn’t sent anywhere.</p>}
          </Part>
          <Part called="Filter">
            <Picker label="Filter" none="No filter" caret look="field" size="medium" choices={filters} value={look.filter} onChange={(to) => { setLook({ filter: to }, true) }} off={off} />
            {look.filter !== 'none' && <Line name="Strength" value={look.strength} from={0} to={100} off={off} onMove={(to) => { setLook({ strength: to }, false) }} onDone={(to) => { setLook({ strength: to }, true) }} />}
          </Part>
          <Part called="Adjust">
            {sliders.map(([key, called, from]) => <Line key={key} name={called} value={look[key]} from={from} to={100} off={off} onMove={(to) => { setLook({ [key]: to }, false) }} onDone={(to) => { setLook({ [key]: to }, true) }} />)}
          </Part>
          <Part called="Shape and size">
            <div className="picture-row">
              <span title="Turn left" className="picture-back"><IconButton icon="turn" label="Turn left" framed off={off} again isDisabled={noRoom} onPress={() => { add({ turn: 3 }) }} /></span>
              <span title="Turn right"><IconButton icon="turn" label="Turn right" framed off={off} again isDisabled={noRoom} onPress={() => { add({ turn: 1 }) }} /></span>
              <span title="Flip left to right"><IconButton icon="mirror" label="Flip left to right" framed off={off} again isDisabled={noRoom} onPress={() => { add({ mirror: 'x' }) }} /></span>
              <span title="Flip top to bottom" className="picture-over"><IconButton icon="mirror" label="Flip top to bottom" framed off={off} again isDisabled={noRoom} onPress={() => { add({ mirror: 'y' }) }} /></span>
            </div>
            <Picker label="Cut into a shape" none="Cut into a shape…" caret look="field" size="medium" choices={cuts} value={null} onChange={(to) => { if (!noRoom) add({ cut: to }) }} off={off} />
            {size && <Numbers key={`${String(size.w)} ${String(size.h)}`} label="Size in pixels" value={size} keepsRatio most={{ w: 8_000, h: 8_000 }} onChange={(to) => { if (off === undefined) add({ size: to }) }} />}
          </Part>
          {!isUntouched(whole) && <Button look="text" size="small" icon="undo" onPress={() => { setWords(''); put({ from: now.from, look: plain, steps: [] }); stage.current?.focus() }}>Restore original</Button>}
        </div>
        <div className="canvas-side-foot picture-foot">
          <Problem>{problem}</Problem>
          <div className="picture-row">
            <Button isDisabled={isBusy} onPress={leave}>{isNew ? 'Discard' : 'Close'}</Button>
            <Button off={off} isDisabled={!canSave} isPending={stateOf('copy').isSending} onPress={() => { save(true) }}>Save as a copy</Button>
            <Button look="primary" off={off} isDisabled={!canSave || !isNew} isPending={stateOf('save').isSending} onPress={() => { save(false) }}>Save</Button>
          </div>
        </div>
      </aside>
    </div>
  )
}

const Part = ({ called, children }: { called: string; children: ReactNode }) => <section className="picture-part"><h2>{called}</h2>{children}</section>

function Line({ name, value, from, to, onMove, onDone, off }: { name: string; value: number; from: number; to: number; onMove: (to: number) => void; onDone: (to: number) => void; off?: string | undefined }) {
  return (
    <div className="picture-line">
      <span>{name}</span>
      <Slider label={name} value={value} from={from} to={to} step={1} onChange={onMove} onChangeEnd={onDone} off={off} />
      <span>{value}</span>
    </div>
  )
}

/** A color by its number: it also shows what was picked in the picture. */
function ColorNumber({ color, onColor }: { color: string; onColor: (color: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null)
  const done = () => {
    const hex = /^#?([0-9a-f]{6})$/i.exec(typed?.trim() ?? '')?.[1]
    if (hex !== undefined) onColor(`#${hex.toLowerCase()}`)
    setTyped(null)
  }
  return (
    <div className="picture-line">
      <span className="picture-color" style={{ background: color }} />
      <Field label="Hex color" hideLabel look="medium" value={typed ?? color} onChange={setTyped} onBlur={done} onKeyDown={({ key }) => { if (key === 'Enter') done() }} />
    </div>
  )
}

/** Width and height. They count once the field is left, or with Enter. */
function Numbers({ label, value, most, keepsRatio = false, onChange }: { label: string; value: { w: number; h: number }; most: { w: number; h: number }; keepsRatio?: boolean; onChange: (to: { w: number; h: number }) => void }) {
  const [typed, setTyped] = useState<{ side: 'w' | 'h'; text: string } | null>(null)
  const done = () => {
    if (!typed) return
    const { side, text } = typed
    setTyped(null)
    const number = Math.round(Number(text))
    if (!Number.isFinite(number) || number < 1 || number === value[side]) return
    if (!keepsRatio) {
      onChange({ ...value, [side]: Math.min(most[side], number) })
      return
    }
    // Neither side gets longer than it may, and both by the same.
    const share = Math.min(number / value[side], most.w / value.w, most.h / value.h)
    onChange({ w: Math.max(1, Math.round(value.w * share)), h: Math.max(1, Math.round(value.h * share)) })
  }
  const field = (side: 'w' | 'h', called: string) => (
    <Field label={called} look="medium" inputMode="numeric" value={typed?.side === side ? typed.text : String(value[side])} onChange={(text) => { setTyped({ side, text }) }} onBlur={done} onKeyDown={({ key }) => { if (key === 'Enter') done() }} />
  )
  return <div className="picture-numbers" role="group" aria-label={label}>{field('w', 'Width')}{field('h', 'Height')}</div>
}
