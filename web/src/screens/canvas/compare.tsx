import { useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Ago } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { PageHead } from '../../parts/page-head.tsx'
import { Picker, type PickerChoice } from '../../parts/picker.tsx'
import { whoIs } from '../../parts/notes/said.ts'
import type { Area } from '../../wire/Area.ts'
import type { CanvasChange } from '../../wire/CanvasChange.ts'
import type { CanvasRow } from '../../wire/CanvasRow.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { CanvasView } from '../../wire/CanvasView.ts'
import type { PickedAs } from '../../wire/PickedAs.ts'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import type { ScreenView } from '../../wire/ScreenView.ts'
import { Problem, useSending } from '../panes/sending.tsx'
import { counted } from '../said/said.ts'
import { changeSaid } from './changes.tsx'
import { screenDifferences, signAt, thingDifferences, type Difference, type Page } from './differences.ts'
import { areaOfPart, cssOf, fill } from './frames.ts'
import { around } from './marks.ts'
import { nameOf } from './said.ts'
import { coverOutside } from './preview.tsx'
import { ClosedFrame, type GetScreen, type Shown } from './screens.tsx'
import { Sketch } from './sketch.tsx'
import { Zoom } from './tools.tsx'
import { versionMarks, versionSaid, type VersionMark } from './versions.ts'
import './compare.css'

// Two of something beside each other, at one scale, with what is different between them. A version is the
// same screen later, and another idea is a screen of its own: both go here, and so do two states of the canvas.

/** One version of one screen. `asPicked`: with the size, the mode and the styles that it was picked with. */
export interface ScreenSide {
  thing: number
  version: number
  asPicked?: boolean
}
/** What an agent wrote when it made the change that is shown. */
export interface Said {
  who: string
  text: string
}
export type Comparing =
  | { what: 'screens'; from: ScreenSide; to: ScreenSide; said?: Said | undefined }
  /** States of the canvas, by the number of the change. `null` is how it is now. `only`: what it is about. */
  | { what: 'canvas'; from: number; to: number | null; only?: readonly number[] | undefined; said?: Said | undefined }

/** Exactly what would be picked, if somebody picks this side. */
export type ToPick = Pick<PickedAs, 'version' | 'size' | 'dark' | 'look'>

interface Props {
  comparing: Comparing
  canvas: CanvasRow
  parent: { name: string; href: string } | undefined
  /** What is on the canvas now. */
  things: readonly CanvasThing[]
  changes: readonly CanvasChange[]
  /** The change that `things` are at. */
  change: number
  screens: ReadonlyMap<string, Shown>
  /** What the shape of a thing notes: the names of its versions. */
  customOf: (thing: number) => unknown
  look: ProjectLook | null
  drafting: Drafting
  getScreen: GetScreen
  getCanvas: (change: number) => Promise<CanvasView>
  getPicture: (sha: string) => Promise<Blob>
  onCompare: (to: Comparing) => void
  onPick: (thing: number, as: ToPick) => void
  onRestore: (thing: number, version: number, seen: number) => Promise<unknown>
  onBringBack: (to: number, seen: number) => Promise<unknown>
  onMark: (thing: number, version: number, mark: VersionMark) => void
  onClose: () => void
  returnTo: () => HTMLElement | null | undefined
  off: string | undefined
  readOnly: string | undefined
}

const keyOf = ({ thing, version, asPicked }: ScreenSide) => `${String(thing)} ${String(version)}${asPicked ? ' picked' : ''}`

export function Compare(props: Props) {
  const { comparing, canvas, parent, onClose, returnTo, things } = props
  const own = useGoesAway<HTMLDivElement>(returnTo)
  const [full, setFull] = useState(false)
  useLayoutEffect(() => full ? coverOutside(own.current) : undefined, [full, own])
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => { own.current?.focus() })
    return () => { cancelAnimationFrame(frame) }
  }, [own])
  const nameIn = (n: number) => {
    const thing = things.find((one) => one.n === n)
    return thing ? nameOf(thing).name : canvas.picked?.thing === n ? canvas.picked.name : `#${String(n)}`
  }
  const isOne = comparing.what === 'screens' && comparing.from.thing === comparing.to.thing
  const title = comparing.what === 'canvas' ? `${canvas.title}, then and now` : isOne ? nameIn(comparing.to.thing) : `${nameIn(comparing.from.thing)} and ${nameIn(comparing.to.thing)}`
  const head = (choosers: ReactNode) => (
    <PageHead title={title} {...(parent && { behind: parent })}>
      {choosers}
      <Button look="primary" onPress={onClose}>Done</Button>
      <IconButton icon="whole" label={full ? 'Leave full screen' : 'Full screen'} aria-pressed={full} onPress={() => { setFull(!full) }} />
    </PageHead>
  )
  return (
    <div ref={own} className="canvas-over canvas-compare" data-full={full || undefined} tabIndex={-1} role="region" aria-label="Side by side"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented && event.currentTarget.contains(event.target as Node)) {
          event.stopPropagation()
          event.preventDefault()
          onClose()
        }
      }}>
      {comparing.what === 'screens'
        ? <TwoScreens {...props} {...{ comparing, head, nameIn }} />
        : <TwoStates {...props} {...{ comparing, head }} />}
    </div>
  )
}

