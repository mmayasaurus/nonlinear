import { useEffect, useEffectEvent, useMemo, useRef, useState, type CSSProperties, type ComponentProps } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { Face, type People } from '../../parts/notes/notes.tsx'
import type { Area } from '../../wire/Area.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import type { CanvasRow } from '../../wire/CanvasRow.ts'
import type { CanvasNote } from '../../parts/notes/said.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'
import type { ScreenView } from '../../wire/ScreenView.ts'
import { counted } from '../said/said.ts'
import { cssOf, fill, FRAME, isPhone } from './frames.ts'
import { copyLater } from '../copying.ts'
import { canvasHref, screenKey } from './called.ts'
import { preview, type Preview } from './hand.ts'
import { placeOf } from './marks.ts'
import { nameOf, typeOf } from './said.ts'
import { isDark } from './screen-picture.ts'
import type { Shape } from './sync.ts'
import type { Askable } from './talk.tsx'
import { WaitSays, Waits } from './waits.tsx'
import { pickedSaid } from './versions.ts'

// Screens that are HTML. Each stands in a frame without scripts, below the drawing: so a stroke lies on top
// of it, and no press ever reaches what is in it.

/** What the window has of a screen: its HTML and parts, and the page inside of its frame. */
export interface Shown {
  /** The number of its HTML. */
  html: number
  view: ScreenView
  links: string[]
  draft: Preview | null
  parts: ReadonlyMap<string, ScreenPart>
  /** The saved part for each preview part, even after a move. A new copy has none. */
  originals: ReadonlyMap<ScreenPart, ScreenPart>
  doc: Document
}
interface Place {
  thing: CanvasThing
  shape: Shape
}
/** The screens, whoever made them: also an empty one that somebody drew. */
export const screensIn = (things: readonly CanvasThing[], shapes: ReadonlyMap<number, Shape>): Place[] =>
  things.flatMap((thing) => {
    const shape = shapes.get(thing.n)
    return shape && typeOf(thing) === 'frame' ? [{ thing, shape }] : []
  })

/** A screen that was pasted, and whose design went for good with the canvas that it came from. */
const isGone = ({ body, screen }: CanvasThing) => !screen && (body as { customData?: { gone?: unknown } }).customData?.gone === true

/** `beside`: the number and version of another one. The answer says which part is which there. */
export type GetScreen = (thing: number, options?: { version?: number; toSave?: boolean; beside?: readonly [number, number] }) => Promise<ScreenView>

export function Screens({ places, view, look, turn, draft, getScreen, onShown }: {
  places: readonly Place[]
  view: { x: number; y: number; zoom: number }
  look: ProjectLook | null
  /** Another one of these: ask once more for what didn't load. */
  turn: (id: string) => string
  getScreen: GetScreen
  draft: Preview | null
  /** `problem`: why it didn't load. */
  onShown: (id: string, shown: Shown | null, problem?: string) => void
}) {
  return (
    // Nothing in them takes the focus or a press. What can be done with their parts is in "Things".
    <div className="canvas-screens" inert style={{ transform: `scale(${String(view.zoom)}) translate(${String(view.x)}px, ${String(view.y)}px)`, '--zoom': view.zoom } as CSSProperties}>
      {places.map(({ thing, shape }) => {
        const { x, y, w, h } = placeOf(shape)
        const mark = thing.screen
        const editing = draft?.thing === thing.n ? draft : null
        const is = !mark ? 'bare' : mark.html === null ? 'waits' : isDark(shape) ? 'dark' : 'light'
        return (
          <div key={thing.id} className="canvas-page" data-is={is} data-phone={isPhone(w, h) || undefined} style={{ left: x, top: y, width: w, height: h }}>
            {isGone(thing) && <p>This design isn’t available anymore. The canvas it came from was deleted.</p>}
            {!mark ? null : mark.html === null
              ? <><i style={{ width: '34%' }} /><i style={{ width: '58%', height: 34 }} /><i style={{ height: 120 }} /><i style={{ height: 52 }} /></>
              : <Page id={thing.id} n={thing.n} html={editing?.html ?? mark.html} version={editing?.version ?? mark.version} draft={editing} look={look} isDark={isDark(shape)} turn={turn(thing.id)} getScreen={getScreen} onShown={onShown} />}
          </div>
        )
      })}
    </div>
  )
}

