import { memo, useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps, type CSSProperties, type DragEvent, type KeyboardEvent, type PointerEvent, type ReactNode, type WheelEvent } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { useClock } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { useFocusBack, useGoesAway } from '../../parts/hanging.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule, MenuSection } from '../../parts/menu.tsx'
import { NoteList, NoteSign, NoteThread, Face, type People } from '../../parts/notes/notes.tsx'
import { PageHead } from '../../parts/page-head.tsx'
import { Segments } from '../../parts/segments.tsx'
import { toast } from '../../parts/toast.tsx'
import type { Writing } from '../../store/hooks.tsx'
import type { Area } from '../../wire/Area.ts'
import type { CanvasChange } from '../../wire/CanvasChange.ts'
import type { CanvasLink } from '../../wire/CanvasLink.ts'
import type { CanvasMark } from '../../wire/CanvasMark.ts'
import type { CanvasPick } from '../../wire/CanvasPick.ts'
import type { CanvasRow } from '../../wire/CanvasRow.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { CanvasView } from '../../wire/CanvasView.ts'
import type { NewNote } from '../../wire/NewNote.ts'
import type { NoteView } from '../../wire/NoteView.ts'
import type { Overtaken } from '../../wire/Overtaken.ts'
import { Problem, useSending } from '../panes/sending.tsx'
import { counted } from '../said/said.ts'
import { Changes } from './changes.tsx'
import type { Api, ExcalidrawProps, HowToSave } from './excalidraw.ts'
import { IntoIssues, type Wanted } from './into-issues.tsx'
import { Links } from './links.tsx'
import { areaOf, dragged, isWhole, liesOn, markNow, partAt, partOf, pathOf, placeOf, whereIs, type PartAt } from './marks.ts'
import { PictureEditor, type Result } from './picture/editor.tsx'
import { asPicture, pictures } from './picture/kind.ts'
import { plain, readTouched, type Touched } from './picture/steps.ts'
import type { LinkRow } from './places.tsx'
import { boxOf, nameOf, insideOf, titled } from './said.ts'
import { SaveAs } from './save-as.tsx'
import { pictureOfScreen } from './screen-picture.ts'
import { SendTo, type Destination } from './send-to.tsx'
import { usePicture } from './sketch.tsx'
import { askFor, Start, type Begins } from './start.tsx'
import type { Shape, Sync } from './sync.ts'
import { fileNameOf, partsOf, type Part } from './take.tsx'
import { goesOnIn, Talk, type Askable } from './talk.tsx'
import { Things } from './things.tsx'
import { Tools, Zoom, type Marking, type ScreenSize, type Tool } from './tools.tsx'
import './canvas.css'

export interface CanvasProps {
  canvas: CanvasRow
  /** What the server had when the canvas was opened. */
  first: CanvasView
  /** What was changed since then. */
  news: CanvasView | undefined
  onApplied?: (canvas: CanvasRow) => void
  drawingProblem?: string | undefined
  notesProblem?: string | undefined
  notes: readonly NoteView[] | undefined
  sync: Sync
  /** Where it belongs. */
  parent: { name: string; href: string } | undefined
  people: People
  /** The crew that can be asked, with what each of them does now: "On shift". */
  askable: readonly Askable[]
  /** The agents that wait for notes right now. */
  waiting: readonly string[]
  /** The name of the canvas, to write in. */
  title: Writing
  /** What a new canvas can begin with. */
  issues: readonly Begins[]
  issueHref: (id: string) => string
  /** The drafts of `canvas-7` are `note`, `note place` and `note for`, `talk`, `ask`, `talk for`, `pick why` and
      `issue 4` for the title of an issue. Those of `note-4` are an `answer`. */
  useDrafts: (about: string) => Drafting
  getPicture: (sha: string) => Promise<Blob>
  /** Keeps all of a picture, and gives its hash back. */
  keepPicture: (picture: Blob, name: string) => Promise<string>
  onNote: (note: NewNote) => Promise<unknown>
  onAnswer: (note: number, text: string) => Promise<unknown>
  onSettle: (note: number, settled: boolean) => Promise<unknown>
  onTrashNote: (note: number) => Promise<unknown>
  onTakeBack: (event: number) => void
  onTrash: () => void
  onPick: (pick: CanvasPick | null) => Promise<unknown>
  /** Files an issue. The picture of its note goes along. */
  onIssue: (wanted: Wanted & { picture: string | null }) => Promise<unknown>
  /** Takes the background out of a picture that the server has. Answers the hash of the new one. */
  onCutOut: (sha: string) => Promise<string>
  /** Asks where a file goes that the server has. Answers where it is, or `null` if nobody chose a place. */
  onSaveFile: (sha: string, name: string) => Promise<string | null>
  /** Where this can be sent besides the agents, by what was typed last in `onFindPlace`. */
  places: readonly Destination[]
  onFindPlace: (typed: string) => void
  /** Where it is linked. */
  links: readonly LinkRow[]
  onTakeOff: (link: CanvasLink) => Promise<unknown>
  /** Where agents changed the same things as somebody here a moment ago. */
  overtaken: { things: readonly Overtaken[]; event: number } | null
  onSeenOvertaken: () => void
  /** What waits for the server, while it is away. Drawing goes on. */
  off: string | undefined
  /** Why nothing here can be changed at all, such as in a backup that is only looked into. */
  readOnly: string | undefined
}

type Loaded = typeof import('./excalidraw.ts')
type Side = 'talk' | 'notes' | 'changes' | 'things'
/** What of the drawing's own state the page goes by. */
interface View {
  x: number
  y: number
  zoom: number
  tool: string
  /** What is selected, by its IDs. */
  selected: string
}
/** A drawing of Excalidraw's, which this can take in and save. */
const DRAWING = '.excalidraw'
/** Where touching up a picture begins. One that was cropped by Excalidraw is its whole self, and cropped. */
function startOf(shape: Shape): Touched {
  const touched = readTouched(shape['customData'])
  if (touched) return touched
  const crop = shape['crop'] as { x: number; y: number; width: number; height: number } | null | undefined
  return { from: String(shape['fileId']), look: plain, steps: crop ? [{ crop: { x: Math.round(crop.x), y: Math.round(crop.y), w: Math.round(crop.width), h: Math.round(crop.height) } }] : [] }
}
/** Around the spot, on the picture that goes along with a note. */
const MARGIN = 24
/** A picture is this wide at most when it comes. All of it is kept, and it can be pulled bigger. */
const WIDEST = 480
/** The smallest area with all of these in it. */
const around = (areas: readonly Area[]): Area => {
  const [x, y] = [Math.min(...areas.map((area) => area.x)), Math.min(...areas.map((area) => area.y))]
  return { x, y, w: Math.max(...areas.map((area) => area.x + area.w)) - x, h: Math.max(...areas.map((area) => area.y + area.h)) - y }
}
const isDark = () => document.documentElement.dataset['theme']?.endsWith('-dark') === true
const onTheme = (tell: () => void) => {
  const sees = new MutationObserver(tell)
  sees.observe(document.documentElement, { attributeFilter: ['data-theme'] })
  return () => { sees.disconnect() }
}
const noNotes: readonly NoteView[] = []
const none: ReadonlyMap<number, Shape> = new Map()