interface Row {
  id: string
  says: string
}
/** What differs, with its numbers, and below it what can be done. */
function Panel({ rows, isReady, chosen, onChoose, nothing, said, above, below, foot }: {
  rows: readonly Row[]
  isReady: boolean
  chosen: string | null
  onChoose: (id: string | null) => void
  nothing: string
  said: Said | undefined
  above?: ReactNode
  below?: ReactNode
  foot: ReactNode
}) {
  return (
    <aside className="canvas-side" aria-label="What changed">
      <div className="canvas-side-body canvas-differences" tabIndex={-1}>
        {above}
        {said && <div className="canvas-said"><strong><Words>{whoIs(said.who)}</Words></strong><p><Words>{said.text}</Words></p></div>}
        <h2 role="status">{isReady ? counted(rows.length, 'difference') : 'Loading…'}</h2>
        {isReady && rows.length === 0 && <p>{nothing}</p>}
        <LongList label="Differences" rows={rows} first={12} step={20} chosen={(row) => row.id === chosen}>
          {(shown) => shown.map((row) => (
            <div key={row.id} data-key={row.id}>
              <Button look="plain" aria-pressed={row.id === chosen} onPress={() => { onChoose(row.id === chosen ? null : row.id) }}>
                <span className="canvas-difference" aria-hidden="true">{rows.indexOf(row) + 1}</span>
                <span><Words>{row.says}</Words></span>
              </Button>
            </div>
          ))}
        </LongList>
        {below}
      </div>
      {foot && <div className="canvas-side-does">{foot}</div>}
    </aside>
  )
}

/** Both papers in one place that scrolls, so they move and zoom together. */
function Stage({ sizes, children }: { sizes: readonly [{ w: number; h: number }, { w: number; h: number }]; children: (scale: number) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState({ w: 0, h: 0 })
  const [zoom, setZoom] = useState<number | null>(null)
  useLayoutEffect(() => {
    const here = box.current
    if (!here) return
    const sees = new ResizeObserver(() => { setRoom({ w: here.clientWidth, h: here.clientHeight }) })
    sees.observe(here)
    return () => { sees.disconnect() }
  }, [])
  const [one, other] = sizes
  const fits = Math.min(1, (room.w - 88) / Math.max(1, one.w + other.w), (room.h - 96) / Math.max(1, one.h, other.h))
  const scale = zoom ?? Math.max(0.1, fits)
  return (
    <div className="canvas-compare-stage">
      <div ref={box} className="canvas-ground canvas-stage" tabIndex={0} role="region" aria-label="Both screens">
        <div className="canvas-pair">{room.w > 0 && children(scale)}</div>
      </div>
      <Zoom zoom={scale} onZoom={(to) => { setZoom(Math.min(4, Math.max(0.1, to))) }} onAll={() => { setZoom(null) }} />
    </div>
  )
}

interface Sign {
  id: string
  number: number
  area: Area | null
}
/** The signs of the differences on one of the two. `far`: past the first lines only the chosen one has one. */
function Signs({ signs, chosen, scale, onChoose }: { signs: readonly Sign[]; chosen: string | null; scale: number; onChoose: (id: string) => void }) {
  const ring = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    ring.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [chosen])
  return signs.map(({ id, number, area }) => {
    if (!area || (number > 12 && id !== chosen)) return null
    const { x, y } = signAt(area)
    return (
      <span key={id}>
        {id === chosen && <span ref={ring} className="canvas-ring" data-chosen style={{ left: area.x * scale - 3, top: area.y * scale - 3, width: area.w * scale + 6, height: area.h * scale + 6 }} />}
        {/* The list says all of it. This is for a hand that is at the picture. */}
        <span className="canvas-difference" aria-hidden="true" style={{ left: x * scale, top: y * scale }} onPointerUp={() => { onChoose(id) }}>{number}</span>
      </span>
    )
  })
}

