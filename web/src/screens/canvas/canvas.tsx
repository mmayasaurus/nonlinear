import { memo, useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type DragEvent, type KeyboardEvent, type PointerEvent, type ReactNode, type WheelEvent } from 'react'
import { Button, IconButton } from '../../parts/button.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { useFocusBack, useGoesAway } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuSection } from '../../parts/menu.tsx'
import { NoteList, NoteSign, NoteThread, Face, type People } from '../../parts/notes/notes.tsx'
import { PageHead } from '../../parts/page-head.tsx'
import { Segments } from '../../parts/segments.tsx'
import { toast } from '../../parts/toast.tsx'
import type { Area } from '../../wire/Area.ts'
import type { CanvasMark } from '../../wire/CanvasMark.ts'
import type { CanvasRow } from '../../wire/CanvasRow.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { CanvasView } from '../../wire/CanvasView.ts'
import type { NewNote } from '../../wire/NewNote.ts'
import type { NoteView } from '../../wire/NoteView.ts'
import type { Overtaken } from '../../wire/Overtaken.ts'
import { Problem, useSending } from '../panes/sending.tsx'
import { counted } from '../said/said.ts'
import { Changes } from './changes.tsx'
import type { Api, ExcalidrawProps } from './excalidraw.ts'
import { areaOf, liesOn, markNow, pathOf, placeOf, whereIs } from './marks.ts'
import type { Shape, Sync } from './sync.ts'
import { Things } from './things.tsx'
import { Tools, type Marking, type Tool } from './tools.tsx'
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
  askable: readonly { name: string; portrait: string | null; says: string }[]
  /** The drafts of `canvas-7` are `note`, `note place` and `note for`, and those of `note-4` an `answer`. */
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
  /** Where agents changed the same things as somebody here a moment ago. */
  overtaken: { things: readonly Overtaken[]; event: number } | null
  onSeenOvertaken: () => void
  /** What waits for the server, while it is away. Drawing goes on. */
  off: string | undefined
  /** Why nothing here can be changed at all, such as in a backup that is only looked into. */
  readOnly: string | undefined
}

type Loaded = typeof import('./excalidraw.ts')
type Side = 'notes' | 'changes' | 'things'
/** What of the drawing's own state the page goes by. */
interface View {
  x: number
  y: number
  zoom: number
  tool: string
}
/** What a picture may be, as files that every web view can show. */
const pictures = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml'
/** Around the spot, on the picture that goes along with a note. */
const MARGIN = 24
/** A picture is this wide at most when it comes. All of it is kept, and it can be pulled bigger. */
const WIDEST = 480
const isDark = () => document.documentElement.dataset['theme']?.endsWith('-dark') === true
const onTheme = (tell: () => void) => {
  const sees = new MutationObserver(tell)
  sees.observe(document.documentElement, { attributeFilter: ['data-theme'] })
  return () => { sees.disconnect() }
}
const noNotes: readonly NoteView[] = []
const none: ReadonlyMap<number, Shape> = new Map()