export function Canvas(props: CanvasProps) {
  const { canvas, first, news, notes = noNotes, onApplied, sync, people, useDrafts, getPicture, keepPicture, off, readOnly, overtaken, onPick } = props
  const drafting = useDrafts(`canvas-${String(canvas.id)}`)
  const [loaded, setLoaded] = useState<Loaded | 'failed' | null>(null)
  const [api, setApi] = useState<Api | null>(null)
  const [isThere, setThere] = useState(false)
  const [changes, setChanges] = useState(first.changes)
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1, tool: 'selection', selected: '' })
  /** Goes up with each picture that Excalidraw draws of something new, so that the notes follow. */
  const [drawn, setDrawn] = useState(0)
  const [isMarking, setIsMarking] = useState(false)
  const [marking, setMarking] = useState<Marking>('spot')
  const [side, setSide] = useState<Side>('notes')
  const [hasSide, setHasSide] = useState(() => window.innerWidth >= 1100)
  const [openNote, setOpenNote] = useState<number | null>(null)
  /** What the list of things or the pointer is on. */
  const [pointed, setPointed] = useState<string | null>(null)
  const [picking, setPicking] = useState<CanvasThing | null>(null)
  const [isMaking, setIsMaking] = useState(false)
  /** What is being saved, sent or linked, and of which part it began. */
  const [taking, setTaking] = useState<{ what: 'save' | 'send' | 'links'; from: string; isLinking?: true } | null>(null)
  const [isNaming, setIsNaming] = useState(props.title.isWritten)
  /** The picture that is being touched up, as it was when that began. It can change or go meanwhile. */
  const [touching, setTouching] = useState<Shape | null>(null)
  const [findPlace, setFindPlace] = useState('')
  /** A selection that somebody took out of their message. */
  const [leftOut, setLeftOut] = useState('')
  const maker = useRef<HTMLSpanElement>(null)
  const more = useRef<HTMLSpanElement>(null)
  const [arrived, setArrived] = useState<{ things: readonly number[]; by: string; n: number } | null>(null)
  const { stateOf, send } = useSending()
  const isSending = (key: string) => stateOf(key).isSending
  const problemOf = (key: string) => stateOf(key).problem
  const ground = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLElement>(null)
  const chooser = useRef<HTMLInputElement>(null)
  const theme = useSyncExternalStore(onTheme, () => (isDark() ? 'dark' : 'light'))
  const saving = useSyncExternalStore(sync.subscribe, sync.state)
  const its = loaded === 'failed' ? null : loaded

  useEffect(() => {
    let isOver = false
    import('./excalidraw.ts').then((all) => { if (!isOver) setLoaded(all) }, () => { if (!isOver) setLoaded('failed') })
    return () => { isOver = true }
  }, [])

  // ---- The drawing, and what comes from the server ----

  // An event of the effects below, and no dependency: whoever gives `getPicture` makes it anew at each draw.
  const bringPictures = useEffectEvent((all: Loaded, to: Api, things: readonly CanvasThing[]) => {
    for (const { body } of things) {
      const { fileId } = body as { fileId?: unknown }
      if (typeof fileId !== 'string' || to.getFiles()[fileId]) continue
      getPicture(fileId).then(dataOf).then(({ type, data }) => { all.addPicture(to, { sha: fileId, type, data }) }, () => undefined) // Its frame shows that something is missing.
    }
  })

  const begin = useEffectEvent(async (all: Loaded, to: Api, isOver: () => boolean) => {
    await all.begun(to)
    await all.lettersFor(first.things)
    if (isOver()) return
    sync.open(all.boardOf(to), first.things, first.canvas.change)
    if (first.things.length > 0) to.scrollToContent(undefined, { fitToContent: true, maxZoom: 1 })
    bringPictures(all, to, first.things)
    setThere(true)
  })
  useEffect(() => {
    if (!its || !api) return
    let isOver = false
    Promise.resolve().then(() => begin(its, api, () => isOver)).catch(() => { if (!isOver) setLoaded('failed') })
    let before = ''
    const look = () => {
      sync.changed()
      const { scrollX, scrollY, zoom, activeTool, selectedElementIds } = api.getAppState()
      const selected = Object.keys(selectedElementIds).sort().join(' ')
      setView((was) => (was.x === scrollX && was.y === scrollY && was.zoom === zoom.value && was.tool === activeTool.type && was.selected === selected ? was : { x: scrollX, y: scrollY, zoom: zoom.value, tool: activeTool.type, selected }))
      // Excalidraw counts each step of each shape.
      const all = api.getSceneElementsIncludingDeleted()
      const now = `${String(all.length)} ${String(all.reduce((sum, { version }) => sum + version, 0))}`
      if (now !== before) setDrawn((n) => n + 1)
      before = now
    }
    const stops = [api.onChange(look), api.onScrollChange(look)]
    return () => {
      isOver = true
      for (const stop of stops) stop()
      sync.close()
    }
  }, [its, api, sync])
  // Excalidraw is gone by the time an effect ends. What was typed in the last second is still there now.
  useLayoutEffect(() => {
    // The Mac asks the store before React gets a chance to unmount.
    window.addEventListener('nonlinear:leaving', sync.flush, true)
    return () => {
      window.removeEventListener('nonlinear:leaving', sync.flush, true)
      sync.flush()
    }
  }, [sync])
  useEffect(() => {
    if (!its || !api || !isThere || !news) return
    let isOver = false
    // Laid out in the wrong letters, a text would be cut off.
    its.lettersFor(news.things).then(() => {
      if (isOver) return
      sync.take(news.things, news.canvas.change)
      if (news.changes.length > 0) setChanges((old) => {
        const last = old.at(-1)?.n ?? 0
        return [...old, ...news.changes.filter(({ n }) => n > last)]
      })
      onApplied?.(news.canvas)
      bringPictures(its, api, news.things)
      setDrawn((n) => n + 1)
    }, () => undefined) // It never fails: it settles for the Mac's own letters.
    return () => { isOver = true }
  }, [its, api, isThere, news, sync, onApplied])

  const lastOther = changes.findLast(({ by }) => by !== 'owner')
  const [seenOther, setSeenOther] = useState(lastOther?.n)
  if (lastOther && lastOther.n !== seenOther) {
    setSeenOther(lastOther.n)
    setArrived({ things: lastOther.things, by: lastOther.by, n: lastOther.n })
  }

  const things = isThere ? sync.things() : first.things
  const byN = useMemo(() => {
    if (!api || !isThere || drawn < 0) return none
    const shapes = new Map((api.getSceneElementsIncludingDeleted() as unknown as readonly Shape[]).map((shape) => [shape.id, shape]))
    return new Map(sync.things().flatMap(({ id, n }) => {
      const shape = shapes.get(id)
      return shape && !shape.isDeleted ? [[n, shape] as const] : []
    }))
  }, [api, isThere, drawn, sync])

  // ---- Tools ----

  const tool: Tool = isMarking ? 'note' : (view.tool as Tool)
  const focusDrawing = () => { ground.current?.querySelector<HTMLElement>('.excalidraw-container, .excalidraw')?.focus() }
  const choose = (to: Tool) => {
    setIsMarking(to === 'note')
    setPointed(null)
    if (to === 'note') return
    api?.setActiveTool({ type: to })
    focusDrawing()
  }
  const middle = useCallback(() => {
    const box = ground.current?.getBoundingClientRect()
    return { x: (box?.width ?? 800) / 2 / view.zoom - view.x, y: (box?.height ?? 600) / 2 / view.zoom - view.y }
  }, [view])
  const at = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
    const box = ground.current?.getBoundingClientRect()
    return { x: (clientX - (box?.left ?? 0)) / view.zoom - view.x, y: (clientY - (box?.top ?? 0)) / view.zoom - view.y }
  }
  const addPictures = async (files: readonly File[], where: { x: number; y: number }) => {
    if (!its || !api || readOnly !== undefined) return
    const drawings = files.filter(({ name }) => name.toLowerCase().endsWith(DRAWING))
    const others = await Promise.all(files.filter((file) => !drawings.includes(file)).map(async (file) => ({ name: file.name, picture: await asPicture(file) })))
    const fine = others.filter(({ picture: { type } }) => type !== '')
    if (fine.length + drawings.length < files.length) toast({ text: 'Only pictures and Excalidraw files can go on a canvas.', note: 'Attach other files to the issue instead.', wrong: true })
    for (const file of drawings) await addDrawing(file, where)
    for (const [i, { name, picture: file }] of fine.entries()) {
      try {
        const [sha, { data, size }] = await Promise.all([keepPicture(file, name), dataOf(file).then(async (its) => ({ ...its, size: await sizeOf(its.data) }))])
        const share = Math.min(1, WIDEST / size.w)
        its.addPicture(api, { sha, type: file.type, data })
        its.draw(api, [{ type: 'image', fileId: sha, status: 'saved', x: where.x + i * 24, y: where.y + i * 24, width: size.w * share, height: size.h * share }])
      } catch (why) {
        toast({ text: `${name} wasn’t added.`, note: why instanceof Error ? why.message : String(why), wrong: true, stays: true })
      }
    }
  }
  /** What is in a drawing goes beside what is here, and takes the place of nothing. */
  const addDrawing = async (file: File, where: { x: number; y: number }) => {
    if (!its || !api) return
    const no = (note: string) => { toast({ text: `${file.name} wasn’t added.`, note, wrong: true, stays: true }) }
    try {
      const read = its.drawingIn(await file.text())
      if (!read || read.shapes.length === 0) {
        no(read ? 'There’s nothing drawn in it.' : 'This isn’t an Excalidraw file, or it’s damaged.')
        return
      }
      const used = new Set(read.shapes.map((shape) => shape['fileId']))
      const names = new Map<string, string>()
      for (const { id, data } of read.files.filter((one) => used.has(one.id))) {
        const blob = await fromData(data)
        const sha = await keepPicture(blob, 'picture')
        its.addPicture(api, { sha, type: blob.type, data })
        names.set(id, sha)
      }
      await its.lettersFor(read.shapes.map((body) => ({ body }) as unknown as CanvasThing))
      its.putDrawing(api, read.shapes, names, where)
      const lost = read.shapes.filter(({ type, fileId }) => type === 'image' && !names.has(String(fileId))).length
      if (lost > 0) no(`${counted(lost, 'picture')} in it couldn’t be read. Everything else is on the canvas.`)
    } catch (why) {
      no(why instanceof Error ? why.message : String(why))
    }
  }
  const showArea = useCallback((all: readonly (Shape | undefined)[]) => {
    const those = all.filter((one) => one !== undefined)
    if (api && those.length > 0) api.scrollToContent(those as unknown as Parameters<Api['scrollToContent']>[0], { fitToContent: true, animate: false, maxZoom: Math.max(1, view.zoom) })
  }, [api, view.zoom])

  // ---- Notes ----

  const [paused, setPaused] = useState(false)
  const draftPlace = drafting.drafts['note place']?.text
  const place = paused || readOnly !== undefined ? null : readPlace(draftPlace)
  const text = drafting.drafts['note']?.text ?? ''
  const who = drafting.drafts['note for']?.text ?? null
  const thingsById = useMemo(() => new Map(things.map((thing) => [thing.id, thing])), [things])
  const lies = place ? liesOn(place, [...byN.values()], thingsById) : []
  const madeBy = things.find(({ n }) => n === lies[0]?.thing)?.by
  const recipient = props.askable.find(({ name }) => name === who)?.name
  const asked = recipient ?? props.askable.find(({ name }) => name === madeBy)?.name ?? null
  const current = useRef(drafting)
  useLayoutEffect(() => { current.current = drafting }, [drafting])
  const sendingNote = isSending('note')
  const placeNote = useCallback((mark: CanvasMark) => {
    if (readOnly !== undefined || sendingNote) return
    setPointed(null)
    setPaused(false)
    drafting.write('note place', JSON.stringify(mark), undefined, 'choice')
    setIsMarking(false)
    setOpenNote(null)
  }, [drafting, readOnly, sendingNote])
  const dropNote = () => {
    if (isSending('note')) return
    if (text !== '') setPaused(true)
    else for (const name of ['note place', 'note for']) drafting.throwAway(name)
  }
  const addNote = () => {
    if (!place || !draftPlace || text.trim() === '' || readOnly !== undefined) return
    const spot = { change: sync.seen(), mark: place, on: lies }
    send('note', async () => {
      // The words count. If the picture can't be made or sent, the note goes without it.
      const picture = await pictureFor(place).catch(() => null)
      await props.onNote({ pin: { canvas: { canvas: canvas.id, spot } }, body: text.trim(), for_who: recipient ?? null, picture })
    }, () => {
      const sameText = current.current.drafts['note']?.text === text
      drafting.putAway('note', text)
      if (!sameText) return
      drafting.putAway('note place', draftPlace)
      if (who !== null) drafting.putAway('note for', who)
      setSide('notes')
    })
  }
  /** `isPlain`: without the mark in it. */
  const drawSpot = async (mark: CanvasMark, isPlain = false): Promise<Blob | null> => {
    if (!its || !api || isWhole(mark)) return null
    const area = areaOf(mark)
    const wide: Area = 'point' in mark ? { x: area.x - 60, y: area.y - 60, w: 120, h: 120 } : area
    return its.pictureOf(api, wide, MARGIN, (on) => {
      if (isPlain) return
      on.lineWidth = 3
      on.strokeStyle = 'red'
      const path = new Path2D(pathOf(mark))
      if ('point' in mark) path.arc(area.x, area.y, 14, 0, 2 * Math.PI)
      on.stroke(path)
    })
  }
  const pictureFor = async (mark: CanvasMark): Promise<string | null> => {
    const blob = await drawSpot(mark)
    return blob && keepPicture(blob, 'spot.png')
  }
  const shown = notes.map((note) => ({ note, mark: markNow(note, byN) }))
  const thread = shown.find(({ note }) => note.id === openNote)
  const isOpenNote = ({ state }: NoteView) => state !== 'settled'
  const whereOf = (note: NoteView) => whereIs(note.pin.canvas.spot.mark, note.pin.canvas.spot.on, things)
  const goToNote = (id: number) => {
    setOpenNote(id)
    const one = shown.find(({ note }) => note.id === id)
    if (!one || !api || isWhole(one.mark)) return
    const { x, y } = spotOf(one.mark, view)
    const box = ground.current?.getBoundingClientRect()
    if (!box || (x > 40 && y > 40 && x < box.width - 40 && y < box.height - 40)) return
    const area = areaOf(one.mark)
    api.updateScene({ appState: { scrollX: box.width / 2 / view.zoom - area.x, scrollY: box.height / 2 / view.zoom - area.y } })
  }

  // ---- Talking, and beginning ----

  const lastTalk = notes.findLast(({ pin }) => isWhole(pin.canvas.spot.mark))
  const talksTo = [drafting.drafts['talk for']?.text, lastTalk?.for_who, lastTalk?.author, props.waiting[0], props.askable[0]?.name]
    .find((name) => props.askable.some((one) => one.name === name)) ?? null
  /** What is selected and the server has: a message can be about that. */
  const selected = useMemo(() => {
    const ids = new Set(view.selected === leftOut ? [] : view.selected.split(' '))
    return things.filter((thing) => ids.has(thing.id) && boxOf(thing) === undefined && byN.has(thing.n)).slice(0, 8)
  }, [things, byN, view.selected, leftOut])
  const [firstSelected] = selected
  const about = !firstSelected ? null : selected.length > 1 ? counted(selected.length, 'thing') : titled(firstSelected, insideOf(things).get(firstSelected.id))
  const writeTo = (who: string, body: string, mark: CanvasMark = 'whole', on: NewNote['pin']['canvas']['spot']['on'] = []) => async () => {
    const picture = await pictureFor(mark).catch(() => null) // As with a note: the words count.
    await props.onNote({ pin: { canvas: { canvas: canvas.id, spot: { change: sync.seen(), mark, on } } }, body, for_who: who, picture })
  }
  const talk = (text: string) => {
    if (talksTo === null || readOnly !== undefined) return
    const goesOn = goesOnIn(notes, talksTo)
    const areas = selected.flatMap(({ n }) => { const shape = byN.get(n); return shape ? [placeOf(shape)] : [] })
    const what = areas.length > 0
      ? writeTo(talksTo, text.trim(), { box: around(areas) }, selected.map(({ n }) => ({ thing: n, within: { x: 0, y: 0, w: 1, h: 1 } })))
      : goesOn ? async () => { await props.onAnswer(goesOn.id, text.trim()) }
      : writeTo(talksTo, text.trim())
    send('talk', what, () => { drafting.putAway('talk', text) })
  }
  const ask = (text: string, versions: number) => {
    if (talksTo === null || readOnly !== undefined) return
    send('talk', writeTo(talksTo, askFor(text, versions)), () => {
      drafting.putAway('ask', text)
      setSide('talk')
    })
  }
  // ---- Touching up a picture ----

  // Only once the drawing isn't `inert` anymore. Without the focus on it, Backspace would be "one page back".
  const wasTouching = useRef(false)
  const comesBack = useEffectEvent(focusDrawing)
  useEffect(() => {
    if (touching === null && wasTouching.current) comesBack()
    wasTouching.current = touching !== null
  }, [touching])

  /** The one picture that is selected. */
  const [picture] = view.selected === '' || view.selected.includes(' ') || readOnly !== undefined ? [] : things.filter(({ id, n }) => id === view.selected && byN.get(n)?.type === 'image')
  const touch = (id: string) => {
    api?.updateScene({ appState: { croppingElementId: null } })
    const shape = [...byN.values()].find((one) => one.id === id)
    if (shape) setTouching({ ...shape })
  }
  const saveTouched = async (shape: Shape, { picture: blob, before, size, touched: now }: Result, asCopy: boolean) => {
    if (!its || !api) throw new Error('The canvas didn’t load. Reload the window and try again.')
    const [sha, { type, data }] = await Promise.all([keepPicture(blob, 'picture'), dataOf(blob)])
    // As it lies there now: somebody can have moved it meanwhile.
    const there = (api.getSceneElements() as unknown as readonly Shape[]).find(({ id }) => id === shape.id)
    if (!there && !asCopy) throw new Error('This picture was deleted from the canvas meanwhile. Choose “Save as a copy” to keep your changes.')
    if (there && there['fileId'] !== shape['fileId'] && !asCopy) throw new Error('This picture was changed in another window or by an agent. Choose “Save as a copy” to keep both.')
    const old = there ?? shape
    const at = placeOf(old)
    // A pixel stays as big as it was, so what is cropped gets smaller and nothing is stretched.
    const [w, h] = [size.w * (at.w / before.w), size.h * (at.h / before.h)]
    its.addPicture(api, { sha, type, data })
    const customData: Record<string, unknown> = { ...(old['customData'] as object | undefined) }
    if (now) customData['touched'] = now
    else delete customData['touched']
    const next = { fileId: sha, crop: null, width: w, height: h, customData }
    if (asCopy) its.draw(api, [{ type: 'image', status: 'saved', ...next, x: at.x + at.w + 24, y: at.y }])
    // Its middle stays where it was.
    else its.change(api, [old.id], () => ({ ...next, x: at.x + (at.w - w) / 2, y: at.y + (at.h - h) / 2 }))
    // The draft stays until the server has the drawing.
    sync.flush()
    const stop = sync.subscribe(() => { isSaved() })
    const isSaved = () => {
      const { unsaved: left, refused } = sync.state()
      if (left > 0 && refused === null) return
      stop()
      if (refused === null) drafting.throwAway(`picture ${shape.id}`)
    }
    isSaved()
  }

  // ---- Saving and sending ----

  /** The shapes as they are now, also what isn't saved yet. */
  const draw = async (part: Part, how: HowToSave = { as: 'png', scale: 1, hasGround: true }): Promise<Blob> => {
    if (!its || !api) throw new Error('The canvas didn’t load. Reload the window and try again.')
    const [screen] = part.thing === null || how.as !== 'png' ? [] : things.filter(({ n }) => n === part.thing)
    return await (screen && pictureOfScreen(screen, how.scale)) ?? its.fileOf(api.getSceneElements(), part.ids, api.getFiles(), how)
  }
  const save = async (part: Part, how: HowToSave) => {
    const file = `${fileNameOf(part.ids === null ? canvas.title : part.name, 'Canvas')}.${how.as}`
    return props.onSaveFile(await keepPicture(await draw(part, how), file), file)
  }
  const parts = taking && taking.what !== 'links' ? partsOf(things.filter((thing) => boxOf(thing) === undefined && byN.has(thing.n)), selected) : null
  const [wholeCanvas] = parts ?? []
  const partFrom = parts && (parts.find(({ id }) => id === taking?.from) ?? wholeCanvas)
  /** To an agent it goes as a note, which it hears of in whatever program it works. */
  const agents: readonly Destination[] = props.askable
    .filter(({ name }) => name.toLowerCase().includes(findPlace.trim().toLowerCase()))
    .map(({ name, says }) => ({
      id: `agent ${name}`, name, note: says, icon: <Face who={name} people={people} size={20} />, group: 'Agents', linked: null,
      send: async ({ part, getPicture: picture, text }) => {
        const on = part.ids === null ? [] : things.filter((thing) => part.ids?.includes(thing.id) === true)
        const areas = on.flatMap(({ n }) => { const shape = byN.get(n); return shape ? [placeOf(shape)] : [] })
        const spot = { change: sync.seen(), mark: areas.length === 0 ? 'whole' as const : { box: around(areas) }, on: on.slice(0, 8).map(({ n }) => ({ thing: n, within: { x: 0, y: 0, w: 1, h: 1 } })) }
        await props.onNote({ pin: { canvas: { canvas: canvas.id, spot } }, body: text === '' ? `Please look at this: ${part.name}.` : text, for_who: name, picture: (await picture()).sha })
      },
    }))
  const addScreen = ({ name, w, h }: ScreenSize) => {
    if (!its || !api || readOnly !== undefined) return
    const all = [...byN.values()].map(placeOf)
    const { x, y } = middle()
    const at = all.length === 0
      ? { x: x - w / 2, y: y - h / 2 }
      : { x: Math.max(...all.map((area) => area.x + area.w)) + 80, y: Math.min(...all.map((area) => area.y)) }
    // A name is there once on a canvas.
    const names = new Set(things.map((thing) => thing.name.toLowerCase()))
    const free = [name, ...Array.from({ length: things.length + 1 }, (_, i) => `${name} ${String(i + 2)}`)].find((one) => !names.has(one.toLowerCase())) ?? name
    choose('selection')
    its.addScreen(api, free, { ...at, w, h })
    api.scrollToContent(undefined, { fitToContent: true, animate: false, maxZoom: 1 })
  }
  const addIssue = ({ id, title }: Begins) => {
    if (!its || !api || readOnly !== undefined) return
    const { x, y } = middle()
    its.draw(api, [{ type: 'rectangle', x: x - 160, y: y - 50, width: 320, height: 100, roundness: { type: 3 }, label: { text: `${id}\n${title}`, fontSize: 18 } }])
  }
  const room = () => { const box = ground.current?.getBoundingClientRect(); return { w: box?.width ?? 800, h: box?.height ?? 600 } }

  // ---- Keys ----

  /** While the drawing has the focus, single letters are its tools. What Excalidraw would do with these
      isn't there on a canvas, or belongs to the window: ⌘K is the command menu, and not a link. */
  const heldBack = useEffectEvent((event: globalThis.KeyboardEvent) => {
    const inText = event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement
    const { key, metaKey, shiftKey } = event
    const isCommand = metaKey && (['k', '/', 'f', 'o', 's', 'Backspace', 'Delete'].includes(key) || (shiftKey && ['p', 'e'].includes(key.toLowerCase())))
    const isLetter = !inText && !metaKey && !event.ctrlKey && !event.altKey
    if (isLetter && key === 'n') {
      event.preventDefault()
      event.stopPropagation()
      if (readOnly === undefined) choose('note')
      return
    }
    // The picture tool of Excalidraw makes pictures smaller. Ours keeps them.
    if (isLetter && ['9', 'i', 'k'].includes(key)) {
      event.preventDefault()
      event.stopPropagation()
      if (key !== 'k' && readOnly === undefined) chooser.current?.click()
      return
    }
    if (!isCommand && !(isLetter && key === '?')) return
    if (inText && ['Backspace', 'Delete'].includes(key)) return
    event.stopPropagation()
    // On to the window, past Excalidraw.
    const again = new KeyboardEvent('keydown', event)
    ground.current?.parentElement?.dispatchEvent(again)
    if (again.defaultPrevented) event.preventDefault()
  })
  useEffect(() => {
    const on = ground.current?.querySelector('.canvas-drawing')
    const hear = (event: Event) => { heldBack(event as globalThis.KeyboardEvent) }
    on?.addEventListener('keydown', hear, true)
    return () => { on?.removeEventListener('keydown', hear, true) }
  }, [loaded])
  const onPageKey = (event: KeyboardEvent) => {
    if (event.key !== 'F6') return
    event.preventDefault()
    const inPanel = panel.current?.contains(document.activeElement) === true
    if (!inPanel) {
      setHasSide(true)
      requestAnimationFrame(() => { panel.current?.focus() })
      return
    }
    const order: readonly Side[] = ['things', 'notes', 'talk', 'changes']
    const next = order[order.indexOf(side) + 1]
    if (next && !event.shiftKey) setSide(next)
    else {
      setSide('things')
      focusDrawing()
    }
  }

  const touchedThing = touching === null ? undefined : thingsById.get(touching.id)
  const pictureName = touchedThing ? nameOf(touchedThing) : 'Picture'
  const backToMore = () => more.current?.querySelector('button')
  const canDraw = readOnly === undefined
  const isBare = isThere && byN.size === 0 && view.tool === 'selection' && !isMarking && canDraw
  const openCount = notes.filter(isOpenNote).length
  const asksFor = isBare ? notes.findLast((note) => isOpenNote(note) && isWhole(note.pin.canvas.spot.mark)) : undefined
  const pointedThing = pointed === null ? undefined : thingsById.get(pointed)
  const part = pointedThing ? partOf(pointedThing, [...byN.values()], thingsById) : null
  const pickedShape = canvas.picked ? byN.get(canvas.picked.thing) : undefined
  const unsaved = saving.unsaved
  const dots: CSSProperties = { backgroundPosition: `${String(view.x * view.zoom)}px ${String(view.y * view.zoom)}px`, backgroundSize: `${String(22 * view.zoom)}px ${String(22 * view.zoom)}px` }

  const pasteNow: Paste = (data, event) => {
    if (!canDraw) return false
    const files = [...(event?.clipboardData?.files ?? [])]
    if (files.length > 0 && !data.elements) {
      addPictures(files, middle()).catch(() => undefined) // Each picture says by itself what went wrong.
      return false
    }
    // A drawing can bring live pages along. Those stay out, and so do links.
    if (data.elements) {
      const fine = data.elements.filter(({ type }) => !['iframe', 'embeddable', 'magicframe'].includes(type))
      // What another program notes in a shape isn't ours. The original of a picture is known only if it is or was on
      // this canvas: the server would refuse a drawing with one that it doesn't have.
      const ever = (api?.getSceneElementsIncludingDeleted() ?? []) as unknown as readonly Shape[]
      const known = new Set(ever.flatMap((shape) => { const its = readTouched(shape['customData']); return its ? [JSON.stringify([its.from, its.cut])] : [] }))
      const noted = (custom: unknown) => { const its = readTouched(custom); return its && known.has(JSON.stringify([its.from, its.cut])) ? { touched: its } : undefined }
      Object.assign(data, { elements: fine.map((one) => ({ ...one, link: null, customData: noted(one.customData) })) })
      // Of a picture that comes with it only a smaller copy is there, so it is kept as it is.
      for (const { id, dataURL } of Object.values(data.files ?? {})) keepUnder(id, dataURL)
    }
    return true
  }
  const paste = useRef(pasteNow)
  const clearNow = () => { send('pick', async () => { await onPick(null) }) }
  /** The list below isn't made anew for it. */
  const clearPick = useRef(clearNow)
  useLayoutEffect(() => {
    paste.current = pasteNow
    clearPick.current = clearNow
  })

  // Pins move on every drag frame. The list only needs the shapes at the time of a press.
  const list = useMemo(() => {
    if (!its || !api) return null
    const shapeOf = (id: string) => (api.getSceneElements() as unknown as readonly Shape[]).find((one) => one.id === id)
    return (
      <Things
        things={things}
        notes={notes}
        people={people}
        off={readOnly}
        offline={readOnly ?? off}
        picked={canvas.picked}
        onPoint={(id) => {
          setPointed(id)
          const shape = id === null ? undefined : shapeOf(id)
          const box = ground.current?.getBoundingClientRect()
          if (!shape || !box) return
          const { scrollX, scrollY, zoom } = api.getAppState()
          const { x, y, w, h } = placeOf(shape)
          const [left, top] = [(x + scrollX) * zoom.value, (y + scrollY) * zoom.value]
          if (left > box.width || top > box.height || left + w * zoom.value < 0 || top + h * zoom.value < 0) showArea([shape])
        }}
        onPick={(thing) => { if (thing) setPicking(thing); else clearPick.current() }}
        onShow={(id) => { showArea([shapeOf(id)]) }}
        onNote={(thing) => {
          const shape = shapeOf(thing.id)
          if (!shape) return
          const { x, y, w, h } = placeOf(shape)
          placeNote({ point: { x: x + w / 2, y: y + h / 2 } })
        }}
        onName={(id, name) => { sync.name(id, name); setDrawn((n) => n + 1) }}
        onMove={(id, x, y) => { its.change(api, [id], (shape) => ({ x: Number(shape['x']) + x, y: Number(shape['y']) + y })) }}
        onDelete={(id) => { its.takeAway(api, id) }}
        onCopy={(id) => { its.copy(api, id) }}
        onTouchUp={(id) => { const shape = shapeOf(id); if (shape) setTouching({ ...shape }) }}
        onTake={(what, id) => { setTaking({ what, from: id }) }}
        onAdd={(type, words) => {
          const { x, y } = middle()
          its.draw(api, [type === 'text' ? { type, text: words, x, y, fontSize: 20 } : { type, x: x - 90, y: y - 35, width: 180, height: 70, ...(words !== '' && { label: { text: words } }) }])
        }}
      />
    )
  }, [api, its, things, notes, people, readOnly, off, canvas.picked, showArea, placeNote, sync, middle])

  return (
    <div className="screen canvas-screen" onKeyDown={onPageKey}>
      <PageHead title={<CanvasTitle title={props.title} isOpen={isNaming} onOpen={setIsNaming} off={readOnly} />} {...(props.parent && { behind: props.parent })}>
        {paused && canDraw && draftPlace && <Button size="small" onPress={() => { setPaused(false); setOpenNote(null) }}>Resume note</Button>}
        <span className="canvas-saved" role="status" data-waits={unsaved > 0 || undefined}>
          {saving.refused !== null ? 'Not saved' : unsaved === 0 ? 'Saved' : off === undefined ? 'Saving…' : `${counted(unsaved, 'change')} not saved yet`}
        </span>
        <WhoIsHere waiting={props.waiting} last={lastOther} people={people} />
        {/* A picture that is touched up covers all that these are about. */}
        {touching === null && (
          <>
            <span ref={maker} className="canvas-into-button"><Button icon="mine" off={readOnly ?? off} onPress={() => { setIsMaking(true) }}>Turn into issues…</Button></span>
            <span ref={more} className="canvas-into-button">
              <Menu label="More about this canvas" button={<IconButton icon="more" label="More" />}>
                <MenuItem icon="text" off={readOnly} onAction={() => { setIsNaming(true) }}>Rename</MenuItem>
                <MenuItem icon="file" off={readOnly ?? off} onAction={() => { setTaking({ what: 'save', from: 'all' }) }}>Save as…</MenuItem>
                <MenuItem icon="send" off={readOnly ?? off} onAction={() => { setTaking({ what: 'send', from: 'all' }) }}>Send to…</MenuItem>
                <MenuItem icon="link" off={readOnly ?? off} right={props.links.length > 0 && String(props.links.length)} onAction={() => { setTaking({ what: 'links', from: 'all' }) }}>Linked places…</MenuItem>
                <MenuRule />
                <MenuItem icon="trash" off={readOnly ?? off} onAction={props.onTrash}>Move to Trash</MenuItem>
              </Menu>
            </span>
            <IconButton icon="beside" label={hasSide ? 'Hide the side panel' : 'Show the side panel'} aria-expanded={hasSide} onPress={() => { setHasSide(!hasSide); setPointed(null) }} />
          </>
        )}
      </PageHead>
      <Problem>{props.drawingProblem}</Problem>
      <Problem>{props.notesProblem}</Problem>
      <div className="canvas-body">
        <div
          className="canvas-ground"
          ref={ground}
          style={dots}
          inert={touching !== null}
          onDropCapture={(event: DragEvent) => {
            // Excalidraw would open a drawing that is dropped, or hidden in a picture, instead of this one.
            event.preventDefault()
            event.stopPropagation()
            const files = [...event.dataTransfer.files]
            if (files.length > 0) addPictures(files, at(event)).catch(() => undefined) // Each picture says by itself what went wrong.
          }}
          onDragOverCapture={(event: DragEvent) => { event.preventDefault() }}
          onDoubleClickCapture={(event) => {
            // Excalidraw would crop it with handles of its own.
            if (!picture) return
            event.preventDefault()
            event.stopPropagation()
            touch(picture.id)
          }}
        >
          <div className="canvas-drawing" aria-label="Drawing area" role="application" data-hidden={!isThere || undefined} onKeyDown={(event) => {
            // Its letters are no shortcuts of the window.
            if (event.key !== 'F6' && event.key !== 'Tab') event.stopPropagation()
          }}>
            {its && (
              <Drawing its={its} setApi={setApi} theme={theme} canDraw={canDraw} paste={paste} />
            )}
          </div>
          {loaded === 'failed' && (
            <div className="canvas-says"><Empty title="The canvas didn’t load" icon="shape" actions={<Button onPress={() => { window.location.reload() }}>Reload the window</Button>}>Your drawing is safe.</Empty></div>
          )}
          {asksFor && (
            <div className="canvas-hint" role="status">
              <strong><Words>{`${asksFor.for_who ?? 'Your agent'} has your message`}</Words></strong>
              <p>What it draws appears here. You can draw along at any time.</p>
            </div>
          )}
          {isBare && !asksFor && !place && (
            <Start
              {...{ drafting, people }}
              askable={props.askable}
              who={talksTo}
              issues={props.issues}
              onDraw={() => { choose('freedraw') }}
              onAsk={ask}
              onPicture={() => { chooser.current?.click() }}
              onScreen={addScreen}
              onIssue={addIssue}
              isSending={isSending('talk')}
              problem={problemOf('talk')}
              off={off}
            />
          )}
          <Marks
            shown={shown}
            view={view}
            place={place}
            openNote={openNote}
            part={part}
            picked={pickedShape ? placeOf(pickedShape) : null}
            arrived={arrived && { ...arrived, areas: arrived.things.flatMap((n) => { const shape = byN.get(n); return shape ? [placeOf(shape)] : [] }) }}
            onArrivedEnd={() => { setArrived(null) }}
            onOpen={(id) => { setOpenNote(id === openNote ? null : id) }}
          />
          {isMarking && canDraw && (
            <Marker
              marking={marking}
              at={at}
              view={view}
              onMark={placeNote}
              partUnder={(spot) => partAt(spot, [...byN.values()], thingsById)}
              onPart={(under) => { setPointed(under?.id ?? null) }}
              onStop={() => { choose('selection') }}
              onWheel={(event) => {
                ground.current?.querySelector('canvas.interactive')?.dispatchEvent(new window.WheelEvent('wheel', event.nativeEvent))
              }}
            />
          )}
          <span className="unseen" role="status">{arrived && `${arrived.by} changed ${counted(arrived.things.length, 'thing')} on the canvas.`}</span>
          <Bars
            refused={saving.refused}
            onAgain={sync.again}
            onDrop={() => {
              const undo = sync.drop()
              toast({ text: 'Unsaved drawing changes discarded.', onlyWayBack: true, action: {
                name: 'Undo', icon: 'undo', onPress: () => {
                  const why = undo()
                  if (why) toast({ text: why })
                },
              } })
            }}
            overtaken={overtaken}
            onTakeTheirs={() => {
              if (overtaken) props.onTakeBack(overtaken.event)
              props.onSeenOvertaken()
            }}
            onKeepMine={props.onSeenOvertaken}
            off={readOnly ?? off}
          />
          {place && (
            <Beside spot={spotOf(place, view)} ground={ground}>
              <NewNoteForm
                where={whereIs(place, lies, things)}
                text={text}
                onWrite={(to) => { drafting.write('note', to) }}
                asked={asked}
                askable={props.askable}
                people={people}
                onAsk={(name) => { drafting.write('note for', name, undefined, 'choice') }}
                onAdd={addNote}
                onCancel={dropNote}
                isSending={isSending('note')}
                problem={problemOf('note')}
                off={readOnly ?? off}
              />
            </Beside>
          )}
          {thread && !place && (
            <Beside key={thread.note.id} spot={isWhole(thread.mark) ? AT_THE_EDGE : spotOf(thread.mark, view)} ground={ground}>
              <Thread
                key={thread.note.id}
                {...{ note: thread.note, people, useDrafts, send }}
                where={whereOf(thread.note)}
                state={stateOf(`note ${String(thread.note.id)}`)}
                onAnswer={props.onAnswer}
                onSettle={props.onSettle}
                onTrash={props.onTrashNote}
                onClose={() => { setOpenNote(null) }}
                filed={thread.note.issue === null ? undefined : <>Issue <TextLink href={props.issueHref(thread.note.issue)}>{thread.note.issue}</TextLink></>}
                changed={(ref) => {
                  const change = changes.find(({ n }) => String(n) === ref)
                  return change && (
                    <>
                      {thread.note.picture !== null && thread.note.replies.findLast((reply) => reply.change_ref !== null)?.change_ref === ref && (
                        <BeforeNow key={changes.length} sha={thread.note.picture} getPicture={getPicture} drawNow={() => drawSpot(thread.mark)} />
                      )}
                      <Button look="text" size="small" onPress={() => { showArea(change.things.map((n) => byN.get(n))) }}>Show what changed</Button>
                    </>
                  )
                }}
                off={readOnly ?? off}
              />
            </Beside>
          )}
          {touching === null && <Tools onTouchUp={picture && (() => { touch(picture.id) })} tool={tool} onTool={choose} marking={marking} onMarking={setMarking} onPicture={() => { chooser.current?.click() }} onScreen={addScreen} off={readOnly} />}
          {api && its && isThere && (
            <Zoom
              zoom={view.zoom}
              onZoom={(zoom) => { its.zoomTo(api, zoom, room()) }}
              onAll={() => { api.scrollToContent(undefined, { fitToContent: true, animate: false, maxZoom: 1 }) }}
            />
          )}
          <input // eslint-disable-line no-restricted-syntax -- never shown: the button of the tool bar opens it
            ref={chooser}
            type="file"
            disabled={!canDraw}
            accept={`${pictures},${DRAWING}`}
            multiple
            hidden
            onChange={({ target }) => {
              const files = [...(target.files ?? [])]
              target.value = ''
              addPictures(files, middle()).catch(() => undefined) // Each picture says by itself what went wrong.
            }}
          />
        </div>
        {hasSide && (
          <aside className="canvas-side" ref={panel} tabIndex={-1} inert={touching !== null} aria-label={{ talk: 'Talk', notes: 'Notes', changes: 'Changes', things: 'Things' }[side]}>
            <div className="canvas-side-head">
              <Segments
                label="Beside the canvas"
                choices={[{ id: 'talk', name: 'Talk' }, { id: 'notes', name: openCount === 0 ? 'Notes' : `Notes ${String(openCount)}` }, { id: 'changes', name: 'Changes' }, { id: 'things', name: 'Things' }]}
                value={side}
                onChange={(to) => { setSide(to); setPointed(null) }}
                size="medium"
              />
            </div>
            <div className="canvas-side-body">
              {side === 'talk' && (
                <Talk
                  {...{ notes, changes, people, drafting, about, whereOf }}
                  askable={props.askable}
                  who={talksTo}
                  onAboutNothing={() => { setLeftOut(view.selected) }}
                  onOpenNote={goToNote}
                  onTakeBack={({ event }) => { props.onTakeBack(event) }}
                  onSend={talk}
                  isSending={isSending('talk')}
                  problem={problemOf('talk')}
                  off={readOnly ?? off}
                />
              )}
              {side === 'notes' && props.notes === undefined && !props.notesProblem && <p role="status">Loading notes…</p>}
              {side === 'notes' && props.notes !== undefined && (notes.length === 0
                ? <Empty title="No notes yet" actions={canDraw && <Button icon="comment" onPress={() => { choose('note') }}>Write a note</Button>}>Point at something and say what you think. The agent who made it gets your note.</Empty>
                : <NoteList notes={[...notes].sort((one, other) => Number(isOpenNote(other)) - Number(isOpenNote(one)) || other.id - one.id)} where={whereOf} now={openNote} onOpen={goToNote} />)}
              {side === 'changes' && <Changes changes={changes} people={people} off={readOnly ?? off} onTakeBack={({ event }) => { props.onTakeBack(event) }} onShow={(change) => { showArea(change.things.map((n) => byN.get(n))) }} />}
              {side === 'things' && list}
            </div>
            {tips(side, isMarking) !== undefined && <p className="canvas-side-foot">{tips(side, isMarking)}</p>}
          </aside>
        )}
        {touching && (
          <PictureEditor
            key={touching.id}
            id={touching.id}
            name={pictureName}
            start={startOf(touching)}
            {...{ getPicture, keepPicture, drafting }}
            onCutOut={props.onCutOut}
            onSave={(result, asCopy) => saveTouched(touching, result, asCopy)}
            onClose={() => { setTouching(null) }}
            onOpenAgain={() => { setTouching(touching) }}
            off={readOnly ?? off}
          />
        )}
      </div>
      {picking && (
        <PickDialog
          thing={nameOf(picking, insideOf(things).get(picking.id))}
          before={canvas.picked?.name}
          why={drafting.drafts['pick why']?.text ?? ''}
          onWhy={(to) => { drafting.write('pick why', to) }}
          isSending={isSending('pick')}
          problem={problemOf('pick')}
          off={readOnly ?? off}
          onClose={() => { setPicking(null) }}
          returnTo={() => panel.current}
          onPick={() => {
            const why = drafting.drafts['pick why']?.text ?? ''
            const name = nameOf(picking, insideOf(things).get(picking.id)).replace(/^“|”$/g, '')
            send('pick', async () => { await onPick({ thing: picking.n, name, why: why.trim() }) }, () => {
              drafting.putAway('pick why', why)
              setPicking(null)
            })
          }}
        />
      )}
      {taking?.what === 'save' && parts && partFrom && (
        <SaveAs parts={parts} first={partFrom} draw={draw} onSave={save} onClose={() => { setTaking(null) }} returnTo={backToMore} off={off} />
      )}
      {taking?.what === 'send' && parts && partFrom && (
        <SendTo
          startsLinked={taking.isLinking === true}
          parts={parts}
          first={partFrom}
          draw={draw}
          keep={(picture) => keepPicture(picture, 'canvas.png')}
          seen={sync.seen}
          places={[...agents, ...props.places]}
          onFind={(typed) => { setFindPlace(typed); props.onFindPlace(typed) }}
          drafting={drafting}
          onSent={(to, { isLinked }) => { toast({ text: isLinked ? `Linked to ${to.name}.` : `Sent to ${to.name}.` }) }}
          onClose={() => {
            setTaking(null)
            setFindPlace('')
            props.onFindPlace('')
          }}
          returnTo={backToMore}
          off={readOnly ?? off}
        />
      )}
      {taking?.what === 'links' && (
        <Links links={props.links} onTakeOff={props.onTakeOff} onAdd={() => { setTaking({ what: 'send', from: 'all', isLinking: true }) }} onClose={() => { setTaking(null) }} returnTo={backToMore} off={readOnly ?? off} />
      )}
      {isMaking && (
        <IntoIssues
          {...{ canvas, notes, drafting, getPicture }}
          picked={canvas.picked}
          onMake={async (wanted) => {
            const picture = wanted.note ? wanted.note.picture : pickedShape ? await drawSpot({ box: placeOf(pickedShape) }, true).then((blob) => blob && keepPicture(blob, 'design.png')).catch(() => null) : null
            return props.onIssue({ ...wanted, picture })
          }}
          onClose={() => { setIsMaking(false) }}
          returnTo={() => maker.current?.querySelector('button')}
          off={readOnly ?? off}
        />
      )}
    </div>
  )

  /** A picture that was pasted with a drawing has a name of Excalidraw's own. Its shapes get ours. */
  function keepUnder(id: string, dataURL: string) {
    fromData(dataURL).then(async (blob) => {
      const sha = await keepPicture(blob, 'picture')
      if (!its || !api) return
      its.addPicture(api, { sha, type: blob.type, data: dataURL })
      its.change(api, (api.getSceneElements() as unknown as readonly Shape[]).filter((shape) => shape['fileId'] === id).map((shape) => shape.id), () => ({ fileId: sha }))
    }).catch((why: unknown) => {
      toast({ text: 'A pasted picture wasn’t saved.', note: why instanceof Error ? why.message : String(why), wrong: true, stays: true })
    })
  }
}