// ---- Two versions, or two ideas ----

type Asked = { key: string; view: ScreenView } | { key: string; problem: string }
/** The page of one side. The answer for the right one says which part is which at the left. */
function useSide(side: ScreenSide, beside: ScreenSide | null, getScreen: GetScreen, turn: number) {
  const key = `${keyOf(side)}|${beside ? `${String(beside.thing)} ${String(beside.version)}` : ''}|${String(turn)}`
  const [its, setIts] = useState<Asked>()
  const ask = useEffectEvent(() => getScreen(side.thing, { version: side.version, ...(beside && { beside: [beside.thing, beside.version] as const }) }))
  useEffect(() => {
    let isOver = false
    ask().then(
      (view) => { if (!isOver) setIts({ key, view }) },
      (why: unknown) => { if (!isOver) setIts({ key, problem: why instanceof Error ? why.message : String(why) }) },
    )
    return () => { isOver = true }
  }, [key])
  return its?.key === key ? its : undefined
}

interface Ready extends Page {
  key: string
}
type Shows = (Ready & { as: ToPick }) | undefined
function Paper({ id, view, css, dark, size: [w, h], scale, title, onReady, children }: {
  id: string
  view: ScreenView
  css: string
  dark: boolean
  size: readonly [number, number]
  scale: number
  title: string
  onReady: (ready: Ready) => void
  children: ReactNode
}) {
  const [doc, setDoc] = useState<Document>()
  const [grown, setGrown] = useState<{ id: string; h: number }>()
  const tell = useEffectEvent(onReady)
  const high = grown?.id === id ? grown.h : h
  useEffect(() => {
    if (!doc) return
    let isOver = false
    fill(doc, view.html, css, dark)
    Promise.all([doc.fonts.ready, ...[...doc.images].map((one) => one.decode().catch(() => undefined))]).then(() => {
      if (isOver) return
      // All of a long page shows, so that no difference is out of sight. Then it is measured as it stands.
      const all = Math.max(h, doc.documentElement.scrollHeight)
      setGrown({ id, h: all })
      requestAnimationFrame(() => { requestAnimationFrame(() => { if (!isOver) tell({ key: id, doc, view }) }) })
    }, () => undefined) // Neither of the two ever fails.
    return () => { isOver = true }
  }, [doc, view, css, dark, h, id])
  return (
    <div className="canvas-compare-paper" style={{ width: w * scale, height: high * scale }}>
      <div className="canvas-page" inert data-is={dark ? 'dark' : 'light'} style={{ width: w, height: high, '--zoom': scale, transform: `scale(${String(scale)})` } as CSSProperties}>
        <ClosedFrame title={title} onLoad={setDoc} />
      </div>
      {children}
    </div>
  )
}