export function Canvas(props: CanvasProps) {
  const { canvas, first, news, notes = noNotes, onApplied, sync, people, useDrafts, getPicture, keepPicture, off, readOnly, overtaken } = props
  const drafting = useDrafts(`canvas-${String(canvas.id)}`)
  const [loaded, setLoaded] = useState<Loaded | 'failed' | null>(null)
  const [api, setApi] = useState<Api | null>(null)
  const [isThere, setThere] = useState(false)
  const [changes, setChanges] = useState(first.changes)
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1, tool: 'selection' })
  /** Goes up with each picture that Excalidraw draws of something new, so that the notes follow. */
  const [drawn, setDrawn] = useState(0)
  const [isMarking, setIsMarking] = useState(false)
  const [marking, setMarking] = useState<Marking>('spot')
  const [side, setSide] = useState<Side>('notes')
  const [hasSide, setHasSide] = useState(() => window.innerWidth >= 1100)
  const [openNote, setOpenNote] = useState<number | null>(null)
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
      const { scrollX, scrollY, zoom, activeTool } = api.getAppState()
      setView((was) => (was.x === scrollX && was.y === scrollY && was.zoom === zoom.value && was.tool === activeTool.type ? was : { x: scrollX, y: scrollY, zoom: zoom.value, tool: activeTool.type }))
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
    const fine = files.filter(({ type }) => pictures.split(',').includes(type))
    if (fine.length < files.length) toast({ text: 'Only pictures can go on a canvas.', note: 'Attach other files to the issue instead.', wrong: true })
    for (const [i, file] of fine.entries()) {
      try {
        const [sha, { data, size }] = await Promise.all([keepPicture(file, file.name), dataOf(file).then(async (its) => ({ ...its, size: await sizeOf(its.data) }))])
        const share = Math.min(1, WIDEST / size.w)
        its.addPicture(api, { sha, type: file.type, data })
        its.draw(api, [{ type: 'image', fileId: sha, status: 'saved', x: where.x + i * 24, y: where.y + i * 24, width: size.w * share, height: size.h * share }])
      } catch (why) {
        toast({ text: `${file.name} wasn’t added.`, note: why instanceof Error ? why.message : String(why), wrong: true, stays: true })
      }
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
  const maker = things.find(({ n }) => n === lies[0]?.thing)?.by
  const recipient = props.askable.find(({ name }) => name === who)?.name
  const asked = recipient ?? props.askable.find(({ name }) => name === maker)?.name ?? null
  const current = useRef(drafting)
  useLayoutEffect(() => { current.current = drafting }, [drafting])
  const sendingNote = isSending('note')
  const placeNote = useCallback((mark: CanvasMark) => {
    if (readOnly !== undefined || sendingNote) return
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
  const pictureFor = async (mark: CanvasMark): Promise<string | null> => {
    if (!its || !api) return null
    const area = areaOf(mark)
    const wide: Area = 'point' in mark ? { x: area.x - 60, y: area.y - 60, w: 120, h: 120 } : area
    const blob = await its.pictureOf(api, wide, MARGIN, (on) => {
      on.lineWidth = 3
      on.strokeStyle = 'red'
      const path = new Path2D(pathOf(mark))
      if ('point' in mark) path.arc(area.x, area.y, 14, 0, 2 * Math.PI)
      on.stroke(path)
    })
    return blob && keepPicture(blob, 'spot.png')
  }
  const shown = notes.map((note) => ({ note, mark: markNow(note, byN) }))
  const thread = shown.find(({ note }) => note.id === openNote)
  const isOpenNote = ({ state }: NoteView) => state !== 'settled'
  const whereOf = (note: NoteView) => whereIs(note.pin.canvas.spot.mark, note.pin.canvas.spot.on, things)
  const goToNote = (id: number) => {
    setOpenNote(id)
    const one = shown.find(({ note }) => note.id === id)
    if (!one || !api) return
    const { x, y } = spotOf(one.mark, view)
    const box = ground.current?.getBoundingClientRect()
    if (!box || (x > 40 && y > 40 && x < box.width - 40 && y < box.height - 40)) return
    const area = areaOf(one.mark)
    api.updateScene({ appState: { scrollX: box.width / 2 / view.zoom - area.x, scrollY: box.height / 2 / view.zoom - area.y } })
  }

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
    const order: readonly Side[] = ['things', 'notes', 'changes']
    const next = order[order.indexOf(side) + 1]
    if (next && !event.shiftKey) setSide(next)
    else {
      setSide('things')
      focusDrawing()
    }
  }

  const canDraw = readOnly === undefined
  const isEmpty = isThere && byN.size === 0 && view.tool === 'selection' && !isMarking && canDraw
  const openCount = notes.filter(isOpenNote).length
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
      Object.assign(data, { elements: fine.map((one) => ({ ...one, link: null })) })
      // Of a picture that comes with it only a smaller copy is there, so it is kept as it is.
      for (const { id, dataURL } of Object.values(data.files ?? {})) keepUnder(id, dataURL)
    }
    return true
  }
  const paste = useRef(pasteNow)
  useLayoutEffect(() => { paste.current = pasteNow })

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
        onShow={(id) => { showArea([shapeOf(id)]) }}
        onNote={(thing) => {
          const shape = shapeOf(thing.id)
          if (!shape) return
          const { x, y, w, h } = placeOf(shape)
          placeNote({ point: { x: x + w / 2, y: y + h / 2 } })
        }}
        onName={(id, name) => { sync.name(id, name); setDrawn((n) => n + 1) }}
        onMove={(id, x, y) => { its.change(api, [id], (shape) => ({ x: Number(shape['x']) + x, y: Number(shape['y']) + y })) }}
        onDelete={(id) => { its.change(api, [id], () => ({ isDeleted: true })) }}
        onCopy={(id) => { its.copy(api, id) }}
        onAdd={(type, words) => {
          const { x, y } = middle()
          its.draw(api, [type === 'text' ? { type, text: words, x, y, fontSize: 20 } : { type, x: x - 90, y: y - 35, width: 180, height: 70, ...(words !== '' && { label: { text: words } }) }])
        }}
      />
    )
  }, [api, its, things, notes, people, readOnly, showArea, placeNote, sync, middle])

  return (
    <div className="screen canvas-screen" onKeyDown={onPageKey}>
      <PageHead title={canvas.title} {...(props.parent && { behind: props.parent })}>
        {paused && canDraw && draftPlace && <Button size="small" onPress={() => { setPaused(false); setOpenNote(null) }}>Go on writing</Button>}
        <span className="canvas-saved" role="status" data-waits={unsaved > 0 || undefined}>
          {saving.refused !== null ? 'Not saved' : unsaved === 0 ? 'Saved' : off === undefined ? 'Saving…' : `${counted(unsaved, 'change')} not saved yet`}
        </span>
        <Menu label="More about this canvas" button={<IconButton icon="more" label="More" />}>
          <MenuItem icon="trash" off={readOnly ?? off} onAction={props.onTrash}>Put it in the trash</MenuItem>
        </Menu>
        <IconButton icon="beside" label={hasSide ? 'Hide the side panel' : 'Show the side panel'} aria-expanded={hasSide} onPress={() => { setHasSide(!hasSide) }} />
      </PageHead>
      <Problem>{props.drawingProblem}</Problem>
      <Problem>{props.notesProblem}</Problem>
      <div className="canvas-body">
        <div
          className="canvas-ground"
          ref={ground}
          style={dots}
          onDropCapture={(event: DragEvent) => {
            // Excalidraw would open a drawing that is dropped, or hidden in a picture, instead of this one.
            event.preventDefault()
            event.stopPropagation()
            const files = [...event.dataTransfer.files]
            if (files.length > 0) addPictures(files, at(event)).catch(() => undefined) // Each picture says by itself what went wrong.
          }}
          onDragOverCapture={(event: DragEvent) => { event.preventDefault() }}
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
          {isEmpty && (
            <div className="canvas-hint">
              <strong>Draw the first thing</strong>
              <p>Pick a tool below, or drop a picture here. Your agents can draw here too.</p>
            </div>
          )}
          <Marks
            shown={shown}
            view={view}
            place={place}
            openNote={openNote}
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
            <Beside key={thread.note.id} spot={spotOf(thread.mark, view)} ground={ground}>
              <Thread
                key={thread.note.id}
                {...{ note: thread.note, people, useDrafts, send }}
                where={whereOf(thread.note)}
                state={stateOf(`note ${String(thread.note.id)}`)}
                onAnswer={props.onAnswer}
                onSettle={props.onSettle}
                onTrash={props.onTrashNote}
                onClose={() => { setOpenNote(null) }}
                changed={(ref) => {
                  const change = changes.find(({ n }) => String(n) === ref)
                  return change && <Button look="text" size="small" onPress={() => { showArea(change.things.map((n) => byN.get(n))) }}>Show what changed</Button>
                }}
                off={readOnly ?? off}
              />
            </Beside>
          )}
          <Tools tool={tool} onTool={choose} marking={marking} onMarking={setMarking} onPicture={() => { chooser.current?.click() }} off={readOnly} />
          <input // eslint-disable-line no-restricted-syntax -- never shown: the button of the tool bar opens it
            ref={chooser}
            type="file"
            disabled={!canDraw}
            accept={pictures}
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
          <aside className="canvas-side" ref={panel} tabIndex={-1} aria-label={{ notes: 'Notes', changes: 'Changes', things: 'Things' }[side]}>
            <div className="canvas-side-head">
              <Segments
                label="Beside the canvas"
                choices={[{ id: 'things', name: 'Things' }, { id: 'notes', name: openCount === 0 ? 'Notes' : `Notes ${String(openCount)}` }, { id: 'changes', name: 'Changes' }]}
                value={side}
                onChange={setSide}
                size="medium"
              />
            </div>
            <div className="canvas-side-body">
              {side === 'notes' && props.notes === undefined && !props.notesProblem && <p role="status">Loading notes…</p>}
              {side === 'notes' && props.notes !== undefined && (notes.length === 0
                ? <Empty title="No notes yet" actions={canDraw && <Button icon="comment" onPress={() => { choose('note') }}>Write a note</Button>}>Point at something and say what you think. The agent who made it gets your note.</Empty>
                : <NoteList notes={[...notes].sort((one, other) => Number(isOpenNote(other)) - Number(isOpenNote(one)) || other.id - one.id)} where={whereOf} now={openNote} onOpen={goToNote} />)}
              {side === 'changes' && <Changes changes={changes} people={people} off={readOnly ?? off} onTakeBack={({ event }) => { props.onTakeBack(event) }} onShow={(change) => { showArea(change.things.map((n) => byN.get(n))) }} />}
              {side === 'things' && list}
            </div>
          </aside>
        )}
      </div>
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
function fromData(data: string): Promise<Blob> {
  const [head = '', body = ''] = data.split(',')
  const type = /^data:([^;]+);base64$/.exec(head)?.[1]
  if (type === undefined) return Promise.reject(new Error('The picture couldn’t be read.'))
  return Promise.resolve(new Blob([Uint8Array.from(atob(body), (letter) => letter.charCodeAt(0))], { type }))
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
function Marks({ shown, view, place, openNote, arrived, onArrivedEnd, onOpen }: {
  shown: readonly { note: NoteView; mark: CanvasMark }[]
  view: View
  place: CanvasMark | null
  openNote: number | null
  arrived: { by: string; n: number; areas: readonly Area[] } | null
  onArrivedEnd: () => void
  onOpen: (id: number) => void
}) {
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
            <NoteSign number={note.id} state={note.state} found={note.found} size={30} />
            <IconButton icon="comment" label={`Note ${String(note.id)}: ${note.body}`} size={30} aria-expanded={note.id === openNote} onPress={() => { onOpen(note.id) }} />
          </span>
        )
      })}
      {place && <span className="canvas-pin" style={{ left: spotOf(place, view).x, top: spotOf(place, view).y }}><NoteSign number={null} state="open" found="sure" size={30} /></span>}
    </div>
  )
}

