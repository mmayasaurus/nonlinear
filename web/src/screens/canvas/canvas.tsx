import { usePaneActive, usePaneSize } from '../../parts/panes/active.ts'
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
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuSection } from '../../parts/menu.tsx'
import { NoteList, NoteSign, Face, type People } from '../../parts/notes/notes.tsx'
import { OpenNote } from '../../parts/notes/open-note.tsx'
import { PageHead } from '../../parts/page-head.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Tick } from '../../parts/tick.tsx'
import { toast } from '../../parts/toast.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { Writing } from '../../store/hooks.tsx'
import type { Area } from '../../wire/Area.ts'
import type { AskOpinions as OpinionsAsked } from '../../wire/AskOpinions.ts'
import type { CanvasChange } from '../../wire/CanvasChange.ts'
import type { CanvasLink } from '../../wire/CanvasLink.ts'
import type { CanvasMark } from '../../wire/CanvasMark.ts'
import type { CanvasPick } from '../../wire/CanvasPick.ts'
import type { CanvasRow } from '../../wire/CanvasRow.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { CanvasView } from '../../wire/CanvasView.ts'
import type { ChangePart } from '../../wire/ChangePart.ts'
import type { PickedOver } from '../../wire/PickedOver.ts'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import type { NewNote } from '../../wire/NewNote.ts'
import type { CanvasNote } from '../../parts/notes/said.ts'
import type { On } from '../../wire/On.ts'
import type { Overtaken } from '../../wire/Overtaken.ts'
import type { PartTo } from '../../wire/PartTo.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'
import { CanvasLines, type CanvasAction } from '../../parts/actions/canvas.tsx'
import { nameKey } from '../files/kinds.ts'
import { Quiet } from '../panes/panes.tsx'
import { Problem, useSending, useSendingTold } from '../panes/sending.tsx'
import { counted } from '../said/said.ts'
import { copyHere } from '../../parts/copy.ts'
import { AskOpinions, AskVersions } from './ask.tsx'
import { targetsOf, lineOf, lower, partAtKey, partKey, titledPart, type Chosen } from './called.ts'
import { Changes } from './changes.tsx'
import { Compare, type Comparing, type Said } from './compare.tsx'
import type { Api, AppState, ExcalidrawProps, HowToSave } from './excalidraw.ts'
import { BuildThis, type Drawn } from './build-this.tsx'
import { IntoIssues, type IssueChoices, type Wanted } from './into-issues.tsx'
import { Links } from './links.tsx'
import { areaOf, around, dragged, isWhole, liesOn, markAt, markNow, partAt, partOf, pathOf, placeOf, readPlace, storedMark, whereIs, within, type NotePlace, type PartAt } from './marks.ts'
import { PictureEditor, type Result } from './picture/editor.tsx'
import { asPicture, pictures } from './picture/kind.ts'
import { readTouched, startOf } from './picture/steps.ts'
import type { LinkRow } from './places.tsx'
import { usePointing, type Points } from './pointing.ts'
import { boxOf, nameOf, insideOf, titled, typeOf } from './said.ts'
import { SaveAs } from './save-as.tsx'
import { SendTo, type Destination } from './send-to.tsx'
import { areaOfPart, cssOf, drawnScreen, elementOf, partAround, partHolding, partUnder, previewPart } from './frames.ts'
import { checkedNotes } from './findings.ts'
import { putAway } from './measure.ts'
import { AskFix, CheckPanel, type FixRequest, Locations, checkLine, handoff, useChecks } from './check.tsx'
import type { ReadStyles } from './read-look.ts'
import { LeftOut, LookDialog } from './look.tsx'
import { allowed, cannotEdit, sameScreen, textOn, useHand } from './hand.ts'
import { WRITING } from '../shortcuts/use-shortcuts.ts'
import type { Spot } from '../../wire/Spot.ts'
import type { ScreenSaved } from '../../wire/ScreenSaved.ts'
import type { ScreensAsked } from '../../wire/ScreensAsked.ts'
import { HandPanel, LabelEditor, PartMenu } from './parts.tsx'
import { PreviewLines, ScreenLabels, Screens, screensIn, type GetScreen, type Shown } from './screens.tsx'
import { pictureAtWidth, pictureOfScreen, standalone } from './screen-picture.ts'
import { Preview } from './preview.tsx'
import { usePicture } from './sketch.tsx'
import { Start, type Begins, type BeginsWith } from './start.tsx'
import type { Board, Shape, Sync } from './sync.ts'
import { fileNameOf, partsOf, type Part } from './take.tsx'
import { AskWhom, goesOnIn, Talk, type Askable } from './talk.tsx'
import { shownChange, standsAs, withMark } from './versions.ts'
import { isWords, lostPlace } from './lost.ts'
import { pictureOfPick, sameDesign, sinceSaid, whyNoPick, type ToPick } from './picked.ts'
import { Things } from './things.tsx'
import { Tools, Zoom, type Marking, type ScreenSize, type Tool } from './tools.tsx'
import './canvas.css'

interface ReviewedDesign {
  pick: string
  seen: ToPick
}
export type CanvasPosition = Pick<AppState, 'scrollX' | 'scrollY' | 'zoom'> & { screen?: string; reviewed?: ReviewedDesign }

export interface CanvasProps {
  position?: CanvasPosition | undefined
  onLeave?: (position: CanvasPosition) => void
  panel?: string
  showScreen?: number
  onShowScreen?: () => void
  resumeNote?: number
  onResumed?: () => void
  canvas: CanvasRow
  /** What the server had when the canvas was opened. */
  first: CanvasView
  /** What was changed since then. */
  news: CanvasView | undefined
  onApplied?: (canvas: CanvasRow) => void
  isGone?: boolean
  drawingProblem?: string | undefined
  notesProblem?: string | undefined
  notes: readonly CanvasNote[] | undefined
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
  /** What a new canvas can begin with, by what was typed last in `onFindIssue`. */
  issues: BeginsWith
  onFindIssue: (typed: string) => void
  issueHref: (id: string) => string
  /** The drafts of `canvas-7` are `note`, `note place`, `note part` and `note for`, `look`, a `hand …` for each editing window, `talk`, `ask`, `talk for`, `pick why`, `stop 3 12` (the thing and the request), `build title 3`, `build text 3 2`
      (the thing and its version) and `issue 4` for the title of an issue. Those of `note-4` are an `answer`. */
  useDrafts: (about: string) => Drafting
  getPicture: (sha: string) => Promise<Blob>
  /** Keeps all of a picture, and gives its hash back. */
  keepPicture: (picture: Blob, name: string) => Promise<string>
  onPin: (note: number, from: Spot, spot: Spot) => Promise<unknown>
  onNote: (note: NewNote, saved?: () => void) => Promise<unknown>
  onAnswer: (note: number, text: string) => Promise<unknown>
  onSettle: (note: number, settled: boolean) => Promise<unknown>
  /** The note is for this agent now. */
  onGiveNote: (note: number, who: string) => Promise<unknown>
  onTrashNote: (note: number) => Promise<unknown>
  onTakeBack: (event: number) => void
  onTrash: () => void
  onPick: (pick: CanvasPick | null) => Promise<unknown>
  /** Files an issue. The picture of its note goes along. */
  onIssue: (wanted: Wanted) => Promise<unknown>
  /** Puts it on an issue that is there already. */
  onAddToIssue: (wanted: Wanted, issue: string) => Promise<unknown>
  choices: IssueChoices
  /** Asks another agent for a screen that is still empty, or stops waiting for it. */
  onAskInstead: (thing: number, request: number, who: string | null) => Promise<unknown>
  onStopWaiting: (thing: number, request: number | undefined, why: string) => Promise<unknown>
  /** Takes the background out of a picture that the server has. Answers the hash of the new one. */
  onCutOut: (sha: string) => Promise<string>
  /** Asks where a file goes that the server has. Answers where it is, or `null` if nobody chose a place. */
  onSaveFile: (sha: string, name: string) => Promise<string | null>
  /** Where this can be sent besides the agents, by what was typed last in `onFindPlace`. */
  places: readonly Destination[]
  /** What to say if no place fits, and what stands below them. */
  noPlace?: string | undefined
  placesFoot?: ReactNode
  onFindPlace: (typed: string, open: boolean) => void
  /** Where it is linked. */
  links: readonly LinkRow[]
  onTakeOff: (link: CanvasLink) => Promise<unknown>
  /** The current or an earlier screen. Standalone HTML needs the server’s extra check. */
  getScreen: GetScreen
  /** How the screens of its project look, and whose look that is. Without a project there is none. */
  look: ProjectLook | null
  project: string | undefined
  readStyles: ReadStyles
  onHTML: (name: string, html: string) => Promise<ScreenSaved>
  onLook: (to: ProjectLook | null, from: ProjectLook | null) => Promise<unknown>
  /** Puts an empty screen there for each of `who`, and asks them to fill it. */
  onAskScreens: (ask: { text: string; who: string[]; size: readonly [number, number]; of: On | null }) => Promise<Pick<ScreensAsked, 'things'>>
  /** Asks agents about one screen: all of them, or nobody. */
  onAskOpinions: (ask: Omit<OpinionsAsked, 'canvas'>) => Promise<unknown>
  /** A small change by hand to a part of a screen. */
  onPart: (change: Omit<ChangePart, 'canvas'>, request: string, saved: (done: Pick<ScreenSaved, 'version' | 'separate'> | null | undefined) => void) => Promise<unknown>
  /** `seen`: the version that stood there when they said so. */
  onScreenBack: (thing: number, version: number, seen: number) => Promise<{ version: number }>
  /** The canvas as it was after a change. */
  getCanvas: (change: number) => Promise<CanvasView>
  onCanvasBack: (to: number, seen: number) => Promise<unknown>
  /** Where agents changed the same things as somebody here a moment ago. */
  overtaken: { things: readonly Overtaken[]; event: number } | null
  onSeenOvertaken: () => void
  /** Hears what is selected, for agents that ask. */
  onPoint?: Points
  /** What waits for the server, while it is away. Drawing goes on. */
  off: string | undefined
  /** Why nothing here can be changed at all, such as in a backup that is only looked into. */
  readOnly: string | undefined
}

type Loaded = typeof import('./excalidraw.ts')
/** What somebody is about to pick, as they saw it when they pressed the button. */
interface Picking {
  thing: CanvasThing
  /** What was drawn a moment ago belongs to it too, and may still have to be saved. */
  change: Promise<number>
  savedAs: () => Promise<number>
  as: ToPick
}
type Side = 'check' | 'talk' | 'notes' | 'changes' | 'things'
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
const noNotes: readonly CanvasNote[] = []
/** All of something, as shares of it. */
const ALL: Area = { x: 0, y: 0, w: 1, h: 1 }
const together = (one: Area, other: Area): Area => {
  const [x, y] = [Math.min(one.x, other.x), Math.min(one.y, other.y)]
  return { x, y, w: Math.max(one.x + one.w, other.x + other.w) - x, h: Math.max(one.y + one.h, other.y + other.h) - y }
}
/** What a dialog is asking for: versions of a screen or of a part of it, of something new, or opinions. */
type Asks = { what: 'versions'; thing?: CanvasThing; part?: ScreenPart; path?: string } | { what: 'opinions'; thing: CanvasThing }
const none: ReadonlyMap<number, Shape> = new Map()

type SaveCopy = () => Promise<string | null>

export function Canvas(props: CanvasProps) {
  const { canvas, isGone, useDrafts, sync, off } = props
  const drafting = useDrafts(`canvas-${String(canvas.id)}`)
  const copy = useRef<SaveCopy | null>(null)
  useEffect(() => { if (!isGone) copy.current = null }, [isGone])
  const unsaved = useSyncExternalStore(sync.subscribe, () => isGone && sync.state().unsaved > 0)
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('copy')
  const save = () => {
    send('copy', async () => {
      if (!copy.current) throw new Error('Restore the canvas from Trash to save your drawing.')
      const path = await copy.current()
      if (path) toast({ text: `Saved “${path.split('/').at(-1) ?? path}”.` })
    })
  }
  return (
    <div className={isGone ? 'screen docs-gone' : 'screen'}>
      <YouWereWriting {...drafting} gone={(name) => (isGone && isWords(name) ? 'on this canvas' : null)} />
      {isGone ? (
        <Quiet>
          <h1 className="unseen">Canvas</h1>
          <Empty icon="trash" color="mut" title="This canvas is in Trash" actions={unsaved && <Button off={off} isPending={isSending} onPress={save}>Save a copy…</Button>}>
            Restore it from Trash to keep working.
            {unsaved && <p role="alert">Your latest changes haven’t been saved. Keep this window open or save an Excalidraw file.</p>}
            <Problem>{problem}</Problem>
          </Empty>
        </Quiet>
      ) : <OpenCanvas {...props} drafting={drafting} onCopy={(saveCopy) => { copy.current = saveCopy }} />}
    </div>
  )
}