function TwoScreens({ comparing, head, nameIn, canvas, things, screens, customOf, look, drafting, getScreen, onCompare, onPick, onRestore, onMark, onClose, off, readOnly }: Omit<Props, 'comparing'> & {
  comparing: Extract<Comparing, { what: 'screens' }>
  head: (choosers: ReactNode) => ReactNode
  nameIn: (n: number) => string
}) {
  const { from, to, said } = comparing
  const { picked, picked_now: pickedNow } = canvas
  const [turn, again] = useState(0)
  const [chosen, choose] = useState<string | null>(null)
  const sides = [useSide(from, null, getScreen, turn), useSide(to, from, getScreen, turn)] as const
  /** What stands in the frames, with how it was put there. */
  const [ready, setReady] = useState<readonly [Shows, Shows]>([undefined, undefined])
  const [restoring, restore] = useState<{ version: number; seen: number; next: number } | null>(null)
  const [naming, name] = useState<number | null>(null)
  const kept = picked?.kept
  const isPick = ({ thing, version }: ScreenSide) => picked?.thing === thing && kept?.version === version
  const thingAt = (n: number) => things.find((one) => one.n === n)
  const currentOf = (n: number) => thingAt(n)?.screen?.version
  const currentView = (n: number) => { const thing = thingAt(n); return thing && screens.get(thing.id)?.view }

  const shownAs = [from, to].map((side, i) => {
    const its = sides[i]
    if (!its || 'problem' in its) return null
    const as: ToPick = side.asPicked && kept && isPick(side)
      ? { version: side.version, size: kept.size, dark: kept.dark, ...(kept.look && { look: kept.look }) }
      : { version: side.version, size: its.view.stood?.size ?? [390, 844], dark: its.view.stood?.dark === true, ...(look && { look }) }
    return { as, view: its.view, css: cssOf(as.look, as.dark) }
  })
  const ids = [from, to].map((side, i) => `${keyOf(side)} ${shownAs[i]?.css ?? ''} ${String(shownAs[i]?.as.size)} ${String(turn)}`)
  const [left, right] = [ready[0]?.key === ids[0] ? ready[0] : undefined, ready[1]?.key === ids[1] ? ready[1] : undefined]
  const differences = useMemo((): Difference[] | null => {
    if (!left || !right?.view.beside) return null
    const [leftAs, rightAs] = [left.as, right.as]
    const whole = (id: string, says: string) => ({ id, says, before: '', after: '' })
    const [was, now] = [leftAs.size.join(' × '), rightAs.size.join(' × ')]
    return [
      ...(was === now ? [] : [whole('size', `The size was ${was} and is ${now} now.`)]),
      ...(leftAs.dark === rightAs.dark ? [] : [whole('mode', rightAs.dark ? 'It is in dark mode now.' : 'It is in light mode now.')]),
      ...(JSON.stringify(leftAs.look ?? null) === JSON.stringify(rightAs.look ?? null) ? [] : [whole('look', 'The project’s styles changed.')]),
      ...screenDifferences(left, right),
    ]
  }, [left, right])

  const marksOf = (n: number) => versionMarks(customOf(n))
  const choicesFor = (side: ScreenSide): PickerChoice<string>[] => {
    const versions = [...(sides.flatMap((its) => (its && 'view' in its && its.view.thing === side.thing ? [its.view] : []))[0]?.versions ?? currentView(side.thing)?.versions ?? [])].reverse()
    const isOne = from.thing === to.thing
    const own = versions.map(({ version, by }) => ({
      id: keyOf({ thing: side.thing, version }), name: versionSaid(version, marksOf(side.thing)), note: whoIs(by),
      group: isOne ? 'Versions' : `Versions of ${nameIn(side.thing)}`, ...(marksOf(side.thing)[String(version)]?.star && { icon: 'star' as const }),
    }))
    const pick = picked && kept?.version ? [{ id: keyOf({ thing: picked.thing, version: kept.version, asPicked: true }), name: `${picked.name}, version ${String(kept.version)}`, note: 'As you picked it', group: 'Your pick' }] : []
    const others = things.flatMap((one) => (one.n === side.thing || !one.screen?.html ? [] : [{ id: keyOf({ thing: one.n, version: one.screen.version }), name: nameOf(one).name, note: `Version ${String(one.screen.version)}`, group: 'Other ideas' }]))
    const all = [...own, ...pick, ...others]
    return all.some(({ id }) => id === keyOf(side)) ? all : [{ id: keyOf(side), name: versionSaid(side.version, marksOf(side.thing)), group: nameIn(side.thing) }, ...all]
  }
  const sideOf = (id: string): ScreenSide => {
    const [thing = '', version = '', asPicked] = id.split(' ')
    return { thing: Number(thing), version: Number(version), ...(asPicked && { asPicked: true }) }
  }
  const change = (next: { from?: ScreenSide; to?: ScreenSide }) => {
    const [left, right] = [next.from ?? from, next.to ?? to]
    // A frame that goes takes its page along. One that stays won’t tell again that it is ready.
    const isSame = keyOf(left) === keyOf(from)
    const stays = keyOf(right) === keyOf(to) && left.thing === from.thing && left.version === from.version
    setReady((was) => [isSame ? was[0] : undefined, stays ? was[1] : undefined])
    choose(null)
    onCompare({ what: 'screens', from: left, to: right })
  }
  const chooser = (side: ScreenSide, label: string, onChange: (to: ScreenSide) => void) => {
    const choices = choicesFor(side)
    return <Picker label={label} width={280} caret none="Choose" says={from.thing === to.thing && !side.asPicked ? `Version ${String(side.version)}` : `${nameIn(side.thing)}, version ${String(side.version)}`}
      search={choices.length > 12 ? 'Find a version or an idea' : undefined} nothing="Nothing matches." choices={choices} value={keyOf(side)} onChange={(id) => { onChange(sideOf(id)) }} />
  }
  const isOne = from.thing === to.thing
  const current = currentOf(from.thing)
  const canRestore = isOne && current !== undefined && from.version !== current
  const versions = isOne ? [...(sides[0] && 'view' in sides[0] ? sides[0].view.versions : [])].reverse() : []
  const rows = differences ?? []
  const problem = sides.flatMap((its) => (its && 'problem' in its ? [its.problem] : []))[0]
  const isChanged = pickedNow?.changed === true && picked && [from, to].some(isPick)
  /** The one at the right, if somebody can now choose between it and their pick. */
  const pickRight = isChanged && isOne && isPick(from) && !(isPick(to) && to.asPicked) ? shownAs[1]?.as : undefined
  const sizes = [0, 1].map((i) => { const [w = 390, h = 844] = shownAs[i]?.as.size ?? []; return { w, h } }) as unknown as readonly [{ w: number; h: number }, { w: number; h: number }]
  return (
    <>
      {head(<>
        {chooser(from, 'Left side', (side) => { change({ from: side }) })}
        <span className="canvas-compare-to">{isOne ? 'to' : 'and'}</span>
        {chooser(to, 'Right side', (side) => { change({ to: side }) })}
      </>)}
      <div className="canvas-body">
        {problem !== undefined ? (
          <div className="canvas-compare-stage"><div className="canvas-ground canvas-stage"><div role="status"><p>This didn’t load. <Words>{problem}</Words></p><Button onPress={() => { again(turn + 1) }}>Try again</Button></div></div></div>
        ) : (
          <Stage sizes={sizes}>{(scale) => [from, to].map((side, i) => {
            const its = shownAs[i]
            const id = ids[i] ?? ''
            const page = i === 0 ? left : right
            const mine = isPick(side) && (side.asPicked === true || pickedNow?.changed === false || pickedNow?.version !== side.version)
            const made = its?.view.versions.find(({ version }) => version === side.version)
            const title = `${isOne ? '' : `${nameIn(side.thing)}, `}${isOne ? versionSaid(side.version, marksOf(side.thing)) : `version ${String(side.version)}`}`
            return (
              <section key={i} className="canvas-column" aria-label={title}>
                <header>
                  <strong><Words>{title}</Words></strong>
                  <span>{mine && 'Picked · '}{made && <Ago at={made.at} short />}</span>
                  {its && !mine && thingAt(side.thing) && <Button size="small" look="quiet" label={`Pick ${title}…`} off={readOnly ?? off} onPress={() => { onPick(side.thing, its.as) }}>Pick this one…</Button>}
                </header>
                {its ? (
                  <Paper key={i} id={id} view={its.view} css={its.css} dark={its.as.dark} size={its.as.size} scale={scale} title={title} onReady={(page) => { const now = { ...page, as: its.as }; setReady((was) => (i === 0 ? [now, was[1]] : [was[0], now])) }}>
                    <Signs chosen={chosen} scale={scale} onChoose={choose} signs={rows.map((row, at) => {
                      const path = i === 0 ? row.before : row.after
                      return { id: row.id, number: at + 1, area: page && path !== null ? areaOfPart(page.doc, path) : null }
                    })} />
                  </Paper>
                ) : <p role="status">Loading screen…</p>}
              </section>
            )
          })}</Stage>
        )}
        <Panel
          rows={rows}
          isReady={differences !== null}
          {...{ chosen, said }}
          onChoose={choose}
          nothing={from.version === to.version && isOne ? 'Both sides show the same version. Choose another one above.' : 'Nothing you can see is different.'}
          above={isChanged && <div className="canvas-since" role="status">
            <strong>Changed since you picked it</strong>
            <p><Words>{`You picked version ${String(kept?.version)}${picked.why === '' ? '. It stays picked until you choose another one.' : `: ${picked.why}`}`}</Words></p>
          </div>}
          below={versions.length > 1 && <>
            <h2>Versions</h2>
            <LongList label="Versions" rows={versions} keyOf={({ version }) => version} step={20} chosen={({ version }) => version === from.version || version === to.version}>
              {(shown) => shown.map(({ version, by, at }) => {
                const mark = marksOf(from.thing)[String(version)] ?? {}
                return (
                  <div key={version} data-key={version} className="canvas-version">
                    <Button look="plain" label={`Show ${versionSaid(version, marksOf(from.thing))} on the left`} aria-pressed={version === from.version} onPress={() => { change({ from: { thing: from.thing, version } }) }}>
                      <span>
                        <strong><Words>{versionSaid(version, marksOf(from.thing))}</Words></strong>
                        <small><Words>{whoIs(by)}</Words>{' · '}<Ago at={at} short />{isPick({ thing: from.thing, version }) && ' · Picked'}{version === current && ' · On the canvas'}</small>
                      </span>
                    </Button>
                    <IconButton icon="star" size={28} label={`${mark.star ? 'Remove the star from' : 'Star'} version ${String(version)}`} aria-pressed={mark.star === true} off={readOnly ?? (thingAt(from.thing) ? undefined : 'This screen isn’t on the canvas anymore.')} onPress={() => { onMark(from.thing, version, { ...mark, star: !mark.star }) }} />
                  </div>
                )
              })}
            </LongList>
          </>}
          foot={<>
            {pickRight && <Button onPress={onClose}>{`Keep version ${String(from.version)}`}</Button>}
            {pickRight && <Button look="primary" off={readOnly ?? off} onPress={() => { onPick(to.thing, pickRight) }}>{from.version === to.version ? `Pick version ${String(to.version)} as it is now…` : `Pick version ${String(to.version)}…`}</Button>}
            {!pickRight && isOne && thingAt(from.thing) && <Button off={readOnly} onPress={() => { name(from.version) }}>{`Name version ${String(from.version)}…`}</Button>}
            {!pickRight && canRestore && <Button off={readOnly ?? off} onPress={() => { restore({ version: from.version, seen: current, next: Math.max(...versions.map(({ version }) => version), current) + 1 }) }}>{`Restore version ${String(from.version)}…`}</Button>}
          </>}
        />
      </div>
      {restoring && <Restore {...restoring} name={nameIn(from.thing)} canvas={canvas} thing={from.thing} size={currentView(from.thing)?.stood?.size} was={shownAs[0]?.as} off={readOnly ?? off}
        onRestore={() => onRestore(from.thing, restoring.version, restoring.seen)}
        onDone={() => { restore(null); change({ from, to: { thing: from.thing, version: restoring.next } }) }} onClose={() => { restore(null) }} />}
      {naming !== null && <NameVersion version={naming} mark={marksOf(from.thing)[String(naming)] ?? {}} draft={`version ${String(from.thing)} ${String(naming)}`} drafting={drafting} off={readOnly}
        onName={(called) => { onMark(from.thing, naming, { ...marksOf(from.thing)[String(naming)], name: called }); name(null) }} onClose={() => { name(null) }} />}
    </>
  )
}