/** What to know about a page of the side panel, below it. */
function tips(side: Side, isMarking: boolean): string | undefined {
  if (side === 'talk') return 'What you select goes along with your message. You can also dictate it.'
  if (side === 'notes' && isMarking) return 'Click a spot, drag a box or a loop, or click one part of a screen. A note stays with its part when that moves.'
  if (side === 'notes') return 'Only you can settle a note. An agent can say that it’s done.'
  if (side === 'changes') return 'You can undo any change here. ⌘Z on the canvas undoes only what you drew.'
  return undefined
}

/** The name of the canvas. A press on it lets somebody write another one in its place. */
function CanvasTitle({ title, isOpen, onOpen, off }: { title: Writing; isOpen: boolean; onOpen: (isOpen: boolean) => void; off: string | undefined }) {
  const [takesFocus, setTakesFocus] = useState(false)
  const close = (byKey: boolean) => {
    setTakesFocus(byKey)
    onOpen(false)
  }
  if (off !== undefined) return <Words>{title.value}</Words>
  if (!isOpen) return <Button look="plain" autoFocus={takesFocus} onPress={() => { onOpen(true) }}><Words>{title.value}</Words></Button>
  return (
    <span className="canvas-naming">
      <Field
        label="Name of this canvas"
        hideLabel
        look="medium"
        autoFocus
        value={title.value}
        onChange={title.onChange}
        onBlur={() => {
          // A canvas without a name can't be found again.
          if (title.value.trim() === '') title.reset()
          else title.saveTyped()
          close(false)
        }}
        onKeyDown={({ key }) => {
          if (key !== 'Enter' && key !== 'Escape') return
          if (key === 'Escape' || title.value.trim() === '') title.reset()
          else title.saveShown()
          close(true)
        }}
      />
    </span>
  )
}