/** So far the pointer has to go before a press is an area. */
const FAR = 6

/** Takes the pointer while somebody says what a note is on. */
function Marker({ marking, at, view, onMark, onStop, onWheel }: {
  marking: Marking
  at: (event: PointerEvent) => { x: number; y: number }
  view: View
  onMark: (mark: CanvasMark) => void
  onStop: () => void
  onWheel: (event: WheelEvent) => void
}) {
  const [way, setWay] = useState<readonly (readonly [number, number])[]>([])
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.focus() }, [])
  const markOf = (all: typeof way): CanvasMark | null => {
    const [first, last] = [all[0], all.at(-1)]
    if (!first || !last) return null
    const loop: CanvasMark = { loop: all.map(([x, y]) => [x, y]) }
    const { w, h } = areaOf(loop)
    if (Math.max(w, h) * view.zoom < FAR) return { point: { x: first[0], y: first[1] } }
    if (marking === 'loop') return loop
    return { box: { x: Math.min(first[0], last[0]), y: Math.min(first[1], last[1]), w: Math.abs(last[0] - first[0]), h: Math.abs(last[1] - first[1]) } }
  }
  const now = markOf(way)
  return (
    <div
      ref={ref}
      className="canvas-marker"
      tabIndex={-1}
      role="application"
      aria-label="Click a spot, or drag around what you mean. Esc stops."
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
        if (way.length === 0) return
        const { x, y } = at(event)
        setWay((was) => [...was, [x, y]])
      }}
      onPointerCancel={() => { setWay([]) }}
      onPointerUp={() => {
        setWay([])
        if (now) onMark(now)
      }}
    >
      <svg aria-hidden="true"><g transform={`translate(${String(view.x * view.zoom)} ${String(view.y * view.zoom)}) scale(${String(view.zoom)})`}>
        {now && <path d={pathOf(now)} data-now vectorEffect="non-scaling-stroke" />}
      </g></svg>
    </div>
  )
}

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
function Thread({ note, where, people, useDrafts, send, state, onAnswer, onSettle, onTrash, onClose, changed, off }: {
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
  changed: (ref: string) => ReactNode
  off: string | undefined
}) {
  const { id } = note
  const { drafts, write, putAway } = useDrafts(`note-${String(id)}`)
  const answer = drafts['answer']?.text ?? ''
  const key = `note ${String(id)}`
  return (
    <NoteThread
      {...{ note, where, people, answer, onClose, changed, off }}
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