/** What comes back with an older version, and what doesn't. */
function Restore({ version, seen, next, name, canvas, thing, size, was, onRestore, onDone, onClose, off }: {
  version: number
  seen: number
  next: number
  name: string
  canvas: CanvasRow
  thing: number
  size: readonly [number, number] | undefined
  was: ToPick | undefined
  onRestore: () => Promise<unknown>
  onDone: () => void
  onClose: () => void
  off: string | undefined
}) {
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('restore')
  const close = () => { if (!isSending) onClose() }
  const hasPick = canvas.picked?.thing === thing
  return (
    <Dialog title={`Restore version ${String(version)} of ${name}?`} isOpen width={460} stays={isSending} onClose={close} actions={<>
      <Button isDisabled={isSending} onPress={close}>Cancel</Button>
      <Button look="primary" isPending={isSending} off={off} onPress={() => { send('restore', async () => { await onRestore() }, onDone) }}>Restore</Button>
    </>}>
      <div className="canvas-form canvas-returns">
        <p>{`It becomes version ${String(next)}. Version ${String(seen)} stays in the list.`}</p>
        <h3>Comes back</h3>
        <p>{`The text, layout and pictures of version ${String(version)}.`}</p>
        <h3>Stays as it is now</h3>
        <ul>
          <li>{size && was && size.join() !== was.size.join() ? `The size, ${size.join(' × ')}. Version ${String(version)} was ${was.size.join(' × ')}.` : 'The size and the place on the canvas.'}</li>
          <li>Light or dark mode, and the project’s styles.</li>
          <li>Notes, other screens and drawings.</li>
          {canvas.picked && <li>{hasPick && canvas.picked.kept?.version ? `Your pick, which stays at version ${String(canvas.picked.kept.version)}.` : 'Your pick.'}</li>}
        </ul>
        <Problem>{problem}</Problem>
      </div>
    </Dialog>
  )
}