/** For so long after an agent's last change it counts as drawing. */
const STILL = 60_000
/** Which agent is at the canvas: one that draws, or one that waits for notes and answers at once. */
function WhoIsHere({ waiting, last, people }: { waiting: readonly string[]; last: CanvasChange | undefined; people: People }) {
  const isDrawing = useClock((now) => last !== undefined && now - last.at < STILL)
  const who = isDrawing ? last?.by : waiting[0]
  if (who === undefined) return null
  const others = waiting.filter((name) => name !== who).length
  return (
    <span className="canvas-here" role="status">
      <Face who={who} people={people} size={22} />
      <span><strong><Words>{who}</Words></strong> {isDrawing ? 'is drawing' : 'is waiting for notes'}{others > 0 && `, and ${String(others)} more`}</span>
      <span className="canvas-here-dot" data-draws={isDrawing || undefined} aria-hidden="true" />
    </span>
  )
}

/** How a spot was when the note was written, and how it is now. */
function BeforeNow({ sha, getPicture, drawNow }: { sha: string; getPicture: (sha: string) => Promise<Blob>; drawNow: () => Promise<Blob | null> }) {
  const before = usePicture(sha, getPicture)
  const now = usePicture('now', async () => {
    const blob = await drawNow()
    if (!blob) throw new Error('There is no picture.')
    return blob
  })
  if (before === undefined || now === undefined) return null
  return (
    <div className="canvas-before-now">
      <figure><img src={before} alt="" /><figcaption>Before</figcaption></figure>
      <Icon name="chevron" size={16} color="mut" />
      <figure><img src={now} alt="" /><figcaption>Now</figcaption></figure>
    </div>
  )
}