/** All visible HTML screens use this same closed frame, including Play and the width comparison. */
export function ClosedFrame({ onLoad, title = 'Screen' }: { onLoad: (doc: Document) => void; title?: string }) {
  return <iframe inert src={FRAME} sandbox="allow-same-origin" tabIndex={-1} title={title} onLoad={(event) => {
    const doc = event.currentTarget.contentDocument
    if (doc) onLoad(doc)
  }} />
}

function Page({ id, n, html, version, draft, look, isDark: dark, turn, getScreen, onShown }: { id: string; n: number; html: number; version: number; look: ProjectLook | null; isDark: boolean; turn: string } & Pick<Parameters<typeof Screens>[0], 'getScreen' | 'onShown' | 'draft'>) {
  const frame = useRef<Document | null>(null)
  /** How often the frame came with its empty page: a frame that is moved within the page begins anew. */
  const [loads, setLoads] = useState(0)
  const [its, setIts] = useState<{ html: number; view: ScreenView } | string>()
  const tell = useEffectEvent(onShown)
  const ask = useEffectEvent(() => (typeof its === 'object' && its.html === html ? undefined : getScreen(n, { version })))
  useEffect(() => {
    let isOver = false
    const request = ask()
    if (request) tell(id, null)
    request?.then(
      (view) => { if (!isOver) setIts({ html, view }) },
      (why: unknown) => {
        if (isOver) return
        const says = why instanceof Error ? why.message : String(why)
        setIts(says)
        // The version before is still in the frame, and nobody should point at that.
        tell(id, null, says)
      },
    )
    return () => { isOver = true }
  }, [html, turn, id])
  const css = useMemo(() => cssOf(look, dark), [look, dark])
  useEffect(() => {
    const doc = frame.current
    if (loads === 0 || !doc || typeof its !== 'object') return
    if (its.html !== html || its.view.version !== version) return
    fill(doc, its.view.html, css, dark)
    const originals = new Map<ScreenPart, ScreenPart>()
    const parts = its.view.parts.map((saved) => {
      const part = { ...saved }
      originals.set(part, saved)
      return part
    })
    try {
      if (draft) preview(doc, draft.edits, parts)
    } catch (why) {
      fill(doc, its.view.html, css, dark)
      tell(id, null, why instanceof Error ? why.message : 'Couldn’t show these changes. Undo the last change.')
      return
    }
    const links = [...new Set([...doc.querySelectorAll('[data-go]')].map((node) => screenKey(node.getAttribute('data-go') ?? '')).filter(Boolean))]
    tell(id, { html: its.html, links, draft, view: its.view, parts: new Map(parts.map((part) => [part.path, part])), originals, doc })
  }, [loads, its, css, dark, id, draft, html, version])
  useEffect(() => () => { tell(id, null) }, [id])
  return (
    <>
      <ClosedFrame onLoad={(doc) => { frame.current = doc; setLoads((n) => n + 1) }} />
      {typeof its === 'string' && <p><Words>{`This screen didn’t load. ${its}`}</Words></p>}
    </>
  )
}

export function copyScreen(canvas: number, thing: number) {
  copyLater('the screen link', Promise.resolve(`${canvasHref(canvas)}?screen=${String(thing)}`))
}

interface PreviewOptions {
  canvas: number
  onCheck: (thing: CanvasThing, fromMenu?: boolean) => void
  previewOff: string | undefined
  onPreview: (thing: CanvasThing, play: boolean, fromMore?: boolean) => void
}

export function PreviewLines({ canvas, thing, onCheck, previewOff, onPreview, fromMore = false }: PreviewOptions & { thing: CanvasThing; fromMore?: boolean }) {
  const title = fromMore ? `Play from ${nameOf(thing).name}` : 'Play'
  return <>
    <MenuItem icon="play" off={previewOff} text={title} onAction={() => { onPreview(thing, true, fromMore) }}><Words>{title}</Words></MenuItem>
    <MenuItem icon="beside" off={previewOff} onAction={() => { onPreview(thing, false, fromMore) }}>Compare widths</MenuItem>
    <MenuItem icon="check" onAction={() => { onCheck(thing, true) }}>Check</MenuItem>
    <MenuItem icon="link" onAction={() => { copyScreen(canvas, thing.n) }}>Copy screen link</MenuItem>
  </>
}