function NameVersion({ version, mark, draft, drafting, onName, onClose, off }: { version: number; mark: VersionMark; draft: string; drafting: Drafting; onName: (name: string) => void; onClose: () => void; off: string | undefined }) {
  const text = drafting.drafts[draft]?.text ?? mark.name ?? ''
  const save = () => {
    drafting.putAway(draft, text)
    onName(text.trim())
  }
  return (
    <Dialog title={`Name version ${String(version)}`} isOpen width={420} onClose={onClose} actions={<>
      <Button onPress={onClose}>Cancel</Button>
      <Button look="primary" off={off} onPress={save}>Save</Button>
    </>}>
      <Field label="Name" hint="Leave it empty to remove the name." look="medium" autoFocus value={text} onChange={(to) => { drafting.write(draft, to) }} onKeyDown={({ key }) => { if (key === 'Enter' && off === undefined) save() }} />
    </Dialog>
  )
}

// ---- Two states of the canvas ----

type State = { key: string; things: readonly CanvasThing[] } | { key: string; problem: string }
function useCanvasAt(at: number | null, now: { things: readonly CanvasThing[]; change: number }, getCanvas: Props['getCanvas'], turn: number): State | undefined {
  const key = `${String(at)} ${String(turn)}`
  const [its, setIts] = useState<State>()
  const ask = useEffectEvent(getCanvas)
  useEffect(() => {
    if (at === null) return
    let isOver = false
    ask(at).then(
      ({ things }) => { if (!isOver) setIts({ key, things }) },
      (why: unknown) => { if (!isOver) setIts({ key, problem: why instanceof Error ? why.message : String(why) }) },
    )
    return () => { isOver = true }
  }, [at, key])
  if (at === null) return { key, things: now.things }
  return its?.key === key ? its : undefined
}
const placeIn = ({ body }: CanvasThing): Area => {
  const its = (typeof body === 'object' && body !== null && !Array.isArray(body) ? body : {}) as Record<string, unknown>
  const [x = 0, y = 0, w = 0, h = 0] = ['x', 'y', 'width', 'height'].map((key) => (typeof its[key] === 'number' ? its[key] : 0))
  return { x: Math.min(x, x + w), y: Math.min(y, y + h), w: Math.abs(w), h: Math.abs(h) }
}
const EDGE = 30