function PickDialog({ thing, before, why, onWhy, onPick, onClose, returnTo, isSending, problem, off }: {
  thing: string
  /** What is picked so far. */
  before: string | undefined
  why: string
  onWhy: (to: string) => void
  onPick: () => void
  isSending: boolean
  problem: string | undefined
  off: string | undefined
} & Pick<ComponentProps<typeof IntoIssues>, 'onClose' | 'returnTo'>) {
  return (
    <Dialog
      title={`Pick ${thing}`}
      sub={before === undefined ? 'Your agents see what you picked and why. The other designs stay on the canvas.' : `This replaces “${before}”. The other designs stay on the canvas.`}
      isOpen
      width={460}
      onClose={onClose}
      returnTo={returnTo}
      actions={
        <>
          <Button onPress={onClose}>Cancel</Button>
          <Button look="primary" isPending={isSending} off={off} onPress={onPick}>Pick design</Button>
        </>
      }
    >
      <Field label="Why? (optional)" lines={2} autoFocus value={why} onChange={onWhy} />
      <Problem>{problem}</Problem>
    </Dialog>
  )
}

type Paste = NonNullable<ExcalidrawProps['onPaste']>
const ui: ExcalidrawProps['UIOptions'] = {
  canvasActions: { changeViewBackgroundColor: false, clearCanvas: false, export: false, loadScene: false, saveToActiveFile: false, saveAsImage: false, toggleTheme: false },
  tools: { image: false },
}
const start: ExcalidrawProps['initialData'] = { appState: { viewBackgroundColor: 'transparent' } }