function OpenCanvas(props: CanvasProps & { drafting: Drafting; onCopy: (save: SaveCopy) => void }) {
  const { canvas, first, news, notes: received = noNotes, onApplied, sync, people, useDrafts, getPicture, keepPicture, off, readOnly, overtaken, onPick, drafting } = props
  const page = useGoesAway<HTMLDivElement>()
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
  const pane = usePaneSize()
  const [chosenSide, setHasSide] = useState<boolean>()
  const compact = pane && pane.width < 620
  const hasSide = chosenSide ?? (pane?.width ?? window.innerWidth) >= 1100
  const [preview, setPreview] = useState<{ start: number; trail: number[] | null; fromMore: boolean; locate?: { width: number; path: string | undefined; html: number } } | null>(null)
  const [movingNote, moveNote] = useState<CanvasNote | null>(null)
  const [openNote, setOpenNote] = useState<number | null>(null)
  /** What the list of things or the pointer is on. */
  const [pointed, setPointed] = useState<string | null>(null)
  const [picking, setPicking] = useState<Picking | null>(null)
  /** Two of something side by side, over the canvas. */
  const [comparing, setComparing] = useState<Comparing | null>(null)
  const [isMaking, setIsMaking] = useState(false)
  /** Screens that somebody asked for here. The answer comes before they are on the canvas, and then all of it is shown:
      they stand beside the others, where the side panel would cover them. */
  const [awaited, setAwaited] = useState<readonly number[] | null>(null)
  /** What was picked when “Build this” opened. */
  const [building, setBuilding] = useState<CanvasPick | null>(null)
  /** How many issues are on their way. Their window can close before the answer puts its words away. */
  const [filing, setFiling] = useState(0)
  const file = async (act: () => Promise<unknown>) => {
    setFiling((many) => many + 1)
    try {
      await act()
    } finally {
      setFiling((many) => many - 1)
    }
  }
  /** What is being saved, sent or linked, and of which part it began. */
  const start = readOnly && props.panel !== 'look' ? undefined : props.panel
  const [taking, setTaking] = useState<{ what: 'save' | 'send' | 'links'; from?: string; isLinking?: true } | null>(start === 'save' || start === 'send' || start === 'links' ? { what: start } : null)
  const [isNaming, setIsNaming] = useState(props.title.isWritten || start === 'rename')
  /** The picture that is being touched up, as it was when that began. It can change or go meanwhile. */
  const [touching, setTouching] = useState<Shape | null>(null)
  const [findPlace, setFindPlace] = useState('')
  /** A selection that somebody took out of their message. */
  const [leftOut, setLeftOut] = useState('')
  /** The pages of the screens that are HTML, by the ID of their thing. */
  const [shownScreens, setShownScreens] = useState<ReadonlyMap<string, Shown>>(() => new Map())
  /** Why some of them didn’t load. */
  const [broken, setBroken] = useState<ReadonlyMap<string, string>>(() => new Map())
  /** One part of such a screen that somebody pressed. */
  const hand = useHand(drafting)
  const [chosen, select] = useState<Chosen | null>(null)
  const [also, setAlso] = useState<string[]>([])
  const [moreStyles, setMoreStyles] = useState(false)
  const [writing, setWriting] = useState(false)
  const [said, tell] = useState('')
  const replace = useRef<HTMLInputElement>(null)
  const versionsShown = useRef(new Map<string, number>())
  const [hasPartMenu, setHasPartMenu] = useState(false)
  const setChosen = useCallback((next: Chosen | null) => {
    select(next)
    setHasPartMenu(false)
    setAlso([])
    setWriting(false)
    setMoreStyles(false)
  }, [])
  const pickPart = useCallback((next: Chosen, several: boolean) => {
    if (!several || chosen?.id !== next.id) { setChosen(next); return }
    const paths = [chosen.path, ...also]
    const kept = paths.includes(next.path) ? paths.filter((p) => p !== next.path) : [...paths, next.path]
    const [path, ...rest] = kept
    select(path === undefined ? null : { id: next.id, path })
    setAlso(rest)
  }, [also, chosen, setChosen])
  const openPart = useCallback((part: Chosen) => {
    if (chosen?.id !== part.id || (part.path !== chosen.path && !also.includes(part.path))) setChosen(part)
    else if (chosen.path !== part.path) {
      // Keep the group, with the part whose menu was opened first.
      select(part)
      setAlso([chosen.path, ...also.filter((path) => path !== part.path)])
    }
    setHasPartMenu(true)
  }, [chosen, also, setChosen])
  const [asks, setAsks] = useState<Asks | null>(null)
  const [omitted, setOmitted] = useState<string[]>([])
  const [hasLook, setHasLook] = useState(start === 'look' && !!props.project)
  const openPanel = (what: CanvasAction) => {
    if (what === 'rename') setIsNaming(true)
    else if (what === 'look') setHasLook(true)
    else setTaking({ what })
  }
  /** Where a press on the drawing began. */
  const pressed = useRef<{ x: number; y: number } | null>(null)
  const maker = useRef<HTMLSpanElement>(null)
  const more = useRef<HTMLSpanElement>(null)
  const [arrived, setArrived] = useState<{ things: readonly number[]; by: string; n: number } | null>(null)
  const { stateOf, send } = useSendingTold()
  /** Whether what was sent has its place on the page right now: a no stands there, or is a message. */
  const shows = useRef<{ talk: boolean; note: number | null }>({ talk: false, note: null })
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

  const board = useRef<Board | null>(null)
  const begin = useEffectEvent(async (all: Loaded, to: Api, isOver: () => boolean) => {
    await all.begun(to)
    all.quietFrames(to)
    await all.lettersFor(first.things)
    if (isOver()) return
    board.current = all.boardOf(to)
    sync.open(board.current, first.things, first.canvas.change)
    const position = props.position
    if (position && !props.showScreen && !props.resumeNote && (!position.screen || first.things.some(({ id, gone }) => !gone && id === position.screen))) {
      const { screen, scrollX, scrollY, zoom } = position
      to.updateScene({ appState: { scrollX, scrollY, zoom, selectedElementIds: screen ? { [screen]: true } : {} } })
    } else if (first.things.length > 0) all.show(to)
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
      // A shape ID can contain spaces, but never a line break.
      const selected = Object.keys(selectedElementIds).sort().join('\n')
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
    }
  }, [its, api, sync])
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
  const inside = useMemo(() => insideOf(things), [things])
  const thingsById = useMemo(() => new Map(things.map((thing) => [thing.id, thing])), [things])
  const byN = useMemo(() => {
    if (!api || !isThere || drawn < 0) return none
    const shapes = new Map((api.getSceneElementsIncludingDeleted() as unknown as readonly Shape[]).map((shape) => [shape.id, shape]))
    return new Map(sync.things().flatMap(({ id, n }) => {
      const shape = shapes.get(id)
      return shape && !shape.isDeleted ? [[n, shape] as const] : []
    }))
  }, [api, isThere, drawn, sync])

  // ---- Screens that are HTML ----

  const places = useMemo(() => screensIn(things, byN), [things, byN])
  const designs = useMemo(() => places.flatMap(({ thing }) => thing.screen ? [thing] : []), [places])
  // Remember only the design on the right. A later edit can arrive even while the comparison is open.
  const [reviewed, remember] = useState(props.position?.reviewed)
  const { picked, picked_now: now } = canvas
  const frame = picked && byN.get(picked.thing)
  const stood = frame && standsAs(frame as object)
  const isShown = (seen: ToPick) => !!(now?.changed && now.version !== null && !now.gone && stood
    && sameDesign(seen, { ...stood, version: now.version, ...(props.look && { look: props.look }) }))
  const acknowledged = !!reviewed && reviewed.pick === JSON.stringify(picked) && isShown(reviewed.seen)
  if (reviewed && isThere && !acknowledged) remember(undefined)
  const targets = useMemo(() => targetsOf(designs), [designs])
  const { reports, checks, status: checkStatus, again: retryCheck, tries } = useChecks(places, shownScreens, targets, props.look, hand.shown, broken)
  const [fix, askFix] = useState<{ request: FixRequest; shape: Shape; change: number }>()
  const backToCheck = useRef<HTMLElement | null>(null)
  const notes = checkedNotes(received, places, reports)
  const [checking, setChecking] = useState('')
  const checked = side === 'check' ? places.find(({ thing }) => thing.id === checking && typeof thing.screen?.html === 'number') : undefined
  const currentReport = checked && reports.get(checking)
  const checkedScreen = checked && shownScreens.get(checking)
  const onShown = useCallback((id: string, now: Shown | null, problem?: string) => {
    setBroken((was) => {
      if (problem === undefined && !was.has(id)) return was
      const next = new Map(was)
      if (problem === undefined) next.delete(id)
      else next.set(id, problem)
      return next
    })
    setShownScreens((was) => {
      const next = new Map(was)
      if (now) next.set(id, now)
      else next.delete(id)
      return next
    })
    // A path is an address in exactly one version. A draft keeps that
    // version displayed while a newer one waits.
    if (versionsShown.current.get(id) !== now?.html) {
      select((was) => was?.id === id ? null : was)
      if (now) versionsShown.current.set(id, now.html)
      else versionsShown.current.delete(id)
    }
  }, [])
  /** A part where it is now, on the canvas. */
  const partNow = ({ id, path }: Chosen): (PartAt & { part: ScreenPart; n: number }) | null => {
    const its = shownScreens.get(id)
    const place = places.find(({ thing }) => thing.id === id)
    const part = its?.parts.get(path)
    if (!its || !place || !part) return null
    const [at, on] = [areaOfPart(its.doc, path), placeOf(place.shape)]
    // One that is hidden has no place. Then the whole screen shows where it belongs.
    return { id, path, part, n: place.thing.n, name: titledPart(part), area: at ? { ...at, x: on.x + at.x, y: on.y + at.y } : on }
  }
  const partHere = (spot: { x: number; y: number }): PartAt | null => {
    const its = partAt(spot, [...byN.values()], thingsById, inside)
    const screen = its && shownScreens.get(its.id)
    const place = screen && places.find(({ thing }) => thing.id === its.id)
    if (!place) return its
    const { x, y } = placeOf(place.shape)
    const part = partUnder(screen.doc, screen.parts, { x: spot.x - x, y: spot.y - y })
    return part ? partNow({ id: its.id, path: part.path }) : its
  }
  const chosenPart = chosen && partNow(chosen)
  // A part’s label can be shortened or come from aria-label. Edit and compare the words in the frame.
  const chosenScreen = chosen && shownScreens.get(chosen.id)
  const element = chosen && chosenScreen && elementOf(chosenScreen.doc, chosen.path)
  const selectedParts = chosen && chosenPart ? [chosenPart, ...also.flatMap((path) => partNow({ id: chosen.id, path }) ?? [])] : []
  const partText = element ? textOn(element) : ''
  const pending = hand.draft?.typing
  const typed = pending && 'text' in pending.to ? pending.to.text : partText
  const savingHand = isSending('hand') || isSending('hand picture')
  const busy = readOnly ?? (savingHand ? 'Saving…' : hand.before ? 'Choose Show changes first.' : hand.unreadable ? 'This draft couldn’t be read. Copy it before editing.' : undefined)
  const why = busy ?? (pending && !writing ? 'Choose Keep text or Cancel text edit first.' : undefined) ?? (chosenScreen && hand.draft && !sameScreen(hand.draft, chosenScreen) ? 'Save the changes to the other screen first.' :
    chosenScreen ? selectedParts.map(({ part }) => cannotEdit(chosenScreen, part)).find(Boolean) : undefined)
  const noText = why ?? (also.length > 0 ? 'Select one label to change its text.' : chosenScreen && chosenPart ? cannotEdit(chosenScreen, chosenPart.part, true) : undefined)
  const editPart = (to: PartTo, typing = false) => {
    if (!chosenScreen || !chosenPart) return
    const reason = 'text' in to ? noText : why
    if (reason !== undefined || !allowed(to)) {
      toast({ text: reason ?? 'Choose a project value or enter a valid color or size.', wrong: true })
      return
    }
    if ('arrange' in to && to.arrange === 'copy' && element) {
      const name = `${chosenPart.part.name ?? ''}-copy`
      if (element.hasAttribute('id') || element.querySelector('[id],[data-name]') || name.length > 80 ||
        [...chosenScreen.doc.querySelectorAll('[data-name]')].some((one) => one.getAttribute('data-name') === name)) {
        toast({ text: 'Duplicating this part would reuse a name or ID, or make the name too long. Select a smaller part.', wrong: true })
        return
      }
    }
    hand.step(chosenScreen, selectedParts.map(({ part }) => ({
      name: part.name ?? '', path: chosenScreen.originals.get(part)?.path ?? part.path, to,
    })), typing)
    if ('arrange' in to) {
      setChosen(null)
      tell(`${chosenPart.name} ${({ up: 'moved up', down: 'moved down', remove: 'deleted', copy: 'duplicated' })[to.arrange]}.`)
      return
    }
    if (!typing) tell(`${also.length > 0 ? counted(selectedParts.length, 'part') : chosenPart.name} changed. ${'style' in to ? `${to.style.property} ${to.style.value}` : 'text' in to ? 'Text changed.' : 'picture' in to ? 'Picture replaced.' : 'hidden' in to ? (to.hidden ? 'Hidden.' : 'Shown.') : 'go' in to ? (to.go ? `Leads to ${to.go}.` : 'Destination cleared.') : 'Color changed.'}`)
  }
  const travel = (at: number) => {
    if (!hand.draft || at < 0 || at > hand.draft.steps.length) return
    tell(at < hand.draft.at ? 'Undid the last screen edit.' : 'Redid the screen edit.')
    if (hand.draft.steps.some((step) => step.some(({ to }) => 'arrange' in to))) setChosen(null)
    hand.go(at)
  }
  const saveHand = () => {
    const { draft, shown } = hand
    if (draft === null || shown === null || shown.edits.length === 0 || busy !== undefined || (pending !== null && pending !== undefined)) return
    send('hand', { no: 'The screen wasn’t saved.', isKept: true }, () => props.onPart({ thing: draft.thing, version: draft.version, edits: shown.edits }, draft.request, (done) => {
      hand.saved()
      setChosen(null)
      if (done === null) toast({ text: 'Nothing changed.' })
      else if (done?.separate !== undefined) toast({ text: `Both versions were kept. Your edits are in version ${String(done.version)}.`, note: `Version ${String(done.separate)} was saved separately. Find it under Compare versions in the screen’s menu.`, stays: true })
      else toast({ text: 'Saved your changes as one version.' })
    }))
  }
  const changePicture = (file: Promise<Blob>) => {
    send('hand picture', { no: 'The picture wasn’t replaced.', isSeen: () => false }, async () => {
      try {
        const { data } = await dataOf(await asPicture(await file))
        if (!allowed({ picture: data })) throw new Error('Choose a PNG, JPEG, GIF or WebP file.')
        editPart({ picture: data })
      } catch (error) {
        throw new Error(error instanceof Error ? error.message : 'Choose another picture.', { cause: error })
      }
    })
  }
  /** What a mark lies on. On a screen that is the smallest part that holds all of it, or the one that was chosen. */
  const onOf = (mark: CanvasMark, fixed: Chosen | null): On[] => {
    const area = areaOf(mark)
    const strokes = !isWhole(mark) && 'strokes' in mark
    const on = liesOn(mark, [...byN.values()], thingsById)
    const place = places.find(({ thing }) => (fixed ? thing.id === fixed.id : on.length === 1 && thing.n === on[0]?.thing))
    const its = place && shownScreens.get(place.thing.id)
    if (its) {
      const { x, y } = placeOf(place.shape)
      const local = { ...area, x: area.x - x, y: area.y - y }
      const [part, at] = fixed ? [its.parts.get(fixed.path), areaOfPart(its.doc, fixed.path)] : (({ part: found, at: there }) => [found, there] as const)(partHolding(its.doc, its.parts, local) ?? { part: undefined, at: null })
      const saved = part && its.originals.get(part)
      if (saved && at) return [{ thing: place.thing.n, html: its.html, within: strokes ? ALL : within(local, at) ?? ALL, part: { ...saved, at } }]
    }
    return strokes ? on.slice(0, 1).map((one) => ({ ...one, within: ALL })) : on
  }
  /** Where the first thing or part is that a note is on: strokes are kept as shares of it. */
  const baseOf = ([first]: readonly On[]) => {
    const shape = first && byN.get(first.thing)
    if (!shape) return null
    const at = placeOf(shape)
    const area = first.part ? { x: at.x + first.part.at.x, y: at.y + first.part.at.y, w: first.part.at.w, h: first.part.at.h } : at
    return { shape, area }
  }
  // ---- Tools ----

  const tool: Tool = isMarking ? 'note' : (view.tool as Tool)
  const focusDrawing = () => { ground.current?.querySelector<HTMLElement>('.excalidraw-container, .excalidraw')?.focus() }
  const choose = (to: Tool) => {
    if (to !== 'note') { moveNote(null); relocate(false) }
    setIsMarking(to === 'note')
    setPointed(null)
    setChosen(null)
    if (to === 'note' && marking === 'draw') setMarking('spot')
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
    const html = files.filter(({ name }) => name.toLowerCase().endsWith('.html'))
    const names = new Set(things.map((one) => nameKey(one.name)))
    const left: string[] = []
    for (const file of html) {
      try {
        // A name that begins with # would be the number of a screen.
        const name = freeName(file.name.slice(0, -5).replace(/^[#\s]+/, '').trim() || 'Screen', names)
        const saved = await props.onHTML(name, await file.text())
        names.add(nameKey(name))
        setAwaited([saved.thing])
        for (const item of saved.left_out) left.push(`${file.name} · ${item}`)
      } catch (why) {
        toast({ text: `${file.name} wasn’t added.`, note: why instanceof Error ? why.message : String(why), wrong: true, stays: true })
      }
    }
    if (left.length) setOmitted(left)
    const drawings = files.filter(({ name }) => name.toLowerCase().endsWith(DRAWING))
    for (const file of drawings) await addDrawing(file, where)
    let i = 0
    let unsupported = false
    for (const other of files) {
      if (drawings.includes(other) || html.includes(other)) continue
      const { name } = other
      try {
        const file = await asPicture(other)
        if (file.type === '') {
          unsupported = true
          continue
        }
        const [sha, { data, size }] = await Promise.all([keepPicture(file, name), dataOf(file).then(async (its) => ({ ...its, size: await sizeOf(its.data) }))])
        const share = Math.min(1, WIDEST / size.w)
        its.addPicture(api, { sha, type: file.type, data })
        its.draw(api, [{ type: 'image', fileId: sha, status: 'saved', x: where.x + i * 24, y: where.y + i * 24, width: size.w * share, height: size.h * share }])
        i++
      } catch (why) {
        toast({ text: `${name} wasn’t added.`, note: why instanceof Error ? why.message : String(why), wrong: true, stays: true })
      }
    }
    if (unsupported) toast({ text: 'Choose a picture, an HTML file or an Excalidraw file.', note: 'Attach other files to the issue instead.', wrong: true })
  }
  /** What is in a drawing goes beside what is here, and takes the place of nothing. */
  const addDrawing = async (file: File, where: { x: number; y: number }) => {
    if (!its || !api) return
    const no = (note: string) => { toast({ text: `${file.name} wasn’t added.`, note, wrong: true, stays: true }) }
    try {
      const read = its.drawingIn(await file.text())
      if (!read || read.shapes.length === 0) {
        no(read ? 'This drawing is empty.' : 'This isn’t an Excalidraw file, or it’s damaged.')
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
    if (its && api && those.length > 0) its.show(api, those, Math.max(1, view.zoom))
  }, [its, api, view.zoom])

  // A local Undo must leave with its drawing, including when a backup replaces it.
  const dismissals = useRef(new Map<() => void, { id: string; stamps: string[] }>())
  useLayoutEffect(() => {
    for (const [close, { id, stamps }] of dismissals.current) {
      const shape = [...byN.values()].find((one) => one.id === id)
      const hidden = shape && putAway(shape)
      if (!hidden || !stamps.some((stamp) => hidden.includes(stamp))) close()
    }
  }, [byN])
  const dismiss = (id: string, stamps: string[]) => {
    if (!api || !its || readOnly !== undefined) return
    const apply = (hide: boolean) => {
      its.change(api, [id], (shape) => {
        if (shape.id !== id) return {}
        const was = putAway(shape)
        const dismissed = hide ? [...new Set([...was, ...stamps])] : was.filter((stamp) => !stamps.includes(stamp))
        return { customData: { ...(shape['customData'] as object | undefined), dismissed } }
      })
    }
    apply(true)
    const active = dismissals.current
    const close = toast({ text: 'Finding dismissed.', action: { name: 'Undo', icon: 'undo', onPress: () => { apply(false) } },
      onGone: () => { active.delete(close) } })
    active.set(close, { id, stamps })
  }
  /** The panel isn't there yet, and gets the focus as soon as it is. */
  const comesToPanel = useRef(false)
  useLayoutEffect(() => {
    if (!comesToPanel.current || !panel.current) return
    comesToPanel.current = false
    panel.current.focus()
  })
  const goToPanel = () => {
    if (panel.current) panel.current.focus()
    else comesToPanel.current = true
  }
  const openCheck = (thing: CanvasThing, fromMenu = false) => {
    setChecking(thing.id)
    setSide('check')
    setHasSide(true)
    // A frame later it could take the focus from the finding that somebody is pressing by then, and
    // the press would be lost. Only a menu gives the focus back first when it closes.
    if (!fromMenu) goToPanel()
    requestAnimationFrame(() => {
      if (fromMenu) panel.current?.focus()
      showArea([byN.get(thing.n)])
    })
  }

  // ---- Notes ----

  const [paused, setPaused] = useState(false)
  const draftPlace = drafting.drafts['note place']?.text
  const held = useMemo(() => readPlace(draftPlace), [draftPlace])
  const text = drafting.drafts['note']?.text ?? ''
  const pick = drafting.drafts['note for']?.text
  const asked = pick ?? held?.who ?? null
  const recipient = props.askable.find(({ name }) => name === asked)?.name
  // The path belongs to the version we saw. On a different version only
  // the same unique name can locate a part. Keep the old draft on failure.
  let blocked = drafting.drafts['note part'] ? 'Choose a new location for this earlier note before sending it.' : undefined
  const lies: On[] = []
  for (const one of held?.on ?? []) {
    const thing = things.find(({ n }) => n === one.thing)
    if (!thing) blocked = 'This item is missing. Restore it or choose another spot.'
    if (one.preview && (thing?.screen?.html !== one.html || thing?.screen?.version !== one.preview.version)) {
      blocked = 'This screen changed. Check the latest version and choose a spot for your note.'
      lies.push(one)
      continue
    }
    if (!one.part || !thing) { lies.push(one); continue }
    const screen = shownScreens.get(thing.id)
    const part = screen && (one.part.name !== null || screen.html === one.html)
      ? previewPart(screen, one.part.path, one.part.name) : undefined
    const saved = part && screen?.originals.get(part)
    // A part visible at the note’s width may be hidden at the canvas width.
    const at = one.preview ? one.part.at : screen && part && areaOfPart(screen.doc, part.path)
    if (!screen || screen.html !== thing.screen?.html || !saved || !at) {
      blocked = 'This part can’t be identified on the current screen. Check its name or choose another spot.'
      lies.push(one)
      continue
    }
    lies.push({ ...one, html: screen.html, part: { ...saved, at } })
  }
  if (held?.marks?.some((id) => !thingsById.has(id))) blocked = 'A selected mark is missing. Restore it to include it in the pictures.'
  const place = paused || readOnly !== undefined || !held ? null : markAt({ mark: held.mark, on: lies }, byN, () => null, blocked ? 'lost' : 'sure')
  const isStrokes = place !== null && !isWhole(place) && 'strokes' in place
  const [relocating, relocate] = useState(false)
  const [missingPicture, setMissingPicture] = useState(false)
  const current = useRef(drafting)
  useLayoutEffect(() => { current.current = drafting }, [drafting])
  const sendingNote = isSending('note')
  const pin = (note: CanvasNote, mark: CanvasMark, on: On[]) => {
    const from = note.pin.canvas.spot
    const drawing = !isWhole(from.mark) && 'strokes' in from.mark
    const next = drawing && on.length === 0 ? markNow(note, byN, partOn)
      : drawing ? storedMark(from.mark, baseOf(on), baseOf(from.on)) : storedMark(mark, baseOf(on))
    const spot = { change: sync.seen(), mark: next, on }
    send('pin', { no: 'The note didn’t move.', isSeen: () => false }, () => props.onPin(note.id, from, spot), () => {
      moveNote(null)
      setIsMarking(false)
      setOpenNote(note.id)
    })
  }
  const placeNote = (mark: CanvasMark, on: Chosen | null = null, goesOn = false, change = false, anchors?: On[], marks?: string[]) => {
    if (readOnly !== undefined || sendingNote) return
    if (movingNote) {
      const next = anchors ?? onOf(mark, on)
      const previous = movingNote.pin.canvas.spot.mark
      if (next.length || (!isWhole(previous) && 'strokes' in previous)) pin(movingNote, mark, next)
      else toast({ text: 'Select an item or part to move this note.' })
      return
    }
    const continuing = goesOn && isStrokes
    if (draftPlace && !continuing && !relocating) {
      setPaused(false)
      setIsMarking(false)
      toast({ text: 'You have an unfinished note. Send it or choose Move note… first.' })
      return
    }
    const targets = continuing ? lies : anchors ?? onOf(mark, on)
    if (on && !anchors && !targets[0]?.part) {
      toast({ text: 'This part moved. Select it again before adding a note.', wrong: true })
      return
    }
    const under = things.find(({ n }) => n === targets[0]?.thing)
    const author = under?.screen?.by ?? under?.by
    const who = props.askable.find(({ name }) => name === author)?.name ?? null
    const base = baseOf(targets)
    const drawing = relocating && held && !isWhole(held.mark) && 'strokes' in held.mark ? held.mark : null
    const previous = drawing && lies.length > 0 ? baseOf(lies) ?? base : null
    if (drawing && lies.length && !previous && !base) {
      toast({ text: 'This item is missing. Restore it or choose another spot.', wrong: true })
      return
    }
    const next: NotePlace = {
      ...(held ?? { change, who, ...(marks && { marks }) }),
      mark: storedMark(drawing ?? mark, base, previous),
      on: targets,
    }
    setPointed(null)
    setPaused(false)
    setMissingPicture(false)
    relocate(false)
    drafting.write('note place', JSON.stringify(next))
    if (relocating) drafting.throwAway('note part')
    if (!goesOn) {
      setIsMarking(false)
      if (preview === null) setChosen(null)
    }
    setOpenNote(null)
  }
  const dropNote = () => {
    if (sendingNote) return
    setIsMarking(false)
    if (text !== '' || isStrokes || held?.marks) setPaused(true)
    else for (const name of ['note place', 'note part', 'note for']) drafting.throwAway(name)
  }
  const resumeNote = () => {
    setPaused(false)
    relocate(false)
    setOpenNote(null)
    if (!held || isWhole(held.mark) || !('strokes' in held.mark)) return
    setMarking('draw')
    setIsMarking(true)
  }
  const addNote = (wordsOnly = false) => {
    if (place === null || draftPlace === undefined || draftPlace === '' || text.trim() === '' || readOnly !== undefined ||
      blocked !== undefined || (asked !== null && asked !== '' && recipient === undefined)) return
    const base = baseOf(lies)
    const spot = { change: sync.seen(), mark: storedMark(place, base), on: lies }
    const about = isStrokes && base ? { box: together(base.area, areaOf(place)) } : place
    const saved = () => {
      setIsMarking(false)
      setMissingPicture(false)
      const sameText = current.current.drafts['note']?.text === text
      drafting.putAway('note', text)
      if (!sameText) return
      drafting.putAway('note place', draftPlace)
      if (pick !== undefined) drafting.putAway('note for', pick)
      if (preview === null) setSide('notes')
    }
    send('note', { no: 'Your note wasn’t added.', isKept: true }, async () => {
      let picture = null
      let plain = null
      if (!wordsOnly && !isWhole(place)) {
        try {
          const [first] = lies
          if (first?.preview) {
            const shape = byN.get(first.thing)
            const shown = shape && shownScreens.get(shape.id)
            if (!shape || !shown || shown.html !== first.html) throw new Error()
            const blob = await pictureAtWidth(shape, shown.view, props.look, first.preview.width, first.part)
            if (blob) picture = await keepPicture(blob, 'spot.png')
          } else picture = await pictureFor(place, about)
          if (!picture) throw new Error()
          if (isStrokes || held?.marks) {
            const blob = await drawSpot(about, null, held?.marks)
            if (!blob) throw new Error()
            plain = await keepPicture(blob, 'spot-plain.png')
          }
        } catch (cause) {
          setMissingPicture(true)
          throw new Error(picture ? 'The marked picture was saved, but the unmarked one wasn’t. Try again or send text only.' : 'The picture wasn’t saved. Try again or send text only.', { cause })
        }
      }
      await props.onNote({ pin: { canvas: { canvas: canvas.id, spot } }, body: text.trim(), for_who: recipient ?? null, picture, ...(plain !== null && { plain }) }, saved)
    })
  }
  /** What a mark is around, with `drawn` over it. `null`: without any mark. */
  const drawSpot = async (mark: CanvasMark, drawn: CanvasMark | null = mark, omit?: string[]): Promise<Blob | null> => {
    if (!its || !api || isWhole(mark)) return null
    const area = areaOf(mark)
    const wide: Area = 'point' in mark ? { x: area.x - 60, y: area.y - 60, w: 120, h: 120 } : area
    return its.pictureOf(api, wide, MARGIN, (on) => {
      if (drawn === null || isWhole(drawn)) return
      on.lineWidth = 3
      on.strokeStyle = 'red'
      const path = new Path2D(pathOf(drawn))
      if ('point' in drawn) path.arc(drawn.point.x, drawn.point.y, 14, 0, 2 * Math.PI)
      on.stroke(path)
    }, async (on, of) => {
      for (const { thing, shape } of places) {
        const its = shownScreens.get(thing.id)
        const { x, y, w, h } = placeOf(shape)
        if (x > of.x + of.w || y > of.y + of.h || x + w < of.x || y + h < of.y) continue
        if (!its && !thing.screen?.html) continue
        const picture = its && await drawnScreen(its.doc, w, h)
        if (!picture) throw new Error('The screen couldn’t be drawn. Reload it and try again.')
        on.drawImage(picture, x, y, w, h)
      }
    }, omit)
  }
  const pictureFor = async (mark: CanvasMark, around = mark): Promise<string | null> => {
    const blob = await drawSpot(around, mark)
    return blob && keepPicture(blob, 'spot.png')
  }
  const partOn = (n: number, path: string, name: string | null, html?: number) => {
    const its = places.find(({ thing }) => thing.n === n)
    const screen = its && shownScreens.get(its.thing.id)
    if (!screen || (name === null && html !== undefined && screen.html !== html)) return null
    const part = previewPart(screen, path, name)
    if (!part) return null
    path = part.path
    const area = areaOfPart(screen.doc, path)
    if (area || screen.parts.get(path)?.hidden !== true) return area
    // One that is hidden: at the corner of what is around it, or its frame would stand around something else.
    for (let one = partAround(screen.parts, path); one; one = partAround(screen.parts, one.path)) {
      const at = areaOfPart(screen.doc, one.path)
      if (at) return { x: at.x + at.w, y: at.y, w: 0, h: 0 }
    }
    return null
  }
  /** Where the small window of a note opens: past all of the part that it is about, so that it covers nothing of it. */
  const past = (mark: CanvasMark, [first]: readonly On[]) => {
    const spot = spotOf(mark, view)
    const shape = first?.part && byN.get(first.thing)
    const its = first?.part && partOn(first.thing, first.part.path, first.part.name, first.html)
    if (!shape || !its) return spot
    const from = placeOf(shape).x + its.x
    return { ...spot, x: Math.max(spot.x, onScreen({ x: from + its.w, y: 0 }, view).x), left: onScreen({ x: from, y: 0 }, view).x }
  }
  const shown = notes.map((note) => ({ note, mark: markNow(note, byN, partOn) }))
  const movePin = (note: CanvasNote) => {
    setOpenNote(null)
    moveNote(note)
    setIsMarking(true)
    setMarking('part')
  }
  const thread = shown.find(({ note }) => note.id === openNote)
  const isOpenNote = ({ state }: CanvasNote) => state !== 'settled'
  const whereOf = (note: CanvasNote) => whereIs(note.pin.canvas.spot.mark, note.pin.canvas.spot.on, things)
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

  const resume = useEffectEvent((id: number) => {
    goToNote(id)
    props.onResumed?.()
  })
  const found = notes.find(({ id }) => id === props.resumeNote)?.id
  useEffect(() => {
    if (!api || !found) return
    const frame = requestAnimationFrame(() => { resume(found) })
    return () => { cancelAnimationFrame(frame) }
  }, [api, found])

  const showLinked = useEffectEvent((n: number) => {
    const shape = byN.get(n)
    if (shape && api && thingsById.get(shape.id)?.screen?.html) {
      showArea([shape])
      api.updateScene({ appState: { selectedElementIds: { [shape.id]: true } } })
    } else toast({ text: 'This screen isn’t on the canvas anymore.', wrong: true })
    props.onShowScreen?.()
  })
  const linked = props.showScreen
  useEffect(() => {
    if (isThere && linked) showLinked(linked)
  }, [isThere, linked])

  // ---- Talking, and beginning ----

  const lastTalk = notes.findLast(({ pin }) => isWhole(pin.canvas.spot.mark))
  const talksTo = [drafting.drafts['talk for']?.text, lastTalk?.for_who, lastTalk?.author, props.waiting[0], props.askable[0]?.name]
    .find((name) => props.askable.some((one) => one.name === name)) ?? null
  /** What is selected and the server has: a message can be about that. */
  const selection = useMemo(() => {
    const ids = new Set(view.selected.split('\n'))
    return things.filter((thing) => ids.has(thing.id) && boxOf(thing) === undefined && byN.has(thing.n))
  }, [things, byN, view.selected])
  // Removing the subject of a message does not change the selection an agent sees.
  const subject = chosenPart ? JSON.stringify([chosenPart.id, [chosenPart.path, ...also].sort()]) : view.selected
  if (leftOut !== '' && leftOut !== subject) setLeftOut('')
  const selected = subject === leftOut ? [] : selection.slice(0, 8)
  const [firstSelected] = selected
  const pickedParts: On[] = chosenScreen ? selectedParts.map(({ n, part }) => {
    const at = areaOfPart(chosenScreen.doc, part.path) ?? part.at
    // A preview can reorder the parts. Agents only have the saved version and its paths.
    const saved = chosenScreen.originals.get(part)
    return saved ? { thing: n, within: ALL, html: chosenScreen.html, part: { ...saved, at } } : { thing: n, within: ALL }
  }) : []
  const otherThings = selection.filter(({ n }) => n !== chosenPart?.n).map(({ n }) => ({ thing: n, within: ALL }))
  usePointing(readOnly === undefined ? props.onPoint : undefined, [...pickedParts, ...otherThings])
  // Only a note is limited to eight anchors. Its box still surrounds every selected part.
  const anchors = chosenPart && pickedParts.length > 8 ? [{ thing: chosenPart.n, within: ALL }] : pickedParts
  const about = subject === leftOut ? null : selectedParts.length > 1 ? counted(selectedParts.length, 'part') : chosenPart ? chosenPart.name : !firstSelected ? null : selected.length > 1 ? counted(selected.length, 'thing') : titled(firstSelected, inside.get(firstSelected.id))
  const writeTo = (who: string, body: string, mark: CanvasMark = 'whole', on: CanvasNote['pin']['canvas']['spot']['on'] = []) => async () => {
    const picture = await pictureFor(mark).catch(() => null) // As with a note: the words count.
    await props.onNote({ pin: { canvas: { canvas: canvas.id, spot: { change: sync.seen(), mark, on } } }, body, for_who: who, picture })
  }
  const aMessage = { no: 'Your message wasn’t sent.', isSeen: () => shows.current.talk, isKept: true }
  const talk = (text: string) => {
    if (talksTo === null || readOnly !== undefined) return
    const goesOn = goesOnIn(notes, talksTo)
    const areas = about === null ? [] : chosenPart ? selectedParts.map((p) => p.area) : selected.flatMap(({ n }) => { const shape = byN.get(n); return shape ? [placeOf(shape)] : [] })
    const what = areas.length > 0
      ? writeTo(talksTo, text.trim(), { box: around(areas) }, chosenPart ? anchors : selected.map(({ n }) => ({ thing: n, within: ALL })))
      : goesOn ? async () => { await props.onAnswer(goesOn.id, text.trim()) }
      : writeTo(talksTo, text.trim())
    send('talk', aMessage, what, () => { drafting.putAway('talk', text) })
  }
  /** From the card of an empty canvas, and from the dialog. */
  const askScreens = (text: string, who: string[], { w, h }: ScreenSize, of: On | null = null) => {
    if (who.length === 0 || readOnly !== undefined) return
    const key = of ? 'ask' : 'talk'
    const typed = drafting.drafts[key]?.text ?? text
    send(key, { no: 'The request wasn’t sent.', isSeen: () => asks !== null || shows.current.talk, isKept: true }, async () => {
      await sync.saved()
      setAwaited((await props.onAskScreens({ text, who, size: [Math.round(w), Math.round(h)], of })).things)
    }, () => {
      if (asks && current.current.drafts[key]?.text !== typed) return
      drafting.putAway(key, typed)
      if (key === 'talk') setSide('talk')
      setAsks(null)
    })
  }
  const showAll = useEffectEvent(() => { if (its && api) its.show(api) })
  useEffect(() => {
    if (!awaited?.every((n) => byN.has(n))) return undefined
    const frame = requestAnimationFrame(() => {
      showAll()
      setAwaited(null)
    })
    return () => { cancelAnimationFrame(frame) }
  }, [awaited, byN])
  // ---- Touching up a picture ----

  // Only once the drawing isn't `inert` anymore. Without the focus on it, Backspace would be "one page back".
  const wasTouching = useRef(false)
  const comesBack = useEffectEvent(focusDrawing)
  useEffect(() => {
    if (touching === null && wasTouching.current) comesBack()
    wasTouching.current = touching !== null
  }, [touching])

  /** The one picture that is selected. */
  const [picture] = view.selected === '' || view.selected.includes('\n') || readOnly !== undefined ? [] : things.filter(({ id, n }) => id === view.selected && byN.get(n)?.type === 'image')
  const touch = (id: string) => {
    api?.updateScene({ appState: { croppingElementId: null } })
    const shape = [...byN.values()].find((one) => one.id === id)
    if (shape) setTouching({ ...shape })
  }
  const saveTouched = async (shape: Shape, { picture: blob, before, size, touched: now }: Result, asCopy: boolean) => {
    if (!its || !api) throw new Error('The canvas didn’t load. Reload the window and try again.')
    const [sha, { type, data }] = await Promise.all([keepPicture(blob, 'picture'), dataOf(blob)])
    await sync.saved()
    // As it lies there now: somebody can have moved it meanwhile.
    const there = (api.getSceneElements() as unknown as readonly Shape[]).find(({ id }) => id === shape.id)
    if (!there && !asCopy) throw new Error('This picture was removed from the canvas. Choose “Save as a copy” to keep your changes.')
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
    if (asCopy) {
      its.draw(api, [{ type: 'image', status: 'saved', ...next, x: at.x + at.w + 24, y: at.y }])
      await sync.saved()
    } else {
      // Its middle stays where it was.
      await sync.replacePicture({ ...old, ...next, x: at.x + (at.w - w) / 2, y: at.y + (at.h - h) / 2 }, String(shape['fileId']))
    }
  }

  // ---- Saving and sending ----

  const screens = {
    things, look: props.look,
    getScreen: (thing: CanvasThing, { toSave = false } = {}) => {
      if (toSave) return props.getScreen(thing.n, { toSave })
      const shown = shownScreens.get(thing.id)
      return shown && shown.html === thing.screen?.html ? Promise.resolve(shown.view) : props.getScreen(thing.n)
    },
  }
  // The drawing and its pictures go away with the editor. Keep them for Save a copy in Trash.
  const keepCopy = useEffectEvent(() => {
    if (!its || !api || !sync.state().unsaved) return
    const shapes = api.getSceneElements()
    const files = api.getFiles()
    const name = `${fileNameOf(canvas.title, 'Canvas')}.excalidraw`
    props.onCopy(async () => {
      const { picture } = await its.fileOf(shapes, null, files, { as: 'excalidraw', scale: 1, hasGround: true }, screens)
      return props.onSaveFile(await keepPicture(picture, name), name)
    })
  })
  const keepPosition = useEffectEvent(() => {
    if (!isThere || !api || !places.length) return
    const { scrollX, scrollY, zoom } = api.getAppState()
    const screen = places.find(({ thing }) => thing.id === (chosen?.id ?? view.selected))?.thing.id
    props.onLeave?.({ scrollX, scrollY, zoom, ...(screen && { screen }), ...(reviewed && { reviewed }) })
  })
  // Excalidraw is gone by the time an effect ends. What was typed in the last second is still there now.
  useLayoutEffect(() => {
    // The Mac asks the store before React gets a chance to unmount.
    const active = dismissals.current
    window.addEventListener('nonlinear:leaving', sync.flush, true)
    return () => {
      window.removeEventListener('nonlinear:leaving', sync.flush, true)
      keepPosition()
      for (const close of active.keys()) close()
      if (board.current) sync.close(board.current)
      board.current = null
      keepCopy()
    }
  }, [sync])
  /** The shapes as they are now, also what isn't saved yet. */
  const draw = async (part: Part, how: HowToSave = { as: 'png', scale: 1, hasGround: true }) => {
    if (!its || !api) throw new Error('The canvas didn’t load. Reload the window and try again.')
    return its.fileOf(api.getSceneElements(), part.ids, api.getFiles(), how, screens)
  }
  const save = async (part: Part, how: HowToSave) => {
    const file = `${fileNameOf(part.ids === null ? canvas.title : part.name, 'Canvas')}.${how.as}`
    return props.onSaveFile(await keepPicture((await draw(part, how)).picture, file), file)
  }
  const parts = taking && taking.what !== 'links' ? partsOf(things.filter((thing) => boxOf(thing) === undefined && byN.has(thing.n)), selection, inside) : null
  const [wholeCanvas] = parts ?? []
  const partFrom = parts && (parts.find(({ ids }) => ids?.length === 1 && ids[0] === taking?.from) ?? wholeCanvas)
  /** To an agent it goes as a note, which it hears of in whatever program it works. */
  const agents: readonly Destination[] = props.askable
    .filter(({ name }) => name.toLowerCase().includes(findPlace.trim().toLowerCase()))
    .map(({ name, says }) => ({
      id: `agent ${name}`, name, note: says, icon: <Face who={name} people={people} size={20} />, group: 'Agents', linked: null,
      send: async ({ part, getPicture: picture, text }) => {
        const on = part.ids === null ? [] : things.filter((thing) => part.ids?.includes(thing.id) === true)
        const areas = on.flatMap(({ n }) => { const shape = byN.get(n); return shape ? [placeOf(shape)] : [] })
        const spot = { change: sync.seen(), mark: areas.length === 0 ? 'whole' as const : { box: around(areas) }, on: on.slice(0, 8).map(({ n }) => ({ thing: n, within: { x: 0, y: 0, w: 1, h: 1 } })) }
        const { sha, words } = await picture()
        await props.onNote({ pin: { canvas: { canvas: canvas.id, spot } }, body: [text || `Please look at ${part.name}.`, words].filter(Boolean).join('\n\n'), for_who: name, picture: sha })
      },
    }))
  const addScreen = ({ name, w, h }: ScreenSize) => {
    if (!its || !api || readOnly !== undefined) return
    // Also what was drawn a moment ago, and isn't saved yet.
    const there = api.getSceneElements() as unknown as readonly Shape[]
    const { x, y } = middle()
    const all = around(there.map(placeOf))
    const at = there.length === 0
      ? { x: x - w / 2, y: y - h / 2 }
      : { x: all.x + all.w + 80, y: all.y }
    // A name is there once on a canvas.
    const names = new Set([...things.map((thing) => thing.name), ...there.map(({ name: its }) => (typeof its === 'string' ? its : ''))].map(nameKey))
    const free = freeName(name, names)
    choose('selection')
    its.addScreen(api, free, { ...at, w, h })
    its.show(api)
  }
  const addIssue = ({ id, title }: Begins) => {
    if (!its || !api || readOnly !== undefined) return
    const { x, y } = middle()
    its.draw(api, [{ type: 'rectangle', x: x - 160, y: y - 50, width: 320, height: 100, roundness: { type: 3 }, label: { text: `${id}\n${title}`, fontSize: 18 } }])
  }
  const room = () => { const box = ground.current?.getBoundingClientRect(); return { w: box?.width ?? 800, h: box?.height ?? 600 } }

  /** The part around the one that is chosen. */
  const wider = chosen && partAround(shownScreens.get(chosen.id)?.parts ?? new Map<string, ScreenPart>(), chosen.path)
  const selectParent = () => { if (chosen && wider) setChosen({ id: chosen.id, path: wider.path }) }

  // ---- Keys ----

  /** While the drawing has the focus, single letters are its tools. What Excalidraw would do with these
      isn't there on a canvas, or belongs to the window: ⌘K is the command menu, and not a link. */
  const heldBack = useEffectEvent((event: globalThis.KeyboardEvent) => {
    const inText = event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement
    const { key, metaKey, shiftKey } = event
    const isCommand = metaKey && (['k', '/', 'f', 'o', 's', 'Backspace', 'Delete'].includes(key) || (shiftKey && ['p', 'e'].includes(key.toLowerCase())))
    const isLetter = !inText && !metaKey && !event.ctrlKey && !event.altKey
    if (chosenPart && !inText && !metaKey && !event.ctrlKey) {
      const does = key === 'Enter' || key === 'ContextMenu' || (shiftKey && key === 'F10') ? () => { setHasPartMenu(true) }
        : key === 'Escape' ? () => { if (hasPartMenu) setHasPartMenu(false); else setChosen(null) }
        : event.altKey && key === 'ArrowUp' ? selectParent
        : key === 'n' && isLetter && readOnly === undefined ? () => { placeNote({ box: chosenPart.area }, chosen) }
        : undefined
      if (does) {
        event.preventDefault()
        event.stopPropagation()
        does()
        return
      }
    }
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
      goToPanel()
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
  const pictureName = touchedThing ? nameOf(touchedThing).name : 'Picture'
  const backToMore = () => more.current?.querySelector('button')
  const canDraw = readOnly === undefined
  const isBare = isThere && byN.size === 0 && view.tool === 'selection' && !isMarking && canDraw
  const openCount = notes.filter(isOpenNote).length
  /** The one that is chosen, or else the newest: what alternatives would be alternatives to. */
  const lastScreen = (chosen && thingsById.get(chosen.id)) ?? selection.find(({ screen }) => typeof screen?.html === 'number') ?? things.findLast(({ screen }) => typeof screen?.html === 'number')
  const asksFor = isBare ? notes.findLast((note) => isOpenNote(note) && isWhole(note.pin.canvas.spot.mark)) : undefined
  const isBeginning = isBare && !asksFor && !place
  const [wasBeginning, setWasBeginning] = useState(false)
  if (isBeginning !== wasBeginning) {
    setWasBeginning(isBeginning)
    // Somebody drew before the words were sent. They go on in "Talk", so it has to be in sight.
    if (!isBeginning && byN.size > 0 && (drafting.drafts['talk']?.text ?? '').trim() !== '') {
      setSide('talk')
      setHasSide(true)
    }
  }
  const pointedThing = pointed === null ? undefined : thingsById.get(pointed)
  const pointedPart = pointed === null ? null : partAtKey(pointed)
  const part = pointedPart ? partNow(pointedPart) : pointedThing ? partOf(pointedThing, [...byN.values()], inside) : null
  const pickedShape = canvas.picked ? byN.get(canvas.picked.thing) : undefined
  // Another window can have made the issue. After an Undo this doesn’t open by itself.
  if (building && canvas.picked_issue !== null) setBuilding(null)
  /** The picture of a design as it was picked, whatever the canvas shows by now. Every issue gets this one. */
  const drawPick = (design: CanvasPick) => pictureOfPick(design, {
    getScreen: props.getScreen, getCanvas: props.getCanvas,
    drawScreen: async (view, { size: [width, height], dark, look }) => {
      const shape = { id: '', x: 0, y: 0, width, height, customData: { dark } } as unknown as Shape
      return fromData((await pictureOfScreen(shape, view, look ?? null, 2)).dataURL)
    },
    drawThings: async (all, id) => {
      if (!its) throw new Error('The canvas didn’t load.')
      const from = { things: all, look: design.kept?.look ?? null, getScreen: ({ n, screen }: CanvasThing) => props.getScreen(n, { ...(screen && { version: screen.version }) }) }
      return (await its.pictureOfThings(from, [id], async (sha) => dataOf(await getPicture(sha)), { scale: 2 })).picture
    },
  })
  /** What goes along with "Build this": exactly what was picked. What can’t be made is said, and the issue can do without. */
  const drawBuild = async (design: CanvasPick): Promise<Drawn> => {
    const { kept } = design
    const [files, missing]: [Drawn['files'][number][], string[]] = [[], []]
    const name = `${fileNameOf(design.name, 'design')}${kept?.version === undefined ? '' : ` version ${String(kept.version)}`}`
    if (kept?.version !== undefined) {
      try {
        const { html } = await props.getScreen(design.thing, { version: kept.version, toSave: true })
        files.push({ says: 'Screen HTML', name: `${name}.html`, file: standalone(html, kept.look ?? null, kept.dark) })
      } catch (wrong) {
        missing.push(`Couldn’t attach the HTML. ${wrong instanceof Error ? wrong.message : String(wrong)} An agent can read it on the canvas.`)
      }
    }
    const made = await drawPick(design)
    const picture = 'picture' in made ? made.picture : null
    if (picture) files.push({ says: 'Picture', name: `${name}.png`, file: picture })
    if ('why' in made) missing.push(`Couldn’t create the picture. ${made.why}`)
    if (kept?.look) files.push({ says: 'Project look', name: 'project-look.css', file: new Blob([`/* Light */\n${cssOf(kept.look, false)}\n/* Dark */\n@media (prefers-color-scheme: dark){${cssOf(kept.look, true)}}\n`], { type: 'text/css' }) })
    return { files, picture, missing }
  }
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
      Object.assign(data, { elements: fine.map((one) => {
        const screen: unknown = one.customData?.['screen']
        const customData = one.type === 'frame' && screen ? { screen, dark: one.customData?.['dark'] === true } : noted(one.customData)
        return { ...one, link: null, customData }
      }) })
      // Of a picture that comes with it only a smaller copy is there, so it is kept as it is.
      for (const { id, dataURL } of Object.values(data.files ?? {})) keepUnder(id, dataURL)
    }
    return true
  }
  /** Excalidraw takes something only while its drawing has the focus and lies right below the pointer. On an empty
      canvas the cards lie there, and ⌘V would do nothing, without a word. */
  const paneActive = usePaneActive()
  const lets = useEffectEvent(() => {
    if (!paneActive) return
    const [on, active] = [ground.current, document.activeElement]
    if (!on || !canDraw || !isThere || (active !== document.body && !on.contains(active)) || active?.matches('input, textarea, [contenteditable]') === true) return
    focusDrawing()
    on.dataset['pastes'] = ''
    setTimeout(() => { delete on.dataset['pastes'] })
    if (on.matches(':hover')) return
    const { left, top, width, height } = on.getBoundingClientRect()
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: left + width / 2, clientY: top + height / 2, bubbles: true }))
  })
  useEffect(() => {
    const hear = () => { lets() }
    window.addEventListener('paste', hear, true)
    return () => { window.removeEventListener('paste', hear, true) }
  }, [])
  const paste = useRef(pasteNow)
  const noPick = (thing: CanvasThing) => whyNoPick(thing, shownScreens.get(thing.id), broken.has(thing.id), hand.draft?.thing === thing.n)
  const clearNow = () => { send('pick', { no: 'Couldn’t clear the design choice.', isSeen: () => false, isKept: true }, () => onPick(null)) }
  const notePartNow = (part: Chosen) => {
    const its = partNow(part)
    if (its) placeNote({ box: its.area }, part)
  }
  /** The list below isn't made anew for it. */
  const clearPick = useRef(clearNow)
  const beginPick = useRef<(thing: CanvasThing) => void>(() => undefined)
  const editedScreen = hand.draft?.thing
  const notePart = useRef(notePartNow)
  const noteAt = useRef(placeNote)
  const openFromList = useRef(goToNote)
  useLayoutEffect(() => {
    paste.current = pasteNow
    clearPick.current = clearNow
    notePart.current = notePartNow
    noteAt.current = placeNote
    openFromList.current = goToNote
    shows.current = { talk: isBeginning || (hasSide && side === 'talk'), note: place ? null : openNote }
  })

  // Pins move on every drag frame. The list only needs the shapes at the time of a press.
  const list = useMemo(() => {
    if (!its || !api) return null
    const shapeOf = (id: string) => (api.getSceneElements() as unknown as readonly Shape[]).find((one) => one.id === id)
    return (
      <Things
        onOpenNote={(id) => { openFromList.current(id) }}
        things={things}
        notes={notes}
        people={people}
        off={readOnly}
        offline={readOnly ?? off}
        picked={canvas.picked}
        hasChanged={canvas.picked_now?.changed === true && !acknowledged}
        onPoint={(id) => {
          setPointed(id)
          const shape = id === null ? undefined : shapeOf(partAtKey(id)?.id ?? id)
          const box = ground.current?.getBoundingClientRect()
          if (!shape || !box) return
          const { scrollX, scrollY, zoom } = api.getAppState()
          const { x, y, w, h } = placeOf(shape)
          const [left, top] = [(x + scrollX) * zoom.value, (y + scrollY) * zoom.value]
          if (left > box.width || top > box.height || left + w * zoom.value < 0 || top + h * zoom.value < 0) showArea([shape])
        }}
        onPick={(thing) => { if (thing) beginPick.current(thing); else clearPick.current() }}
        onBuild={canvas.picked_issue === null ? () => { setBuilding(canvas.picked) } : undefined}
        noPick={(thing) => whyNoPick(thing, shownScreens.get(thing.id), broken.has(thing.id), editedScreen === thing.n)}
        onShow={(id) => { showArea([shapeOf(id)]) }}
        screens={shownScreens}
        selected={new Set(chosen ? [chosen.path, ...also].map((path) => partKey({ id: chosen.id, path })) : [])}
        onPart={(part, several) => {
          if (several) pickPart(part, true)
          else openPart(part)
        }}
        onNotePart={(part) => { notePart.current(part) }}
        onNote={(thing, area = ALL) => {
          const shape = shapeOf(thing.id)
          if (!shape) return
          const { x, y, w, h } = placeOf(shape)
          noteAt.current({ box: { x: x + area.x * w, y: y + area.y * h, w: area.w * w, h: area.h * h } }, null, false, false, [{ thing: thing.n, within: area }])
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
  }, [api, its, things, notes, people, readOnly, off, canvas.picked, canvas.picked_issue, canvas.picked_now, acknowledged, showArea, sync, middle, shownScreens, broken, editedScreen, chosen, also, pickPart, openPart])

  /** What stands there now. Another version by an agent can come while the question is open, and isn't picked then. */
  const startPick = (thing: CanvasThing, as?: ToPick, made = 0) => {
    const not = as ? undefined : noPick(thing)
    if (not !== undefined) { toast({ text: not, wrong: true }); return }
    const shape = byN.get(thing.n)
    const { size, dark } = standsAs((shape ?? thing.body) as object) ?? { size: [0, 0] as [number, number], dark: false }
    const version = thing.screen?.html ? thing.screen.version : undefined
    const savedAs = async () => Math.max(made, await sync.savedAs())
    const change = savedAs()
    change.catch(() => undefined) // It is tried again, and said, when somebody confirms.
    setPicking({ thing, change, savedAs, as: as ?? {
      ...(version !== undefined && { version }), size, dark, ...(version !== undefined && props.look && { look: props.look }),
    } })
  }
  /** Beside what was picked, if it changed since. Else beside the version before, one that was undone, or another idea. */
  const compareScreen = (thing: CanvasThing) => {
    const { picked, picked_now: now } = canvas
    const version = thing.screen?.version ?? 1
    const to = { thing: thing.n, version }
    if (picked?.thing === thing.n && picked.kept?.version && now?.changed) {
      setComparing({ what: 'screens', from: { thing: thing.n, version: picked.kept.version, asPicked: true }, to })
      return
    }
    const versions = shownScreens.get(thing.id)?.view.versions ?? []
    const before = versions.findLast((one) => one.version < version) ?? versions.findLast((one) => one.version !== version)
    const other = designs.find((one) => one.n !== thing.n && one.screen?.html)
    if (before) setComparing({ what: 'screens', from: { thing: thing.n, version: before.version }, to })
    else if (other?.screen) setComparing({ what: 'screens', from: to, to: { thing: other.n, version: other.screen.version } })
    else toast({ text: 'There’s no other version or design to compare with this screen.', wrong: true })
  }
  /** Exactly what one change did, whatever came after it. A new version of a screen shows its parts. */
  const compareChange = (change: CanvasChange, said?: Said) => {
    Promise.all([props.getCanvas(change.n - 1), props.getCanvas(change.n)]).then(
      ([before, after]) => { setComparing(shownChange(change, before, after, said)) },
      // It asks again there, and says what went wrong.
      () => { setComparing({ what: 'canvas', from: change.n - 1, to: change.n, only: change.things, said }) },
    )
  }
  const showing = preview?.trail?.at(-1) ?? preview?.start
  const previewed = things.find(({ n }) => n === showing)
  const previewOff = hand.draft ? 'Finish your hand edits first.' : undefined
  const openPreview = (thing: CanvasThing, play: boolean, fromMore = false) => {
    setPreview({ start: thing.n, trail: play ? [thing.n] : null, fromMore })
  }
  const boxOn = (shape: Shape, on: On) => {
    const area = placeOf(shape)
    const at = on.part?.at
    return at ? { ...at, x: area.x + at.x, y: area.y + at.y } : {
      x: area.x + on.within.x * area.w, y: area.y + on.within.y * area.h, w: on.within.w * area.w, h: on.within.h * area.h,
    }
  }
  const noteForm = place && (
    <NewNoteForm
      where={whereIs(place, lies, things)}
      asks={held?.change ? 'What should change?' : 'What do you think?'}
      isDrawn={isStrokes || !!held?.marks}
      preview={held?.marks && <BeforeNow key={draftPlace} sha="plain" getPicture={async () => {
        const blob = await drawSpot(place, null, held.marks)
        if (!blob) throw new Error('The plain picture couldn’t be drawn.')
        return blob
      }} drawNow={() => drawSpot(place)} labels={['Plain', 'Marked']} />}
      goesOn={isMarking}
      text={text}
      onWrite={(to) => { drafting.write('note', to) }}
      asked={asked}
      askable={props.askable}
      people={people}
      onAsk={(name) => { drafting.write('note for', name, undefined, 'choice') }}
      onAdd={() => { addNote() }}
      onWords={missingPicture ? () => { addNote(true) } : undefined}
      onMove={() => { setPreview(null); relocate(true); setPaused(true); setMarking('part'); setIsMarking(true) }}
      blocked={blocked ?? (asked && !recipient ? 'This recipient isn’t available. Choose another one.' : undefined)}
      onCancel={dropNote}
      isSending={isSending('note')}
      problem={problemOf('note')}
      off={readOnly ?? off}
    />
  )
  useLayoutEffect(() => { beginPick.current = startPick })
  return (
    <div className="canvas-window">
    <div ref={page} inert={preview !== null || comparing !== null} className="canvas-screen" onKeyDown={onPageKey} onPointerDownCapture={(event) => {
      // The drawing can prevent the usual focus change on a pointer press.
      if (writing && event.target instanceof Element && !event.target.closest('.canvas-writing')) {
        event.currentTarget.querySelector<HTMLInputElement>('.canvas-writing input')?.blur()
      }
    }} onKeyDownCapture={(event) => {
      if (savingHand) return
      if (hand.draft === null || (pending !== null && pending !== undefined) || touching !== null ||
        !(event.target instanceof Element) || !event.currentTarget.contains(event.target) || event.target.closest(WRITING) !== null) return
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        event.stopPropagation()
        travel(hand.draft.at + (event.shiftKey ? 1 : -1))
      }
    }}>
      <span className="unseen" role="status"><Words>{selectedParts.length > 1 ? `${String(selectedParts.length)} parts selected, ${selectedParts.map((p) => p.part.name ?? p.name).join(', ')}` : chosenPart?.name ?? ''}</Words></span>
      <span className="unseen" role="status"><Words>{said}</Words></span>
      <div className="pane-lost">
        <YouWereWriting {...drafting} gone={(name, { text }) => {
          if (name.startsWith('hand ') && name === hand.key && (hand.unreadable || (hand.draft && !things.some((thing) => thing.n === hand.draft?.thing)))) return 'on a screen that couldn’t be opened'
          // Before each picked design had a title of its own, this didn't say which one it was for.
          if (name === 'issue pick') return 'in the title of an issue for a picked design'
          // Older drafts only have a path. Never put their words in a part by position.
          return name.startsWith('part ') ? 'in a label on an earlier screen' : lostPlace(name, text, { things, canvas, isOpen: building !== null || isMaking || filing > 0 })
        }} />
      </div>
      <PageHead actions title={<CanvasTitle title={props.title} isOpen={isNaming} onOpen={setIsNaming} off={readOnly} />} {...(!compact && props.parent && { behind: props.parent })}>
        {paused && canDraw && draftPlace && <Button size="small" onPress={resumeNote}>Resume note</Button>}
        {canDraw && !hand.draft && hand.others.length > 0 && <Menu label="Screen drafts" button={<Button>Resume edits…</Button>}>
          {hand.others.map((one, i) => <MenuItem key={one.key} id={one.key} onAction={() => { setChosen(null); hand.resume(one.key); showArea([byN.get(one.thing)]) }}>{`Draft ${String(i + 1)} · Screen #${String(one.thing)}, version ${String(one.version)}`}</MenuItem>)}
        </Menu>}
        {hand.draft && canDraw && !touching && <>
          <span className="canvas-saved canvas-hand-save" role="status">{`${counted(hand.draft.at, 'change')} · Version not yet saved`}</span>
          <IconButton icon="undo" label="Undo screen edit" again size={28} isDisabled={!hand.draft.at || savingHand || !!pending} onPress={() => { if (hand.draft) travel(hand.draft.at - 1) }} />
          <IconButton icon="redo" label="Redo screen edit" again size={28} isDisabled={hand.draft.at === hand.draft.steps.length || savingHand || !!pending} onPress={() => { if (hand.draft) travel(hand.draft.at + 1) }} />
          <Button size="small" aria-pressed={hand.before} isDisabled={!!pending} onPress={() => { setChosen(null); hand.compare(!hand.before) }}>{hand.before ? 'Show changes' : 'Show original'}</Button>
          {hand.draft.at === 0 && !pending ? <Button size="small" onPress={hand.saved}>Finish</Button> :
            <Button size="small" look="primary" isPending={savingHand} off={off ?? busy} isDisabled={!!pending} onPress={saveHand}>Save</Button>}
        </>}
        {(!hand.draft || unsaved > 0) && <span className="canvas-saved" role="status" data-waits={unsaved > 0 || undefined}>
          {saving.refused !== null ? 'Not saved' : unsaved === 0 ? 'Saved' : off === undefined ? 'Saving…' : `${counted(unsaved, 'change')} not saved yet`}
        </span>}
        {canvas.picked?.kept && canvas.picked_now?.changed === true && (canvas.picked_now.gone || canvas.picked.kept.version === undefined) && <Button size="small" icon="beside" off={previewOff} onPress={() => {
          if (!canvas.picked?.kept) return
          const { thing, kept: { version, change } } = canvas.picked
          // The canvas of that day can show another version than the one that was picked.
          const side = { thing, version: version ?? 0, asPicked: true }
          setComparing(version !== undefined ? { what: 'screens', from: side, to: side, isAlone: true } : { what: 'canvas', from: change, to: null })
        }}>{canvas.picked_now.gone ? 'Your chosen design was removed from the canvas' : 'Changed since you picked it'}</Button>}
        <WhoIsHere waiting={props.waiting} last={lastOther} people={people} />
        {/* A picture that is touched up covers all that these are about. */}
        {touching === null && (
          <>
            {!compact && <span ref={maker} className="canvas-into-button"><Button icon="mine" off={readOnly ?? off} onPress={() => { setIsMaking(true) }}>Turn into issues…</Button></span>}
            <span ref={more} className="canvas-into-button">
              <Menu label="More about this canvas" width={250} button={<IconButton data-action-button icon="more" label="More" />}>
                {compact && props.parent && <MenuItem href={props.parent.href}>{props.parent.name}</MenuItem>}
                {compact && <MenuItem icon="mine" off={readOnly ?? off} onAction={() => { setIsMaking(true) }}>Turn into issues…</MenuItem>}
                {lastScreen && <PreviewLines onCheck={openCheck} canvas={canvas.id} thing={lastScreen} previewOff={previewOff} onPreview={openPreview} fromMore />}
                {designs.length > 1 && <MenuItem icon="beside" off={readOnly ?? off ?? previewOff} onAction={() => {
                  if (api && its) { its.tidy(api, new Set(designs.map(({ id }) => id))); its.show(api) }
                }}>Tidy up in rows</MenuItem>}
                {canvas.picked && canvas.picked_issue === null && <MenuItem icon="mine" off={readOnly ?? off} onAction={() => { setBuilding(canvas.picked) }}>Build this…</MenuItem>}
                {selection.length > 0 && selection.every((one) => !one.screen) && <MenuItem icon="comment" off={readOnly} onAction={() => {
                  const marks = selection.map((one) => one.id)
                  const mark = { box: around(selection.flatMap(({ n }) => { const shape = byN.get(n); return shape ? [placeOf(shape)] : [] })) }
                  const on = onOf(mark, null).filter((one) => !selection.some(({ n }) => n === one.thing))
                  placeNote(mark, null, false, false, on, marks)
                }}>Add a note to these marks…</MenuItem>}
                <CanvasLines canvas={canvas} act={openPanel} readOnly={readOnly} off={readOnly ?? off} links={props.links.length} hasProject={props.project !== undefined} onTrash={props.onTrash} />
              </Menu>
            </span>
            <IconButton icon="beside" label={hasSide ? 'Hide the side panel' : 'Show the side panel'} aria-expanded={hasSide} onPress={() => { setHasSide(!hasSide); setPointed(null) }} />
          </>
        )}
      </PageHead>
      {hand.draft && things.find((thing) => thing.n === hand.draft?.thing)?.screen?.html !== hand.draft.html && <p role="status">{`The screen changed while you were editing version ${String(hand.draft.version)}. When you save, Nonlinear combines the changes if it can. Otherwise, it keeps both versions.`}</p>}
      {movingNote && <div className="canvas-small-row" role="status">Select a part, or press N on a row in Things.<Button onPress={() => { choose('selection') }}>Cancel</Button></div>}
      {pending && !writing && hand.draft && <div className="canvas-small-row"><Words>{`Unfinished text for ${pending.name} · ${typed}`}</Words>
        <Button off={busy} onPress={() => {
          const screen = [...shownScreens.values()].find((one) => hand.draft && sameScreen(hand.draft, one))
          if (screen) hand.step(screen, [pending])
        }}>Keep text</Button>
        <Button off={busy} onPress={() => { if (hand.draft) hand.go(hand.draft.at) }}>Cancel text edit</Button>
      </div>}
      <Problem>{problemOf('hand')}</Problem>
      {hand.draft && ['only_here', 'refused'].includes(drafting.states?.[hand.key]?.state ?? '') && <p role="alert">Your edits are saved only in this window. Keep it open until Nonlinear confirms they’re saved.</p>}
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
            const under = partHere(at(event))
            if (files[0] && files.length === 1 && !files[0].name.toLowerCase().endsWith('.html') && element?.localName === 'img' && chosen && under?.id === chosen.id && under.path === chosen.path) {
              changePicture(Promise.resolve(files[0]))
              return
            }
            if (files.length > 0) addPictures(files, at(event)).catch(() => undefined) // Each picture says by itself what went wrong.
          }}
          onDragOverCapture={(event: DragEvent) => { event.preventDefault() }}
          onDoubleClickCapture={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || !(event.target instanceof Element) || !event.target.closest('.canvas-drawing')) return
            if (view.tool === 'selection') {
              const under = partHere(at(event))
              if (under?.path !== undefined) {
                event.preventDefault()
                event.stopPropagation()
                if (noText) toast({ text: noText, wrong: true })
                else { setChosen({ id: under.id, path: under.path }); setWriting(true) }
                return
              }
            }
            // Excalidraw would crop it with handles of its own.
            if (!picture) return
            event.preventDefault()
            event.stopPropagation()
            touch(picture.id)
          }}
        >
          {checks}
          {isThere && <Screens draft={hand.shown} places={places} view={view} look={props.look} turn={(id) => `${String(tries.get(id) ?? 0)} ${String(off === undefined)}`} getScreen={props.getScreen} onShown={onShown} />}
          <div
            className="canvas-drawing"
            aria-label="Drawing area"
            role="application"
            data-hidden={!isThere || undefined}
            onKeyDown={(event) => {
              // Its letters are no shortcuts of the window.
              if (event.key !== 'F6' && event.key !== 'Tab') event.stopPropagation()
            }}
            // Excalidraw gets all of this too. A press without a drag chooses the part of a screen below it.
            onPointerMoveCapture={(event) => {
              if (view.tool !== 'selection' || event.buttons !== 0 || shownScreens.size === 0) return
              const under = partHere(at(event))
              const line = under?.path === undefined ? null : partKey({ id: under.id, path: under.path })
              if (line !== pointed && (line !== null || pointedPart)) setPointed(line)
            }}
            onPointerLeave={() => { if (pointedPart) setPointed(null) }}
            onContextMenuCapture={(event) => {
              if (view.tool !== 'selection' || !(event.target instanceof HTMLCanvasElement)) return
              const under = partHere(at(event))
              if (under?.path === undefined) return
              event.preventDefault()
              event.stopPropagation()
              openPart({ id: under.id, path: under.path })
            }}
            onPointerDownCapture={(event) => {
              pressed.current = null
              if (view.tool !== 'selection' || !shownScreens.size || event.metaKey) return
              if (event.button === 2 || event.ctrlKey) {
                if (event.target instanceof HTMLCanvasElement && partHere(at(event))?.path !== undefined) event.stopPropagation()
              } else if (event.button === 0) pressed.current = { x: event.clientX, y: event.clientY }
            }}
            onPointerUpCapture={(event) => {
              const from = pressed.current
              pressed.current = null
              if (!from || event.metaKey || event.ctrlKey || Math.hypot(event.clientX - from.x, event.clientY - from.y) > FAR) return
              const under = partHere(at(event))
              if (under?.path === undefined) setChosen(null)
              else pickPart({ id: under.id, path: under.path }, event.shiftKey)
            }}
          >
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
              <p>The drawing will appear here. You can start sketching anytime.</p>
            </div>
          )}
          {isBeginning && (
            <Start
              returnTo={() => panel.current?.querySelector<HTMLElement>('.canvas-talk textarea') ?? ground.current?.querySelector<HTMLElement>('.excalidraw')}
              {...{ drafting, people }}
              askable={props.askable}
              who={talksTo}
              issues={props.issues}
              onFindIssue={props.onFindIssue}
              onDraw={() => { choose('freedraw') }}
              onAsk={(words, who, size) => { askScreens(words.trim(), who, size) }}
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
            part={chosen && pointed === partKey(chosen) ? null : part}
            picked={pickedShape && pickedShape.type !== 'frame' ? placeOf(pickedShape) : null}
            arrived={arrived && { ...arrived, areas: arrived.things.flatMap((n) => { const shape = byN.get(n); return shape ? [placeOf(shape)] : [] }) }}
            onArrivedEnd={() => { setArrived(null) }}
            onOpen={(id) => { setOpenNote(id === openNote ? null : id) }}
          >
            {isThere && (
              <ScreenLabels
                onCheck={openCheck}
                checkOf={(thing) => checkLine(reports.get(thing.id), checkStatus.get(thing.id))}
                {...{ places, notes, people, readOnly, off }}
                row={canvas}
                built={canvas.picked_issue === null ? null : { issue: canvas.picked_issue, href: props.issueHref(canvas.picked_issue) }}
                onBuild={() => { setBuilding(canvas.picked) }}
                askable={props.askable}
                drafting={drafting}
                onInstead={props.onAskInstead}
                onStop={props.onStopWaiting}
                acknowledged={acknowledged}
                isMarking={isMarking}
                onScreen={(area) => ({ ...onScreen(area, view), w: area.w * view.zoom, h: area.h * view.zoom })}
                versions={shownScreens}
                broken={broken}
                noPick={noPick}
                selected={chosen?.id ?? view.selected}
                far={view.zoom <= 0.2}
                previewOff={previewOff}
                onPreview={openPreview}
                canvas={canvas.id}
                onAgain={retryCheck}
                onSelect={(id) => {
                  setChosen(null)
                  api?.updateScene({ appState: { selectedElementIds: { [id]: true } } })
                  focusDrawing()
                }}
                onVersions={(thing) => { setAsks({ what: 'versions', thing }) }}
                onOpinions={(thing) => { setAsks({ what: 'opinions', thing }) }}
                onCompare={compareScreen}
                onDark={(id, dark) => { if (its && api) its.change(api, [id], (shape) => (shape.id === id ? { customData: { ...(shape['customData'] as object | undefined), dark } } : {})) }}
                onPick={(thing) => { startPick(thing) }}
                onClear={clearNow}
                onNotes={() => { setSide('notes'); setHasSide(true) }}
              />
            )}
            {hasSide && currentReport && checkedScreen && <Locations width={placeOf(checked.shape).w} selected={chosen?.id === checking ? chosen.path : undefined} screen={checkedScreen} report={currentReport} at={onScreen(placeOf(checked.shape), view)} zoom={view.zoom} />}
            {selectedParts.slice(1).map((one) => <span key={one.part.path} className="canvas-ring" data-chosen style={ringOf(one.area, view)} />)}
            {chosen && chosenPart && !place && !writing && (
              <span className="canvas-ring" data-chosen style={ringOf(chosenPart.area, view)}>
                <span><Words>{chosenPart.name}</Words></span>
                <PartMenu
                  key={lineOf(chosen)}
                  part={chosenPart.part}
                  {...{ why, noText }}
                  isOpen={hasPartMenu}
                  onOpenChange={setHasPartMenu}
                  returnTo={() => (hasSide && side === 'things' ? panel.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(partKey(chosen))}"]`) : null) ?? ground.current?.querySelector<HTMLElement>('.excalidraw-container, .excalidraw')}
                  does={{
                    destinations: [...targets.values()].flatMap((target) => target ? [target.name] : []),
                    destination: element?.getAttribute('data-go') ?? null,
                    onEdit: () => { requestAnimationFrame(() => { ground.current?.querySelector<HTMLElement>('.canvas-hand')?.focus() }) },
                    onColor: () => { setMoreStyles(true); requestAnimationFrame(() => { ground.current?.querySelector<HTMLElement>('.canvas-hand [role=radio]')?.focus() }) },
                    onText: () => { setWriting(true) },
                    onNote: () => { placeNote({ box: chosenPart.area }, chosen) },
                    onChange: () => { placeNote({ box: chosenPart.area }, chosen, false, true) },
                    onDraw: () => {
                      setMarking('draw')
                      setIsMarking(true)
                    },
                    onVersions: () => { const thing = thingsById.get(chosen.id); if (thing) setAsks({ what: 'versions', thing, part: chosenPart.part, path: chosen.path }) },
                    onAround: wider ? selectParent : undefined,
                    onCopy: () => {
                      const html = element?.outerHTML ?? ''
                      copyHere(html).then(() => { toast({ text: 'HTML copied.' }) }, () => { toast({ text: 'The HTML wasn’t copied.', note: 'Click in the window and try again.', wrong: true }) })
                    },
                    onTo: editPart,
                  }}
                  {...{ off, readOnly }}
                />
              </span>
            )}
          </Marks>
          {chosenPart && chosenScreen && !place && !isMarking && canDraw && <>
            {writing && <div className="canvas-writing" style={{ ...ringOf(chosenPart.area, view), fontSize: (Number.parseFloat(element ? chosenScreen.doc.defaultView?.getComputedStyle(element).fontSize ?? '' : '') || 14) * view.zoom }}>
              <LabelEditor text={typed} onWrite={(text) => { editPart({ text }, true) }} onFinish={(save) => {
                if (save && typed !== partText) editPart({ text: typed })
                else if (hand.draft && pending) hand.go(hand.draft.at)
                setWriting(false)
              }} />
            </div>}
            <Beside spot={beside(chosenPart.area, view)} ground={ground} width={writing ? 172 : 244}>
              {writing ? <div className="canvas-setting canvas-end-text"><span>Esc to cancel</span><Button look="primary" onPress={() => { setWriting(false) }}>Done</Button></div> :
                why ? <div role="status" className="canvas-hand"><Words>{why}</Words><Button onPress={() => { setChosen(null) }}>Done</Button></div> :
                <HandPanel key={lineOf(chosen)} parts={selectedParts.map(({ part }) => part)}
                  elements={selectedParts.flatMap(({ part }) => elementOf(chosenScreen.doc, part.path) ?? [])}
                  dark={chosenScreen.doc.documentElement.dataset['mode'] === 'dark'} look={props.look}
                  more={moreStyles} onMore={setMoreStyles} onTo={editPart} off={why}
                  onDone={() => { setChosen(null); focusDrawing() }}
                  onAsk={() => { placeNote({ box: around(selectedParts.map((one) => one.area)) }, chosen, false, true, anchors) }}
                  picture={element?.localName === 'img' && !also.length && <>
                    <Button isPending={isSending('hand picture')} onPress={() => { replace.current?.click() }}>Replace picture…</Button>
                    <Menu label="Choose a picture" button={<Button>Use a canvas picture…</Button>}>
                      {things.flatMap((thing) => {
                        const shape = byN.get(thing.n)
                        const file = shape?.['fileId']
                        return shape && typeof file === 'string' ? [<MenuItem key={thing.id} id={thing.id} onAction={() => { changePicture(props.getPicture(file)) }}>{titled(thing, inside.get(thing.id))}</MenuItem>] : []
                      })}
                    </Menu>
                    <input // eslint-disable-line no-restricted-syntax -- opened by Replace picture
                      ref={replace} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={({ target }) => {
                        const file = target.files?.[0]
                        target.value = ''
                        if (file) changePicture(Promise.resolve(file))
                      }} />
                  </>}
                />}
            </Beside>
          </>}
          {isMarking && canDraw && (
            <Marker
              marking={marking}
              at={at}
              view={view}
              onMark={(mark, on) => { placeNote(mark, on === undefined || on.path === undefined ? null : { id: on.id, path: on.path }) }}
              onStroke={(stroke) => {
                const before = place && !isWhole(place) && 'strokes' in place ? place.strokes : []
                placeNote({ strokes: [...before, stroke] }, chosen, true)
              }}
              partUnder={partHere}
              onPart={(under) => { setPointed(under === null ? null : under.path === undefined ? under.id : partKey({ id: under.id, path: under.path })) }}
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
            onCompare={() => {
              if (overtaken) setComparing({ what: 'canvas', from: Math.max(...overtaken.things.map((one) => one.change)), to: null, only: overtaken.things.map((one) => one.thing) })
            }}
            off={readOnly ?? off}
          />
          {place && preview === null && (
            <Beside spot={past(place, lies)} ground={ground}>
              {noteForm}
            </Beside>
          )}
          {thread && !place && (
            <Beside key={thread.note.id} spot={isWhole(thread.mark) ? AT_THE_EDGE : past(thread.mark, thread.note.pin.canvas.spot.on)} ground={ground}>
              <OpenNote
                key={thread.note.id}
                {...{ note: thread.note, people, useDrafts, send }}
                where={whereOf(thread.note)}
                stateOf={stateOf}
                isSeen={() => shows.current.note === thread.note.id}
                onMove={() => { movePin(thread.note) }}
                about={thread.note.found !== 'sure' && <>
                  {thread.note.picture && <BeforeNow sha={thread.note.picture} getPicture={getPicture} drawNow={() => drawSpot(thread.mark)} />}
                  <div className="canvas-small-row">
                    {thread.note.found === 'guess' && <Button size="small" off={readOnly ?? off} onPress={() => { pin(thread.note, thread.mark, thread.note.pin.canvas.spot.on) }}>Yes, here</Button>}
                    <Button size="small" off={readOnly ?? off} onPress={() => { movePin(thread.note) }}>Move note…</Button>
                  </div>
                </>}
                onAnswer={props.onAnswer}
                giving={{ show: (give) => <AskWhom label="Give this note to" askable={props.askable} value={null} onChange={give} people={people} />, send: props.onGiveNote }}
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
                      <Button look="text" size="small" onPress={() => {
                        const reply = thread.note.replies.find((one) => one.change_ref === ref)
                        compareChange(change, reply && { who: reply.author, text: reply.body })
                      }}>Show what changed</Button>
                    </>
                  )
                }}
                off={readOnly ?? off}
              />
            </Beside>
          )}
          {touching === null && <Tools onTouchUp={picture && (() => { touch(picture.id) })} tool={tool} onTool={choose} marking={marking} onMarking={setMarking} onPicture={() => { chooser.current?.click() }} onScreen={addScreen} onAskScreen={() => { setAsks({ what: 'versions' }) }} off={readOnly} />}
          {api && its && isThere && (
            <Zoom
              zoom={view.zoom}
              onZoom={(zoom) => { its.zoomTo(api, zoom, room()) }}
              onAll={() => { its.show(api) }}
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
          <aside className="canvas-side" ref={panel} tabIndex={-1} inert={touching !== null} aria-label={{ check: 'Check', talk: 'Talk', notes: 'Notes', changes: 'Changes', things: 'Things' }[side]}>
            <div className="canvas-side-head">
              {side === 'check' ? <Button size="small" look="quiet" onPress={() => { panel.current?.focus(); setSide('notes') }}>Show notes</Button> : <Segments
                label="Beside the canvas"
                choices={[{ id: 'talk', name: 'Talk' }, { id: 'notes', name: openCount === 0 ? 'Notes' : `Notes ${String(openCount)}` }, { id: 'changes', name: 'Changes' }, { id: 'things', name: 'Things' }]}
                value={side}
                onChange={(to) => { setSide(to); setPointed(null) }}
                size="medium"
              />}
            </div>
            <div className="canvas-side-body">
              {side === 'check' && (!checked ? <p>This screen isn’t on the canvas anymore.</p> :
                <CheckPanel key={checking} thing={checked.thing} report={currentReport} status={checkStatus.get(checking)}
                  onAgain={() => {
                    panel.current?.focus()
                    retryCheck(checking)
                  }}
                  onAsk={(request) => { askFix({ request, shape: checked.shape, change: sync.seen() }) }}
                  screen={checkedScreen} off={readOnly ?? off ?? (checkedScreen?.draft ? previewOff : undefined)}
                  editingOff={busy ?? (pending || writing ? 'Finish editing the text first.' : hand.draft && checkedScreen && !sameScreen(hand.draft, checkedScreen) ? previewOff : undefined)}
                  onUse={(part, to) => {
                    if (readOnly !== undefined || !checkedScreen || !part.name || !allowed(to) || cannotEdit(checkedScreen, part)) return
                    setChosen({ id: checking, path: part.path })
                    panel.current?.focus()
                    hand.step(checkedScreen, [{ name: part.name, path: checkedScreen.originals.get(part)?.path ?? part.path, to }])
                    showArea([checked.shape])
                  }}
                  onDismiss={(stamps) => { dismiss(checking, stamps) }}
                  onPick={({ part, widths }) => {
                    setChosen(part ? { id: checking, path: part.path } : null)
                    const box = part && checkedScreen && areaOfPart(checkedScreen.doc, part.path)
                    const { x, y, w } = placeOf(checked.shape)
                    const [width] = widths
                    if (width && !widths.includes(Math.round(w)) && checkedScreen) {
                      backToCheck.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
                      setPreview({ start: checked.thing.n, trail: null, fromMore: false, locate: { width, path: part?.path, html: checkedScreen.html } })
                    }
                    if (!box) api?.updateScene({ appState: { selectedElementIds: { [checking]: true } } })
                    showArea([box ? { ...checked.shape, x: x + box.x, y: y + box.y, width: box.w, height: box.h } : checked.shape])
                  }} />)}

              {side === 'talk' && (
                <Talk
                  {...{ changes, people, drafting, about, whereOf }}
                  notes={props.notes}
                  isLoading={props.notes === undefined && !props.notesProblem}
                  askable={props.askable}
                  who={talksTo}
                  onAboutNothing={() => { setLeftOut(subject) }}
                  onOpenNote={goToNote}
                  onTakeBack={({ event }) => { props.onTakeBack(event) }}
                  onSend={talk}
                  isSending={isSending('talk')}
                  // On an empty canvas it stands beside the words in the middle.
                  problem={isBeginning ? undefined : problemOf('talk')}
                  off={readOnly ?? off}
                />
              )}
              {side === 'notes' && props.notes === undefined && !props.notesProblem && <p role="status">Loading notes…</p>}
              {side === 'notes' && props.notes !== undefined && (notes.length === 0
                ? <Empty title="No notes yet" actions={canDraw && <Button icon="comment" onPress={() => { choose('note') }}>Write a note</Button>}>Select a spot on the canvas and leave a note. You can choose which agent gets it.</Empty>
                : <NoteList notes={[...notes].sort((one, other) => Number(one.found === 'sure') - Number(other.found === 'sure') || Number(isOpenNote(other)) - Number(isOpenNote(one)) || other.id - one.id)} where={whereOf} now={openNote} onOpen={goToNote} />)}
              {side === 'notes' && lastScreen && <Button icon="crew" off={readOnly ?? off} onPress={() => { setAsks({ what: 'versions', thing: lastScreen }) }}>Ask for alternatives…</Button>}
              {side === 'changes' && <Changes changes={changes} people={people} off={readOnly ?? off} onTakeBack={({ event }) => { props.onTakeBack(event) }} onShow={(change) => { showArea(change.things.map((n) => byN.get(n))) }} onCompare={compareChange} />}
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
            start={startOf(touching, api?.getFiles()[String(touching['fileId'])]?.mimeType)}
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
          thing={nameOf(picking.thing, inside.get(picking.thing.id)).name}
          version={picking.as.version}
          isNewer={picking.as.version !== undefined && things.find(({ n }) => n === picking.thing.n)?.screen?.version !== picking.as.version}
          before={canvas.picked ?? undefined}
          others={(typeOf(picking.thing) !== 'frame' ? [] : picking.as.version === undefined ? places.filter(({ thing }) => !thing.screen) : places.filter(({ thing }) => typeof thing.screen?.html === 'number')).flatMap(({ thing }) => thing.n === picking.thing.n ? [] : [{ thing: thing.n, name: nameOf(thing, undefined, false).name, by: thing.screen?.by ?? thing.by }])}
          people={people}
          why={drafting.drafts['pick why']?.text ?? ''}
          onWhy={(to) => { drafting.write('pick why', to) }}
          off={readOnly ?? off}
          onClose={() => { setPicking(null) }}
          returnTo={() => panel.current}
          onPick={async (instead) => {
            const why = drafting.drafts['pick why']?.text ?? ''
            const { thing, as } = picking
            const name = nameOf(thing, inside.get(thing.id), false).name
            const change = await picking.change.catch(picking.savedAs)
            await onPick({ thing: thing.n, name, why: why.trim(), kept: { change, ...as }, ...(instead.length > 0 && { instead }) })
            drafting.putAway('pick why', why)
          }}
        />
      )}
      {asks?.what === 'versions' && (
        <AskVersions
          look={props.look}
          of={asks.part ? lower(titledPart(asks.part)) : asks.thing ? nameOf(asks.thing).name : null}
          size={(() => {
            const shape = asks.thing && byN.get(asks.thing.n)
            const at = shape && placeOf(shape)
            return at ? { name: 'Same size', w: at.w, h: at.h } : null
          })()}
          askable={props.askable}
          who={props.askable.find(({ name }) => name === asks.thing?.screen?.by)?.name ?? talksTo}
          {...{ people, drafting }}
          isSending={isSending(asks.thing ? 'ask' : 'talk')}
          problem={problemOf(asks.thing ? 'ask' : 'talk')}
          off={readOnly ?? off}
          onClose={() => { setAsks(null) }}
          returnTo={() => ground.current?.querySelector<HTMLElement>('.excalidraw-container, .excalidraw')}
          onAsk={(words, who, size) => {
            const its = asks.thing && shownScreens.get(asks.thing.id)
            const saved = asks.part && its?.originals.get(asks.part)
            if (asks.part && (!saved || its?.html !== asks.thing?.screen?.html)) {
              toast({ text: 'This part can’t be identified on the current screen. Check its name or choose another spot.', wrong: true })
              return
            }
            const at = its && asks.part ? areaOfPart(its.doc, asks.part.path) : null
            askScreens(words, who, size, asks.thing ? { thing: asks.thing.n, within: ALL, ...(saved && { html: its?.html, part: { ...saved, at: at ?? saved.at } }) } : null)
          }}
        />
      )}
      {asks?.what === 'opinions' && (
        <AskOpinions
          look={props.look}
          of={nameOf(asks.thing).name}
          askable={props.askable}
          who={talksTo}
          people={people}
          isSending={isSending('opinions')}
          problem={problemOf('opinions')}
          off={readOnly ?? off}
          onClose={() => { setAsks(null) }}
          returnTo={() => ground.current?.querySelector<HTMLElement>('.excalidraw-container, .excalidraw')}
          onAsk={(all) => {
            const shape = byN.get(asks.thing.n)
            if (!shape) return
            const mark = { box: placeOf(shape) }
            send('opinions', { no: 'The requests weren’t sent.' }, async () => {
              const picture = await pictureFor(mark).catch(() => null) // As with a note: the words count.
              await props.onAskOpinions({ spot: { change: sync.seen(), mark, on: [{ thing: asks.thing.n, within: ALL }] }, picture, asks: all })
            }, () => {
              setAsks(null)
              setSide('notes')
            })
          }}
        />
      )}
      {taking?.what === 'save' && parts && partFrom && (
        <SaveAs parts={parts} first={partFrom} draw={draw} onSave={save} onClose={() => { setTaking(null) }} returnTo={backToMore} off={off} />
      )}
      {taking?.what === 'send' && parts && partFrom && (
        <SendTo
          check={(part) => handoff(things, reports, checkStatus, part.ids)}
          startsLinked={taking.isLinking === true}
          parts={parts}
          first={partFrom}
          draw={draw}
          keep={(picture) => keepPicture(picture, 'canvas.png')}
          seen={sync.seen}
          look={props.look}
          places={[...agents, ...props.places]}
          nothing={props.noPlace}
          foot={props.placesFoot}
          onFind={(typed, open) => { setFindPlace(typed); props.onFindPlace(typed, open) }}
          drafting={drafting}
          onSent={(to, { isLinked }) => { toast({ text: isLinked ? `Linked to ${to.name}.` : `Sent to ${to.name}.` }) }}
          onClose={() => {
            setTaking(null)
            setFindPlace('')
            props.onFindPlace('', false)
          }}
          returnTo={backToMore}
          off={readOnly ?? off}
        />
      )}
      {taking?.what === 'links' && (
        <Links links={props.links} onTakeOff={props.onTakeOff} onAdd={() => { setTaking({ what: 'send', isLinking: true }) }} onClose={() => { setTaking(null) }} returnTo={backToMore} off={readOnly ?? off} />
      )}
      {omitted.length > 0 && <Dialog title="HTML import results" isOpen onClose={() => { setOmitted([]) }} actions={<Button look="primary" onPress={() => { setOmitted([]) }}>Done</Button>}>
        <LeftOut items={omitted} />
      </Dialog>}
      {hasLook && props.project !== undefined && (
        <LookDialog
          read={props.readStyles}
          onExport={async (text) => props.onSaveFile(await keepPicture(new Blob([text], { type: 'text/markdown' }), 'DESIGN.md'), 'DESIGN.md')}
          look={props.look}
          project={props.project}
          drafting={drafting}
          onSave={(to, from) => {
            const sent = drafting.drafts['look']?.text
            send('look', { no: 'The project’s screen styles weren’t saved.', isKept: true }, async () => { await props.onLook(to, from) }, () => {
              if (current.current.drafts['look']?.text !== sent) return
              if (sent !== undefined) drafting.putAway('look', sent)
              setHasLook(false)
            })
          }}
          isSending={isSending('look')}
          problem={problemOf('look')}
          off={readOnly ?? off}
          onClose={() => { setHasLook(false) }}
          returnTo={() => ground.current?.querySelector<HTMLElement>('.excalidraw-container, .excalidraw')}
        />
      )}
      {isMaking && (
        <IntoIssues
          check={(selected) => handoff(things, reports, checkStatus, selected === null ? null : things.filter(({ n }) => selected.has(n)).map(({ id }) => id))}
          {...{ canvas, drafting, getPicture }}
          notes={props.notes}
          notesProblem={props.notesProblem}
          now={canvas.picked}
          since={sinceSaid(canvas)}
          pickedIssue={canvas.picked_issue}
          issueHref={props.issueHref}
          onDraw={async (design) => {
            const made = await drawPick(design)
            if ('why' in made) throw new Error(made.why)
            return keepPicture(made.picture, 'design.png')
          }}
          onMake={(wanted) => file(() => props.onIssue(wanted))}
          choices={props.choices}
          onAdd={(wanted, issue) => file(() => props.onAddToIssue(wanted, issue))}
          onClose={() => { setIsMaking(false) }}
          returnTo={() => (maker.current ?? more.current)?.querySelector('button')}
          off={readOnly ?? off}
        />
      )}
      {building && canvas.picked_issue === null && (
        <BuildThis
          {...{ canvas, drafting, changes }}
          design={building}
          now={canvas.picked}
          since={sinceSaid(canvas)}
          notes={props.notes}
          notesProblem={props.notesProblem}
          choices={props.choices}
          check={handoff(things, reports, checkStatus, things.filter(({ n }) => n === building.thing).map(({ id }) => id))}
          onDraw={drawBuild}
          keep={keepPicture}
          onMake={(wanted) => file(() => props.onIssue(wanted))}
          onAdd={(wanted, issue) => file(() => props.onAddToIssue(wanted, issue))}
          onSeparate={() => { setBuilding(null); setIsMaking(true) }}
          onClose={() => { setBuilding(null) }}
          returnTo={() => (maker.current ?? more.current)?.querySelector('button')}
          off={readOnly ?? off}
        />
      )}
    </div>
    {fix && <AskFix request={fix.request} people={people} askable={props.askable} off={readOnly ?? off}
      stale={reports.get(fix.request.id)?.key !== fix.request.key || !!reports.get(fix.request.id)?.draft}
      onClose={() => { askFix(undefined) }}
      onNote={(on, body, who) => {
        const spot = { change: fix.change, mark: { box: boxOn(fix.shape, on) }, on: [on] }
        return props.onNote({ pin: { canvas: { canvas: canvas.id, spot } }, body, for_who: who, picture: null })
      }} />}
    {preview !== null && <Preview locate={preview.locate} canvas={canvas} parent={props.parent} thing={previewed} shape={previewed && byN.get(previewed.n)}
      targets={targets} trail={preview.trail} before={things.find(({ n }) => n === preview.trail?.at(-2))?.name}
      onTravel={(trail) => { setPreview({ ...preview, trail }) }}
      problem={previewed && broken.get(previewed.id)} onAgain={() => { if (previewed) retryCheck(previewed.id) }}
      screen={previewed && shownScreens.get(previewed.id)} look={props.look} notes={notes} readOnly={readOnly ?? previewOff}
      onNote={(on) => {
        const shape = byN.get(on.thing)
        if (!shape) return
        placeNote({ box: boxOn(shape, on) }, null, false, false, [on])
      }}
      returnTo={preview.locate ? () => backToCheck.current?.isConnected ? backToCheck.current : panel.current : preview.fromMore ? backToMore : () => ground.current?.querySelector<HTMLElement>(`[data-screen="${String(preview.start)}"] button[aria-haspopup]`) ?? ground.current?.querySelector<HTMLElement>('.excalidraw')}
      onClose={() => { if (place) dropNote(); setPreview(null) }}>
      {noteForm}
    </Preview>}
    {comparing && <Compare {...{ comparing, canvas, things, changes, drafting, getPicture, readOnly, off }} parent={props.parent} change={sync.seen()} screens={shownScreens} look={props.look}
      getScreen={props.getScreen} getCanvas={props.getCanvas} customOf={(n) => byN.get(n)?.['customData']}
      onCompare={setComparing}
      acknowledged={acknowledged}
      onKeep={(seen) => { if (isShown(seen)) remember({ pick: JSON.stringify(canvas.picked), seen }) }}
      onPick={(n, as, made) => { const thing = things.find((one) => one.n === n); if (thing) startPick(thing, as, made) }}
      onRestore={props.onScreenBack} onBringBack={props.onCanvasBack}
      onMark={async (n, version, mark) => {
        const id = things.find((one) => one.n === n)?.id
        if (!its || !api || id === undefined) throw new Error('This screen isn’t on the canvas anymore. Restore it and try again.')
        its.change(api, [id], (shape) => (shape.id === id ? { customData: withMark(shape['customData'], version, mark) } : {}))
        await sync.saved()
      }}
      onClose={() => { setComparing(null) }}
      returnTo={() => ground.current?.querySelector<HTMLElement>('.excalidraw') ?? panel.current} />}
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
  if (side === 'talk') return 'Your message includes your selection. You can also dictate your message.'
  if (side === 'notes' && isMarking) return 'Click a spot, drag a box or a loop, select a part of a screen, or draw on it. The note moves with that part.'
  if (side === 'notes') return 'Agents can mark their work as done. Only you can resolve a note.'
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
        label="Canvas name"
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
function BeforeNow({ sha, getPicture, drawNow, labels = ['Before', 'Now'] }: { labels?: [string, string]; sha: string; getPicture: (sha: string) => Promise<Blob>; drawNow: () => Promise<Blob | null> }) {
  const before = usePicture(sha, getPicture)
  const now = usePicture('now', async () => {
    const blob = await drawNow()
    if (!blob) throw new Error('No picture available.')
    return blob
  })
  if (before === undefined || now === undefined) return null
  return (
    <div className="canvas-before-now">
      <figure><img src={before} alt="" /><figcaption>{labels[0]}</figcaption></figure>
      <Icon name="chevron" size={16} color="mut" />
      <figure><img src={now} alt="" /><figcaption>{labels[1]}</figcaption></figure>
    </div>
  )
}

function PickDialog({ thing, version, isNewer, before, others, people, why, onWhy, onPick, onClose, returnTo, off }: {
  thing: string
  /** Of a screen that is HTML. */
  version: number | undefined
  /** Another version stands on the canvas than the one that is picked. */
  isNewer: boolean
  /** What is picked so far. */
  before: CanvasPick | undefined
  /** The ideas beside it. */
  others: readonly (PickedOver & { by: string })[]
  people: People
  why: string
  onWhy: (to: string) => void
  /** Breaks with the server's words if it can't. */
  onPick: (instead: PickedOver[]) => Promise<void>
  off: string | undefined
} & Pick<ComponentProps<typeof IntoIssues>, 'onClose' | 'returnTo'>) {
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('pick')
  const [left, setLeft] = useState<ReadonlySet<number>>(new Set())
  const close = () => { if (!isSending) onClose() }
  const was = before && `“${before.name}”${before.kept?.version ? `, version ${String(before.kept.version)}` : ''}`
  return (
    <Dialog
      title={version === undefined ? `Pick ${thing}` : `Pick ${thing}, version ${String(version)}`}
      sub={`${was === undefined ? '' : `This replaces ${was}. `}Your agents see what you picked and why. Everything else stays on the canvas.`}
      isOpen
      width={460}
      onClose={close}
      stays={isSending}
      returnTo={returnTo}
      actions={
        <>
          <Button isDisabled={isSending} onPress={close}>Cancel</Button>
          <Button look="primary" isPending={isSending} off={off} onPress={() => { send('pick', () => onPick(others.flatMap((one) => (left.has(one.thing) ? [] : [{ thing: one.thing, name: one.name }]))), onClose) }}>Pick design</Button>
        </>
      }
    >
      <div className="canvas-form">
        {isNewer && <p role="status">{`You’re picking version ${String(version)}. The canvas currently shows a different version.`}</p>}
        <Field label="Why? (optional)" lines={2} autoFocus value={why} onChange={onWhy} off={off} />
        {others.length > 0 && <fieldset>
          <legend>Alternatives you considered</legend>
          <LongList label="Alternatives you considered" rows={others} keyOf={(one) => one.thing} first={6} step={20}>
            {(shown) => shown.map((one) => <div key={one.thing} data-key={one.thing} className="canvas-instead">
              <Tick label={one.name} isSelected={!left.has(one.thing)} onChange={(isOn) => { setLeft((old) => new Set(isOn ? [...old].filter((n) => n !== one.thing) : [...old, one.thing])) }} />
              <Face who={one.by} people={people} size={20} />
            </div>)}
          </LongList>
        </fieldset>}
        <Problem>{problem}</Problem>
      </div>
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

function freeName(name: string, names: ReadonlySet<string>) {
  let free = name
  for (let i = 2; names.has(nameKey(free)); i++) free = `${name} ${String(i)}`
  return free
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

const isDrawn = (mark: CanvasMark) => (!isWhole(mark) && 'strokes' in mark) || undefined

/** The notes on the drawing. They are a layer of ours above it and no shapes, so they are in nobody's
    drawing, and VoiceOver can read them. */
function Marks({ shown: all, view, place, openNote, part, picked, arrived, onArrivedEnd, onOpen, children }: {
  shown: readonly { note: CanvasNote; mark: CanvasMark }[]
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
  children?: ReactNode
}) {
  // One about the whole canvas has no spot. It is in the list and in "Talk".
  const shown = all.filter(({ mark }) => !isWhole(mark))
  const open = shown.filter(({ note }) => note.state !== 'settled' || note.id === openNote)
  const moved = `translate(${String(view.x * view.zoom)} ${String(view.y * view.zoom)}) scale(${String(view.zoom)})`
  return (
    <div className="canvas-marks">
      <svg aria-hidden="true">
        <g transform={moved}>
          {open.map(({ note, mark }) => <path key={note.id} d={pathOf(mark)} data-strokes={isDrawn(mark)} data-state={note.state} data-now={note.id === openNote || undefined} vectorEffect="non-scaling-stroke" />)}
          {place && <path d={pathOf(place)} data-strokes={isDrawn(place)} data-now vectorEffect="non-scaling-stroke" />}
        </g>
      </svg>
      {children}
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

/** Where such a frame is. Its name also has to know that: it stays in sight, however wide the part is. */
const beside = (area: Area, view: View) => {
  const { x, y } = onScreen(area, view)
  return { x: x + area.w * view.zoom + 16, y, left: x }
}
const ringOf = (area: Area, view: View) => {
  const { x, y } = onScreen(area, view)
  return { left: x - 4, top: y - 4, width: area.w * view.zoom + 8, height: area.h * view.zoom + 8, '--x': `${String(x)}px`, '--y': `${String(y)}px` } as CSSProperties
}
/** A frame around one thing, with its name beside it, so that it hides nothing. */
function Ring({ area, view, name }: { area: Area; view: View; name: string }) {
  return (
    <span className="canvas-ring" style={ringOf(area, view)}>
      <span><Words>{name}</Words></span>
    </span>
  )
}

/** So far the pointer has to go before a press is an area. */
const FAR = 6

/** Takes the pointer while somebody says what a note is on. */
function Marker({ marking, at, view, onMark, onStroke, partUnder, onPart, onStop, onWheel }: {
  marking: Marking
  at: (event: PointerEvent) => { x: number; y: number }
  view: View
  onMark: (mark: CanvasMark, on?: PartAt) => void
  /** While somebody draws: each time that the hand lets go. */
  onStroke: (stroke: [number, number][]) => void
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
  const isDraw = marking === 'draw'
  const now = isDraw ? null : markOf(way)
  return (
    <div
      ref={ref}
      className="canvas-marker"
      tabIndex={-1}
      role="application"
      aria-label={isDraw ? 'Draw on the part you want to mark. Press Esc to stop.' : marking === 'part' ? 'Click the part you want to mark. Press Esc to stop.' : 'Click a spot or drag around an area. Press Esc to stop.'}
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
        if (isDraw) {
          if (way.length > 1) onStroke(way.map(([x, y]) => [x, y]))
          return
        }
        const part = marking === 'part' && way.length > 0 ? partUnder(at(event)) : null
        if (part) onMark({ box: part.area }, part)
        if (now) onMark(now)
      }}
    >
      <svg aria-hidden="true"><g transform={`translate(${String(view.x * view.zoom)} ${String(view.y * view.zoom)}) scale(${String(view.zoom)})`}>
        {now && <path d={pathOf(now)} data-now vectorEffect="non-scaling-stroke" />}
        {isDraw && way.length > 1 && <path d={pathOf({ strokes: [way.map(([x, y]) => [x, y])] })} data-strokes data-now vectorEffect="non-scaling-stroke" />}
      </g></svg>
    </div>
  )
}

/** Further to the right than any window, so it opens at the edge: for a note without a spot. */
const AT_THE_EDGE = { x: 100_000, y: 42 }

/** A small window beside a spot, always inside of the ground. */
function Beside({ spot, ground, children, width: WIDE = 330 }: { width?: number; spot: { x: number; y: number; left?: number }; ground: { current: HTMLDivElement | null }; children: ReactNode }) {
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
  const fits = room === undefined || spot.x + 26 + WIDE + 12 <= room.w
  const left = room === undefined ? 0 : Math.min(Math.max(12, fits ? spot.x + 26 : spot.left === undefined ? spot.x - WIDE - 40 : spot.left - WIDE - 14), Math.max(12, room.w - WIDE - 12))
  // The tool bar keeps its place below.
  const lowest = room === undefined ? 0 : Math.max(12, room.h - high - 84)
  return <div ref={own} className="canvas-beside" style={{ left, top: Math.min(Math.max(12, spot.y - 30), lowest), width: WIDE, visibility: room === undefined ? 'hidden' : undefined }}>{children}</div>
}

function NewNoteForm({ where, asks, isDrawn: withDrawing, preview, goesOn, text, onWrite, asked, askable, people, onAsk, onAdd, onWords, onMove, blocked, onCancel, isSending, problem, off }: {
  where: string
  /** What the field asks. */
  asks: string
  /** Somebody draws over the part, and can go on. */
  isDrawn: boolean
  preview: ReactNode
  /** The pencil is still in the hand. */
  goesOn: boolean
  text: string
  onWrite: (text: string) => void
  asked: string | null
  askable: CanvasProps['askable']
  people: People
  onAsk: (name: string) => void
  onWords: (() => void) | undefined
  onMove: () => void
  blocked: string | undefined
  onAdd: () => void
  onCancel: () => void
  isSending: boolean
  problem: string | undefined
  off: string | undefined
}) {
  const title = useId()
  const isEmpty = text.trim() === '' || !!blocked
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
        <Field label={asks} hideLabel placeholder={asks} lines={3} look="medium" autoFocus value={text} onChange={onWrite} off={off} />
        {askable.length > 0 && (
          <Menu label="Send to" side="bottom start" width={300} button={<Button size="small" icon={asked === null ? 'person' : <Face who={asked} people={people} size={18} />}>{asked === null ? 'Whoever works on it' : `For ${asked}`}</Button>}>
            <MenuSection title="Send to" value={asked} onChange={onAsk}>
              {askable.map(({ name, portrait, says }) => <MenuItem key={name} id={name} text={name} icon={<Face who={name} people={{ ...people, crew: [{ name, portrait }] }} size={22} />} note={says}><Words>{name}</Words></MenuItem>)}
            </MenuSection>
          </Menu>
        )}
        <p>{withDrawing ? `${goesOn ? 'Keep drawing if you like. ' : ''}Your note includes a picture with your marks and one without them.` : its ? <Words>{its.says}</Words> : 'A picture of this spot will be included if available.'}</p>
        {preview}
        <Problem>{blocked ?? problem}</Problem>
        <Button size="small" look="text" isDisabled={isSending} onPress={onMove}>Move note…</Button>
        {onWords && <Button size="small" isDisabled={isSending || isEmpty} off={off} onPress={onWords}>Send text only</Button>}
      </div>
      <footer>
        <Button size="small" isDisabled={isSending} onPress={onCancel}>Cancel</Button>
        <Button size="small" look="primary" keys="⌘ Enter" isPending={isSending} isDisabled={isEmpty} off={off} onPress={onAdd}>{onWords ? 'Try again' : 'Add note'}</Button>
      </footer>
    </section>
  )
}

/** What needs somebody: that something wasn't saved, and that two changed the same thing. */
function Bars({ refused, onAgain, onDrop, overtaken, onTakeTheirs, onKeepMine, onCompare, off }: {
  refused: string | null
  onAgain: () => void
  onDrop: () => void
  overtaken: CanvasProps['overtaken']
  onTakeTheirs: () => void
  onKeepMine: () => void
  /** Both of them side by side, before anything is chosen. */
  onCompare: () => void
  off: string | undefined
}) {
  const [first] = overtaken?.things ?? []
  if (refused === null && !first) return null
  return (
    <div className="canvas-bars">
      {refused !== null && (
        <div role="alert" className="canvas-bar-says">
          <p><strong>Your last changes aren’t saved.</strong> <Words>{refused}</Words></p>
          <Button size="small" onPress={onAgain}>Retry save</Button>
          <Button size="small" onPress={onDrop}>Discard changes</Button>
        </div>
      )}
      {first && overtaken && (
        <div role="alert" className="canvas-bar-says">
          <p><strong><Words>{`You and ${first.by} changed the same ${overtaken.things.length === 1 ? 'thing' : 'things'}.`}</Words></strong> Your version is on the canvas.</p>
          <Button size="small" icon="beside" onPress={onCompare}>Compare</Button>
          <Button size="small" off={off} onPress={onTakeTheirs}>{`Use ${first.by}’s`}</Button>
          <Button size="small" onPress={onKeepMine}>Keep mine</Button>
        </div>
      )}
    </div>
  )
}