function TwoStates({ comparing, head, canvas, things, changes, change, look, getScreen, getCanvas, getPicture, onCompare, onBringBack, off, readOnly }: Omit<Props, 'comparing'> & {
  comparing: Extract<Comparing, { what: 'canvas' }>
  head: (choosers: ReactNode) => ReactNode
}) {
  const { from, to, only, said } = comparing
  const [turn, again] = useState(0)
  const [chosen, choose] = useState<string | null>(null)
  const [bringing, bring] = useState<{ seen: number; rows: Row[]; stays: number } | null>(null)
  const now = { things, change }
  const sides = [useCanvasAt(from, now, getCanvas, turn), useCanvasAt(to, now, getCanvas, turn)] as const
  const problem = sides.flatMap((its) => (its && 'problem' in its ? [its.problem] : []))[0]
  const [before, after] = sides.map((its) => (its && 'things' in its ? its.things : undefined))
  const rows = before && after ? thingDifferences(before, after).filter(({ id }) => !only || only.includes(Number(id))) : []
  const about = only && rows.length > 0 ? rows.flatMap((row) => [row.before, row.after]).flatMap((one) => (one ? [placeIn(one)] : [])) : [...(before ?? []), ...(after ?? [])].map(placeIn)
  const all = around(about.length > 0 ? about : [{ x: 0, y: 0, w: 400, h: 300 }])
  const area = { x: all.x - EDGE, y: all.y - EDGE, w: all.w + 2 * EDGE, h: all.h + 2 * EDGE }
  const title = (at: number | null) => (at === null ? 'Now' : at === 0 ? 'Before the first change' : `After change ${String(at)}`)
  const choices = [
    { id: -1, name: 'Now' },
    ...changes.toReversed().map((one) => ({ id: one.n, name: `Change ${String(one.n)}`, note: `${whoIs(one.by)} · ${changeSaid(one, changes)}` })),
    { id: 0, name: 'Before the first change' },
  ]
  const chooser = (label: string, at: number | null, onChange: (to: number | null) => void) => (
    <Picker label={label} width={320} caret none="Choose" search={choices.length > 12 ? 'Find a change' : undefined} nothing="No matching changes." choices={choices} value={at ?? -1} onChange={(id) => { onChange(id === -1 ? null : id) }} />
  )
  /** An older state asks for the version that it had, and not for what the screen shows now. */
  const pageOf = (list: readonly CanvasThing[]) => (n: number) => {
    const version = list.find((one) => one.n === n)?.screen?.version
    return version ? getScreen(n, { version }) : Promise.reject(new Error('That screen is empty.'))
  }
  const startBack = () => {
    if (!before) return
    // What was added since isn't touched, so it isn't among what comes back.
    const back = thingDifferences(before, things).filter((row) => row.before && !(row.after?.screen?.html && !row.before.screen?.html))
    bring({ seen: change, rows: back.map((row) => ({ id: row.id, says: row.says })), stays: things.filter((one) => !before.some(({ n }) => n === one.n)).length })
  }
  return (
    <>
      {head(<>
        {chooser('Left side', from, (at) => { choose(null); onCompare({ what: 'canvas', from: at ?? change, to }) })}
        <span className="canvas-compare-to">to</span>
        {chooser('Right side', to, (at) => { choose(null); onCompare({ what: 'canvas', from, to: at }) })}
      </>)}
      <div className="canvas-body">
        {problem !== undefined ? (
          <div className="canvas-compare-stage"><div className="canvas-ground canvas-stage"><div role="status"><p>This didn’t load. <Words>{problem}</Words></p><Button onPress={() => { again(turn + 1) }}>Try again</Button></div></div></div>
        ) : (
          <Stage sizes={[area, area]}>{(scale) => [before, after].map((list, i) => (
            <section key={i} className="canvas-column" aria-label={title(i === 0 ? from : to)}>
              <header><strong>{title(i === 0 ? from : to)}</strong></header>
              {list ? (
                <div className="canvas-compare-paper" style={{ width: area.w * scale, height: area.h * scale }}>
                  <Sketch things={list} frame={area} look={look} getPicture={getPicture} getScreen={pageOf(list)} />
                  <Signs chosen={chosen} scale={scale} onChoose={choose} signs={rows.map((row, at) => {
                    const one = i === 0 ? row.before : row.after
                    const its = one && placeIn(one)
                    return { id: row.id, number: at + 1, area: its ? { ...its, x: its.x - area.x, y: its.y - area.y } : null }
                  })} />
                </div>
              ) : <p role="status">Loading canvas…</p>}
            </section>
          ))}</Stage>
        )}
        <Panel rows={rows} isReady={before !== undefined && after !== undefined} {...{ chosen, said }} onChoose={choose} nothing="Nothing is different."
          foot={from > 0 && from < change && before && <Button icon="undo" off={readOnly ?? off} onPress={startBack}>Bring this back…</Button>} />
      </div>
      {bringing && <BringBack {...bringing} at={from} isStale={bringing.seen !== change} hasPick={canvas.picked !== null} off={readOnly ?? off} onBringBack={() => onBringBack(from, bringing.seen)}
        onDone={() => { bring(null); onCompare({ what: 'canvas', from, to: null }) }} onClose={() => { bring(null) }} onAgain={startBack} />}
    </>
  )
}