/** Excalidraw tells at each picture that it draws, and draws one whenever it gets anything new. So it only
    gets what stays the same, or the two would never stop. */
const Drawing = memo(function Drawing({ its, setApi, theme, canDraw, paste }: { its: Loaded; setApi: (api: Api) => void; theme: 'light' | 'dark'; canDraw: boolean; paste: { current: Paste } }) {
  const onPaste = useCallback<Paste>((data, event) => paste.current(data, event), [paste])
  return (
    <its.default
      excalidrawAPI={setApi}
      theme={theme}
      langCode="en"
      viewModeEnabled={!canDraw}
      gridModeEnabled={false}
      UIOptions={ui}
      aiEnabled={false}
      validateEmbeddable={false}
      initialData={start}
      onPaste={onPaste}
    />
  )
})

/** The mark that somebody has drawn, as the draft keeps it. */
function readPlace(text: string | undefined): CanvasMark | null {
  if (text === undefined || text === '') return null
  try {
    return JSON.parse(text) as CanvasMark
  } catch {
    return null
  }
}

function dataOf(blob: Blob): Promise<{ type: string; data: string }> {
  return new Promise((done, fail) => {
    const reads = new FileReader()
    reads.onload = () => { done({ type: blob.type, data: reads.result as string }) }
    reads.onerror = () => { fail(new Error('The picture couldn’t be read.')) }
    reads.readAsDataURL(blob)
  })
}
/** Without asking anybody: the page's policy lets nothing be fetched from a `data:` address. */
async function fromData(data: string): Promise<Blob> {
  const [head = '', body = ''] = data.split(',')
  let letters = ''
  try {
    if (/^data:[^,]*;base64$/.test(head)) letters = atob(body)
  } catch {
    // It is damaged, and is refused below.
  }
  const picture = await asPicture(new Blob([Uint8Array.from(letters, (letter) => letter.charCodeAt(0))]))
  if (picture.type === '') throw new Error('The picture couldn’t be read.')
  return picture
}
function sizeOf(data: string): Promise<{ w: number; h: number }> {
  return new Promise((done, fail) => {
    const picture = new Image()
    // An SVG can come without a size of its own.
    picture.onload = () => { done({ w: picture.naturalWidth || 300, h: picture.naturalHeight || 200 }) }
    picture.onerror = () => { fail(new Error('The picture couldn’t be read.')) }
    picture.src = data
  })
}