/** What each screen is called and who made it, above it, with what can be done with all of it. */
export function ScreenLabels({ places, checkOf, onCheck, notes, onScreen, people, row, acknowledged, isMarking, versions, broken, noPick, onAgain, selected, far, canvas, previewOff, onPreview, onSelect, onVersions, onOpinions, onCompare, onDark, onPick, built, onBuild, askable, drafting, onInstead, onStop, onClear, onNotes, off, readOnly }: PreviewOptions & Pick<ComponentProps<typeof Waits>, 'drafting' | 'onInstead' | 'onStop'> & {
  places: readonly Place[]
  checkOf: (thing: CanvasThing) => string
  notes: readonly CanvasNote[]
  onScreen: (area: Area) => Area
  people: People
  /** With the design that was picked, and whether it was changed since. */
  row: CanvasRow
  acknowledged: boolean
  /** The issue that was made of the design. */
  built: { issue: string; href: string } | null
  onBuild: () => void
  askable: readonly Askable[]
  /** Somebody says what a note is on. Nothing here can be pressed then, and another bar stands at the bottom. */
  isMarking: boolean
  versions: ReadonlyMap<string, Shown>
  /** Why some didn't load. */
  broken: ReadonlyMap<string, string>
  /** Why one of them can’t be picked yet. */
  noPick: (thing: CanvasThing) => string | undefined
  onAgain: (id: string) => void
  selected: string | undefined
  far: boolean
  onSelect: (id: string) => void
  onVersions: (thing: CanvasThing) => void
  onOpinions: (thing: CanvasThing) => void
  /** Beside an earlier version, or beside another idea. */
  onCompare: (thing: CanvasThing) => void
  onDark: (id: string, isDark: boolean) => void
  onPick: (thing: CanvasThing) => void
  onClear: () => void
  onNotes: () => void
  off: string | undefined
  readOnly: string | undefined
}) {
  const canChoose = places.filter(({ thing }) => typeof thing.screen?.html === 'number').length > 1
  return places.map(({ thing, shape }) => {
    const { x, y, w, h } = onScreen(placeOf(shape))
    const isPicked = thing.n === row.picked?.thing
    const isChanged = isPicked && row.picked_now?.changed === true
    const [dark, onOther] = [isDark(shape), () => { onDark(thing.id, !isDark(shape)) }]
    const other = dark ? 'Show in light mode' : 'Show in dark mode'
    // On a screen that is far away there is only room for one button, so the menu has it then.
    const compact = far || w < 110
    if (compact && selected !== thing.id && !broken.has(thing.id)) return null
    const hasRoom = !compact && w >= 230
    const mark = thing.screen
    const { name } = nameOf(thing)
    const hasOlder = versions.get(thing.id)?.view.versions.some(({ version }) => version !== mark?.version) === true
    const by = mark?.waits_for ?? mark?.ended?.who ?? mark?.by ?? null
    // What agents wrote on it by themselves, in one line. Each note leads to its spot in "Notes".
    const said = notes.filter((note) => note.author !== 'owner' && note.state !== 'settled' && note.pin.canvas.spot.on[0]?.thing === thing.n)
    const authors = [...new Set(said.map(({ author }) => author))]
    return (
      <div key={thing.id} data-screen={thing.n}>
        <div className="canvas-label" style={{ left: x, top: y, maxWidth: Math.max(w + 24, 150) }}>
          {!compact && by !== null && <Face who={by} people={people} size={28} />}
          {!compact && <Button look="plain" label={`Select ${name}${isChanged && !acknowledged ? ', changed since you picked it' : pickedSaid(isPicked, row, acknowledged)}`} onPress={() => { onSelect(thing.id) }}>
            <span className="canvas-label-words">
              <strong><Words>{name}</Words></strong>
              {mark && <span>{mark.html === null ? <WaitSays {...{ mark, people }} /> : <Words>{`Version ${String(versions.get(thing.id)?.view.version ?? mark.version)}${hasRoom ? pickedSaid(isPicked, row, acknowledged) : ''}`}</Words>}</span>}
              {isGone(thing) && <span>Design not available</span>}
            </span>
          </Button>}
          {!compact && isPicked && !isChanged && <Icon name="check" size={18} color="done" />}
          {typeof mark?.html === 'number' && hasRoom && <IconButton icon={dark ? 'sun' : 'moon'} label={`${other}: ${name}`} size={28} off={readOnly} onPress={onOther} />}
          {typeof mark?.html === 'number' && (
            <Menu label={`More about ${name}`} width={250} button={<IconButton icon="more" label={`More about ${name}`} size={28} />}>
              <PreviewLines {...{ canvas, thing, onCheck, previewOff, onPreview }} />
              <MenuRule />
              <MenuItem icon="mock" off={readOnly ?? off} onAction={() => { onVersions(thing) }}>Ask for alternatives…</MenuItem>
              <MenuItem icon="crew" off={readOnly ?? off} onAction={() => { onOpinions(thing) }}>Ask for opinions…</MenuItem>
              {isPicked && built === null && <MenuItem icon="mine" off={readOnly ?? off} onAction={onBuild}>Build this…</MenuItem>}
              {isPicked && <MenuItem icon="undo" off={readOnly ?? off} onAction={onClear}>Clear design choice</MenuItem>}
              {(!isPicked || isChanged || !row.picked?.kept) && <MenuItem icon="check" off={readOnly ?? off ?? noPick(thing)} onAction={() => { onPick(thing) }}>{isPicked ? 'Pick this version…' : 'Pick this design…'}</MenuItem>}
              <MenuRule />
              {!hasRoom && <MenuItem icon={dark ? 'sun' : 'moon'} off={readOnly} onAction={onOther}>{other}</MenuItem>}
              <MenuItem icon="beside" off={previewOff ?? (hasOlder || canChoose ? undefined : 'This is the only version')} onAction={() => { onCompare(thing) }}>{hasOlder ? 'Compare versions…' : 'Compare with an alternative…'}</MenuItem>
            </Menu>
          )}
        </div>
        {!isMarking && (!compact || broken.has(thing.id)) && <div className="canvas-below" style={{ left: x, top: y + h, width: Math.max(w, 150) }}>
          {mark?.html === null && <Waits {...{ thing, name, mark, notes, people, askable, drafting, onInstead, onStop }} off={readOnly ?? off} />}
          {broken.has(thing.id) && <Button size="small" icon="undo" label={`Try again: ${name}`} off={off} onPress={() => { onAgain(thing.id) }}>Try again</Button>}
          {typeof mark?.html === 'number' && <Button size="small" look="quiet" onPress={() => { onCheck(thing) }}>{checkOf(thing)}</Button>}
          {isChanged && !acknowledged && <Button size="small" icon="beside" label={`Changed since you picked it. Compare ${name} with your choice`} off={previewOff} onPress={() => { onCompare(thing) }}>Changed since you picked it</Button>}
          {canChoose && !isPicked && !broken.has(thing.id) && typeof mark?.html === 'number' && <Button size="small" label={`Pick this design… ${name}`} off={readOnly ?? off ?? noPick(thing)} onPress={() => { onPick(thing) }}>Pick this design…</Button>}
          {isPicked && typeof mark?.html === 'number' && !broken.has(thing.id) && (built
            ? <Button size="small" icon="mine" href={built.href} label={`Open issue ${built.issue}, based on ${name}`}>{built.issue}</Button>
            : <Button size="small" look="primary" label={`Build this… ${name}`} off={readOnly ?? off} onPress={onBuild}>Build this…</Button>)}
          {said.length > 0 && <Button size="small" look="quiet" icon="comment" onPress={onNotes}>{`${counted(said.length, 'note')} from ${authors.length === 1 ? authors[0] ?? '' : counted(authors.length, 'agent')}`}</Button>}
        </div>}
      </div>
    )
  })
}