function BringBack({ at, rows, stays, isStale, hasPick, onBringBack, onDone, onClose, onAgain, off }: {
  at: number
  rows: readonly Row[]
  /** How many things were added since. */
  stays: number
  isStale: boolean
  hasPick: boolean
  onBringBack: () => Promise<unknown>
  onDone: () => void
  onClose: () => void
  onAgain: () => void
  off: string | undefined
}) {
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('back')
  const id = useId()
  const close = () => { if (!isSending) onClose() }
  const isOld = isStale && !isSending
  return (
    <Dialog title={`Bring back the canvas from change ${String(at)}?`} isOpen width={480} stays={isSending} onClose={close} actions={<>
      <Button isDisabled={isSending} onPress={close}>Cancel</Button>
      {isOld ? <Button look="primary" onPress={onAgain}>Show the new list</Button>
        : <Button look="primary" isPending={isSending} isDisabled={rows.length === 0} off={off} onPress={() => { send('back', async () => { await onBringBack() }, onDone) }}>Bring it back</Button>}
    </>}>
      <div className="canvas-form canvas-returns">
        {isOld && <p role="status">The canvas changed while this was open. Check the new list first.</p>}
        <p>This is one new change, and you can undo it.</p>
        <h3 id={id}>{rows.length === 0 ? 'Nothing to bring back' : `${counted(rows.length, 'thing')} will be as before`}</h3>
        <p>What you see here changed since then.</p>
        <LongList label="What comes back" rows={rows} first={6} step={20}>
          {(shown) => shown.map((row) => <p key={row.id} data-key={row.id}><Words>{row.says}</Words></p>)}
        </LongList>
        <h3>Stays as it is now</h3>
        <ul>
          {stays > 0 && <li>{`${counted(stays, 'thing')} added since then.`}</li>}
          <li>Every version of every screen, and your notes.</li>
          {hasPick && <li>Your pick.</li>}
        </ul>
        <Problem>{problem}</Problem>
      </div>
    </Dialog>
  )
}