const onScreen = ({ x, y }: { x: number; y: number }, view: View) => ({ x: (x + view.x) * view.zoom, y: (y + view.y) * view.zoom })
/** Where the sign of a note stands: at the upper right of what it marks. */
function spotOf(mark: CanvasMark, view: View) {
  const { x, y, w } = areaOf(mark)
  return onScreen({ x: x + w, y }, view)
}

/** The notes on the drawing. They are a layer of ours above it and no shapes, so they are in nobody's
    drawing, and VoiceOver can read them. */
function Marks({ shown: all, view, place, openNote, part, picked, arrived, onArrivedEnd, onOpen }: {
  shown: readonly { note: NoteView; mark: CanvasMark }[]
  view: View
  place: CanvasMark | null
  openNote: number | null
  /** What the list or the pointer is on. */
  part: PartAt | null
  /** Where the design is that was picked. */
  picked: Area | null
  arrived: { by: string; n: number; areas: readonly Area[] } | null
  onArrivedEnd: () => void
  onOpen: (id: number) => void
}) {
  // One about the whole canvas has no spot. It is in the list and in "Talk".
  const shown = all.filter(({ mark }) => !isWhole(mark))
  const open = shown.filter(({ note }) => note.state !== 'settled' || note.id === openNote)
  const moved = `translate(${String(view.x * view.zoom)} ${String(view.y * view.zoom)}) scale(${String(view.zoom)})`
  return (
    <div className="canvas-marks">
      <svg aria-hidden="true">
        <g transform={moved}>
          {open.map(({ note, mark }) => <path key={note.id} d={pathOf(mark)} data-state={note.state} data-now={note.id === openNote || undefined} vectorEffect="non-scaling-stroke" />)}
          {place && <path d={pathOf(place)} data-now vectorEffect="non-scaling-stroke" />}
        </g>
      </svg>
      {part && <Ring area={part.area} view={view} name={part.name} />}
      {picked && <span className="canvas-picked" role="img" aria-label="Picked" style={{ left: onScreen(picked, view).x, top: onScreen(picked, view).y }}><Icon name="check" size={16} /></span>}
      {arrived?.areas.map((area, i) => {
        const { x, y } = onScreen(area, view)
        return (
          <span key={`${String(arrived.n)} ${String(i)}`} className="canvas-arrived" style={{ left: x - 6, top: y - 6, width: area.w * view.zoom + 12, height: area.h * view.zoom + 12 }} onAnimationEnd={onArrivedEnd}>
            {i === 0 && <span><Words>{`${arrived.by} changed this`}</Words></span>}
          </span>
        )
      })}
      {open.map(({ note, mark }) => {
        const { x, y } = spotOf(mark, view)
        return (
          <span key={note.id} className="canvas-pin" style={{ left: x, top: y }}>
            <NoteSign number={note.id} state={note.state} found={note.found} size={30} isPin />
            <IconButton icon="comment" label={`Note ${String(note.id)}: ${note.body}`} size={30} aria-expanded={note.id === openNote} onPress={() => { onOpen(note.id) }} />
          </span>
        )
      })}
      {place && <span className="canvas-pin" style={{ left: spotOf(place, view).x, top: spotOf(place, view).y }}><NoteSign number={null} state="open" found="sure" size={30} /></span>}
    </div>
  )
}

/** A frame around one thing, with its name beside it, so that it hides nothing. */
function Ring({ area, view, name }: { area: Area; view: View; name: string }) {
  const { x, y } = onScreen(area, view)
  return (
    <span className="canvas-ring" style={{ left: x - 4, top: y - 4, width: area.w * view.zoom + 8, height: area.h * view.zoom + 8 }}>
      <span><Words>{name}</Words></span>
    </span>
  )
}

/** So far the pointer has to go before a press is an area. */
const FAR = 6

/** Takes the pointer while somebody says what a note is on. */
function Marker({ marking, at, view, onMark, partUnder, onPart, onStop, onWheel }: {
  marking: Marking
  at: (event: PointerEvent) => { x: number; y: number }
  view: View
  onMark: (mark: CanvasMark) => void
  /** For a part of a screen: what is under the pointer. */
  partUnder: (spot: { x: number; y: number }) => PartAt | null
  onPart: (part: PartAt | null) => void
  onStop: () => void
  onWheel: (event: WheelEvent) => void
}) {
  const [way, setWay] = useState<readonly (readonly [number, number])[]>([])
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.focus() }, [])
  const markOf = (all: typeof way): CanvasMark | null => {
    const [first] = all
    if (!first || marking === 'part') return null
    const { w, h } = areaOf({ loop: all.map(([x, y]) => [x, y]) })
    return Math.max(w, h) * view.zoom < FAR ? { point: { x: first[0], y: first[1] } } : dragged(all)
  }
  const now = markOf(way)
  return (
    <div
      ref={ref}
      className="canvas-marker"
      tabIndex={-1}
      role="application"
      aria-label={marking === 'part' ? 'Click the part you mean. Press Esc to stop.' : 'Click a spot, or drag around what you mean. Press Esc to stop.'}
      data-takes-press
      onWheel={onWheel}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        onStop()
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        const { x, y } = at(event)
        setWay([[x, y]])
      }}
      onPointerMove={(event) => {
        const { x, y } = at(event)
        if (marking === 'part') onPart(partUnder({ x, y }))
        if (way.length === 0) return
        setWay((was) => [...was, [x, y]])
      }}
      onPointerCancel={() => { setWay([]) }}
      onPointerLeave={() => { if (marking === 'part') onPart(null) }}
      onPointerUp={(event) => {
        setWay([])
        const part = marking === 'part' && way.length > 0 ? partUnder(at(event)) : null
        if (part) onMark({ box: part.area })
        if (now) onMark(now)
      }}
    >
      <svg aria-hidden="true"><g transform={`translate(${String(view.x * view.zoom)} ${String(view.y * view.zoom)}) scale(${String(view.zoom)})`}>
        {now && <path d={pathOf(now)} data-now vectorEffect="non-scaling-stroke" />}
      </g></svg>
    </div>
  )
}

/** Further to the right than any window, so it opens at the edge: for a note without a spot. */
const AT_THE_EDGE = { x: 100_000, y: 42 }

/** A small window beside a spot, always inside of the ground. */
function Beside({ spot, ground, children }: { spot: { x: number; y: number }; ground: { current: HTMLDivElement | null }; children: ReactNode }) {
  const [room, setRoom] = useState<{ w: number; h: number }>()
  const [high, setHigh] = useState(0)
  const back = useFocusBack(true, () => ground.current?.querySelector<HTMLElement>('.excalidraw-container, .excalidraw'))
  const own = useGoesAway<HTMLDivElement>(() => back({ defaultTarget: null }))
  const visible = room !== undefined
  useLayoutEffect(() => {
    if (!visible) return
    const dialog = own.current?.querySelector<HTMLElement>('[role=dialog]')
    const field = dialog?.querySelector<HTMLElement>('.canvas-new-note textarea')
    ;(field ?? dialog)?.focus()
  }, [own, visible])
  useEffect(() => {
    const [around, me] = [ground.current, own.current]
    if (!around || !me) return
    const sees = new ResizeObserver(() => {
      setRoom({ w: around.clientWidth, h: around.clientHeight })
      setHigh(me.offsetHeight)
    })
    sees.observe(around)
    sees.observe(me)
    return () => { sees.disconnect() }
  }, [ground, own])
  const WIDE = 330
  const fits = room === undefined || spot.x + 26 + WIDE + 12 <= room.w
  const left = room === undefined ? 0 : Math.min(Math.max(12, fits ? spot.x + 26 : spot.x - WIDE - 40), Math.max(12, room.w - WIDE - 12))
  // The tool bar keeps its place below.
  const lowest = room === undefined ? 0 : Math.max(12, room.h - high - 84)
  return <div ref={own} className="canvas-beside" style={{ left, top: Math.min(Math.max(12, spot.y - 30), lowest), width: WIDE, visibility: room === undefined ? 'hidden' : undefined }}>{children}</div>
}

function NewNoteForm({ where, text, onWrite, asked, askable, people, onAsk, onAdd, onCancel, isSending, problem, off }: {
  where: string
  text: string
  onWrite: (text: string) => void
  asked: string | null
  askable: CanvasProps['askable']
  people: People
  onAsk: (name: string) => void
  onAdd: () => void
  onCancel: () => void
  isSending: boolean
  problem: string | undefined
  off: string | undefined
}) {
  const title = useId()
  const isEmpty = text.trim() === ''
  const its = askable.find(({ name }) => name === asked)
  return (
    <section
      className="note-thread"
      role="dialog"
      aria-labelledby={title}
      onKeyDown={(event) => {
        if (!event.currentTarget.contains(event.target as Node)) return
        if (event.key === 'Escape') {
          event.stopPropagation()
          onCancel()
        }
        if (event.key === 'Enter' && event.metaKey && !isEmpty && !isSending && off === undefined) {
          event.preventDefault()
          onAdd()
        }
      }}
    >
      <header>
        <NoteSign number={null} state="open" found="sure" />
        <h2 id={title}>New note, {where}</h2>
      </header>
      <div className="canvas-new-note">
        <Field label="What do you think?" hideLabel placeholder="What do you think?" lines={3} look="medium" autoFocus value={text} onChange={onWrite} off={off} />
        {askable.length > 0 && (
          <Menu label="Who is it for?" side="bottom start" width={300} button={<Button size="small" icon={asked === null ? 'person' : <Face who={asked} people={people} size={18} />}>{asked === null ? 'Whoever works on it' : `For ${asked}`}</Button>}>
            <MenuSection title="Who is it for?" value={asked} onChange={onAsk}>
              {askable.map(({ name, portrait, says }) => <MenuItem key={name} id={name} text={name} icon={<Face who={name} people={{ ...people, crew: [{ name, portrait }] }} size={22} />} note={says}><Words>{name}</Words></MenuItem>)}
            </MenuSection>
          </Menu>
        )}
        <p>{its ? <Words>{its.says}</Words> : 'A picture of this spot goes along.'}</p>
        <Problem>{problem}</Problem>
      </div>
      <footer>
        <Button size="small" isDisabled={isSending} onPress={onCancel}>Cancel</Button>
        <Button size="small" look="primary" keys="⌘ Enter" isPending={isSending} isDisabled={isEmpty} off={off} onPress={onAdd}>Add note</Button>
      </footer>
    </section>
  )
}

/** One note with its answers. Each has drafts of its own, so an answer never stands at another note. */
function Thread({ note, where, people, useDrafts, send, state, onAnswer, onSettle, onTrash, onClose, filed, changed, off }: {
  note: NoteView
  where: string
  people: People
  useDrafts: CanvasProps['useDrafts']
  send: ReturnType<typeof useSending>['send']
  state: ReturnType<ReturnType<typeof useSending>['stateOf']>
  onAnswer: CanvasProps['onAnswer']
  onSettle: CanvasProps['onSettle']
  onTrash: CanvasProps['onTrashNote']
  onClose: () => void
  filed: ReactNode
  changed: (ref: string) => ReactNode
  off: string | undefined
}) {
  const { id } = note
  const { drafts, write, putAway } = useDrafts(`note-${String(id)}`)
  const answer = drafts['answer']?.text ?? ''
  const key = `note ${String(id)}`
  return (
    <NoteThread
      {...{ note, where, people, answer, onClose, filed, changed, off }}
      onWrite={(text) => { write('answer', text) }}
      onAnswer={() => { send(key, async () => { await onAnswer(id, answer.trim()) }, () => { putAway('answer', answer) }) }}
      onSettle={(settled) => { send(key, async () => { await onSettle(id, settled) }, () => { if (settled) onClose() }) }}
      onTrash={() => { send(key, async () => { await onTrash(id) }, onClose) }}
      isSending={state.isSending}
      problem={<Problem>{state.problem}</Problem>}
    />
  )
}

/** What needs somebody: that something wasn't saved, and that two changed the same thing. */
function Bars({ refused, onAgain, onDrop, overtaken, onTakeTheirs, onKeepMine, off }: {
  refused: string | null
  onAgain: () => void
  onDrop: () => void
  overtaken: CanvasProps['overtaken']
  onTakeTheirs: () => void
  onKeepMine: () => void
  off: string | undefined
}) {
  const [first] = overtaken?.things ?? []
  if (refused === null && !first) return null
  return (
    <div className="canvas-bars">
      {refused !== null && (
        <div role="alert" className="canvas-bar-says">
          <p><strong>Your last changes aren’t saved.</strong> <Words>{refused}</Words></p>
          <Button size="small" onPress={onAgain}>Try again</Button>
          <Button size="small" onPress={onDrop}>Discard changes</Button>
        </div>
      )}
      {first && overtaken && (
        <div role="alert" className="canvas-bar-says">
          <p><strong><Words>{`You and ${first.by} changed the same ${overtaken.things.length === 1 ? 'thing' : 'things'}.`}</Words></strong> Your version is on the canvas.</p>
          <Button size="small" off={off} onPress={onTakeTheirs}>{`Use ${first.by}’s`}</Button>
          <Button size="small" onPress={onKeepMine}>Keep mine</Button>
        </div>
      )}
    </div>
  )
}
