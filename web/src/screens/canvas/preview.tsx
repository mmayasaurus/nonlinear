import { preview } from './hand.ts'
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Button, IconButton } from '../../parts/button.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { NoteBody, NoteSign } from '../../parts/notes/notes.tsx'
import type { CanvasNote } from '../../parts/notes/said.ts'
import { PageHead } from '../../parts/page-head.tsx'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { On } from '../../wire/On.ts'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'
import { titledPart, type targetsOf } from './called.ts'
import { areaOfPart, cssOf, elementOf, fill, linkOf, partUnder, uniqueNames, widths } from './frames.ts'
import { placeOf } from './marks.ts'
import { nameOf } from './said.ts'
import { isDark } from './screen-picture.ts'
import { ClosedFrame, copyScreen, type Shown } from './screens.tsx'
import type { Shape } from './sync.ts'
import './preview.css'

interface Props {
  locate: { width: number; path: string | undefined; html: number } | undefined
  trail: number[] | null
  before: string | undefined
  targets: ReturnType<typeof targetsOf>
  onTravel: (trail: number[]) => void
  canvas: { id: number; title: string }
  parent: { name: string; href: string } | undefined
  thing: CanvasThing | undefined
  shape: Shape | undefined
  screen: Shown | undefined
  problem: string | undefined
  onAgain: () => void
  look: ProjectLook | null
  notes: readonly CanvasNote[]
  readOnly: string | undefined
  onNote: (on: On) => void
  onClose: () => void
  returnTo: () => HTMLElement | null | undefined
  children: ReactNode
}

// As with the guide over a page, Tab and VoiceOver skip what is covered.
// Menus live outside the shell, so they remain available in full screen.
export function coverOutside(preview: HTMLElement | null) {
  const covered: HTMLElement[] = []
  for (let child = preview; child?.parentElement && child.parentElement !== document.body; child = child.parentElement) {
    for (const sibling of child.parentElement.children) {
      if (sibling === child || !(sibling instanceof HTMLElement) || sibling.inert) continue
      sibling.inert = true
      covered.push(sibling)
    }
  }
  return () => { for (const sibling of covered) sibling.inert = false }
}

export function Preview({ canvas, parent, thing, shape, screen, problem, onAgain, onClose, returnTo, children, trail, before, onTravel, ...rest }: Props) {
  const own = useGoesAway<HTMLDivElement>(returnTo)
  const [full, setFull] = useState(false)
  useLayoutEffect(() => full ? coverOutside(own.current) : undefined, [full, own])
  const [again, restart] = useState(0)
  const length = trail?.length
  const writing = !!children
  const name = thing ? nameOf(thing).name : 'Screen'
  // The menu or note that just closed gives the focus back first.
  useLayoutEffect(() => {
    if (writing) return
    const frame = requestAnimationFrame(() => { own.current?.focus() })
    return () => { cancelAnimationFrame(frame) }
  }, [own, writing])
  // Here at once. A frame later it could take the focus from the next button while that is
  // being pressed, and the press would be lost.
  const travel = (to: number[]) => {
    own.current?.focus()
    onTravel(to)
  }
  return (
    <div ref={own} className="canvas-over" data-full={full || undefined} tabIndex={-1} role="region" aria-label={trail ? `Playing ${name}` : 'Compare widths'}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented && event.currentTarget.contains(event.target as Node)) {
          event.stopPropagation()
          event.preventDefault()
          onClose()
        }
      }}>
      <PageHead standalone actions={false} title={trail ? `Play · ${canvas.title}` : name} {...(parent && { behind: parent })}>
        {trail ? <>
          <Button isDisabled={trail.length <= 1 || writing} onPress={() => { travel(trail.slice(0, -1)) }}>Back</Button>
          <Button isDisabled={writing} onPress={() => { restart(again + 1); travel(trail.slice(0, 1)) }}>Start over</Button>
        </> : thing && <Button onPress={() => { copyScreen(canvas.id, thing.n) }}>Copy screen link</Button>}
        <Button look="primary" onPress={onClose}>{trail ? 'Exit Play · Esc' : 'Done'}</Button>
        <IconButton icon="whole" label={full ? 'Leave full screen' : 'Full screen'} aria-pressed={full} onPress={() => { setFull(!full) }} />
      </PageHead>
      <div className="canvas-ground canvas-stage">
        {thing && shape && screen && screen.html === thing.screen?.html
          ? trail ? <div className="canvas-playing" style={{ width: placeOf(shape).w }}>
              <Viewport key={`${String(screen.html)}-${String(length)}-${String(again)}`}
                {...{ name, w: Math.round(placeOf(shape).w), thing, screen, shape, ...rest }}
                before={before} play={(n) => { if (!writing) travel([...trail, n]) }} />
            </div> : <div className="canvas-widths" role="region" aria-label="Screen widths" tabIndex={0}
              onKeyDown={({ key, target, currentTarget, metaKey, ctrlKey, altKey }) => {
                // WebKit doesn't roll this row sideways by itself.
                if (target !== currentTarget || metaKey || ctrlKey || altKey) return
                if (key === 'ArrowLeft' || key === 'ArrowRight') currentTarget.scrollBy({ left: key === 'ArrowLeft' ? -80 : 80 })
              }}>
              {widths.map(({ name, w }) => <Viewport key={`${String(screen.html)}-${name}`} {...{ name, w, thing, screen, shape, ...rest }} />)}
            </div>
          : thing && shape && typeof thing.screen?.html === 'number'
            ? problem !== undefined
              ? <div role="status"><p>This screen didn’t load. <Words>{problem}</Words></p><Button onPress={onAgain}>Try again</Button></div>
              : <p role="status">Loading screen…</p>
            : <p role="status">This screen isn’t available. Return to the canvas and check the latest version.</p>}
        {trail && <span className="unseen" role="status" aria-live="polite" aria-atomic="true"><Words>{name}</Words></span>}
        {children}
      </div>
    </div>
  )
}

type ViewportProps = Pick<Props, 'locate' | 'notes' | 'onNote' | 'look' | 'readOnly' | 'targets'> & {
  play?: (n: number) => void
  before?: string | undefined
  name: string
  w: number
  thing: CanvasThing
  screen: Shown
  shape: Shape
}

/** The browser lays out the original page. Only its frame is scaled to fit the column.
    The scroll bar is ours, too. No pointer or key ever enters the document. */
function Viewport({ locate, name, w, thing, screen, shape, notes, onNote, look, readOnly, targets, play, before }: ViewportProps) {
  const box = useRef<HTMLDivElement>(null)
  const down = useRef<{ x: number; y: number; id: number } | null>(null)
  const [marking, mark] = useState(false)
  const [doc, loaded] = useState<Document>()
  const [scale, setScale] = useState(1)
  const [layout, measured] = useState<{ height: number; visible: ScreenPart[] }>({ height: 0, visible: [] })
  const { height, visible } = layout
  const { h } = placeOf(shape)
  const dark = isDark(shape)
  const css = cssOf(look, dark)
  const { view, draft, parts } = screen
  useLayoutEffect(() => {
    const here = box.current
    if (!doc || !here) return
    fill(doc, view.html, css, dark)
    if (draft) preview(doc, draft.edits, view.parts.map((part) => ({ ...part })))
    const measure = () => {
      setScale(here.clientWidth / w)
      const visible = [...parts.values()].filter((part) => {
        const el = elementOf(doc, part.path)
        return el && doc.defaultView?.getComputedStyle(el).visibility === 'visible' && areaOfPart(doc, part.path)
      })
      measured({ height: doc.documentElement.scrollHeight, visible })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(here)
    observer.observe(doc.body)
    measure()
    return () => { observer.disconnect() }
  }, [doc, view, draft, parts, css, dark, w])
  const focus = locate?.width === w && locate.html === screen.html
  const partAt = focus && doc && locate.path !== undefined ? areaOfPart(doc, locate.path) : null
  const top = partAt && doc ? partAt.y + doc.documentElement.scrollTop : 0
  useLayoutEffect(() => {
    const here = box.current
    if (!focus || !here || !height) return
    here.scrollIntoView({ block: 'nearest', inline: 'center' })
    here.scrollTop = top * scale - here.clientHeight / 3
  }, [focus, height, scale, top])
  const label = `${name} · ${String(w)} px`
  const note = (part?: ScreenPart) => {
    if ((readOnly !== undefined && readOnly !== '') || doc === undefined) return
    const at = part && areaOfPart(doc, part.path)
    if (part && !at) return
    mark(false)
    onNote({
      thing: thing.n, html: screen.html, preview: { width: w, version: view.version },
      within: { x: 0, y: 0, w: 1, h: 1 },
      ...(part && at && { part: { ...part, at: { ...at, y: at.y + doc.documentElement.scrollTop } } }),
    })
  }
  const playing = !!play
  const links = useMemo(() => {
    const linked = new Map<string, ScreenPart>()
    const destinations = new Map<string, CanvasThing>()
    const problems: string[] = []
    if (doc && playing) {
      const names = uniqueNames(doc)
      for (const part of visible) {
        const node = elementOf(doc, part.path)
        const go = node?.getAttribute('data-go')
        if (!node || !go) continue
        linked.set(part.path, part)
        const target = linkOf(node, part, names, targets)
        if (target === 'name') {
          problems.push(`Give ${titledPart(part)} a unique name to use its link.`)
        } else if (!target) {
          problems.push(`${titledPart(part)} can’t open “${go}”. ${target === null ? 'More than one screen has that name.' : 'Choose a screen on this canvas.'}`)
        } else destinations.set(part.path, target)
      }
    }
    return { linked, destinations, problems }
  }, [doc, playing, targets, visible])
  const here = notes.filter((one) => {
    const [on] = one.pin.canvas.spot.on
    return one.state !== 'settled' && one.found === 'sure' && on?.thing === thing.n && on.preview?.width === w && on.html === screen.html
  })
  const tall = Math.max(h, height) * scale
  return (
    <section className="canvas-column" aria-label={label}>
      <header>
        {play ? <div className="canvas-path">
          {before && <span><Words>{before}</Words> › </span>}<strong><Words>{name}</Words></strong>
        </div> : <><strong><Words>{name}</Words></strong> <span>{`${String(w)} px`}</span></>}
        {play && <Button size="small" look="quiet" off={readOnly} aria-pressed={marking} onPress={() => { mark(!marking) }}>{marking ? 'Cancel note' : 'Add note'}</Button>}
        <Menu label={`Add a note at ${label}`} search={visible.length >= 12 ? 'Find a part' : undefined} button={<IconButton icon="comment" off={readOnly} label={`Add a note at ${label}`} />}>
          <MenuItem id="screen" onAction={() => { note() }}>Whole screen</MenuItem>
          {visible.map((part) => <MenuItem key={part.path} id={part.path} text={titledPart(part)} onAction={() => { note(part) }}><Words>{titledPart(part)}</Words></MenuItem>)}
        </Menu>
      </header>
      <div className="canvas-scroll" data-takes-press ref={box} tabIndex={0} role="region" aria-label={`Preview at ${label}`}
        style={{ height: tall }} onScroll={({ currentTarget }) => {
          if (!doc || scale === 0) return
          const y = currentTarget.scrollTop
          doc.documentElement.scrollTo({ top: y / scale, behavior: 'instant' })
        }}
        onPointerDown={(event) => {
          down.current = { x: event.clientX, y: event.clientY, id: event.pointerId }
        }}
        onPointerCancel={() => { down.current = null }}
        onPointerUp={(event) => {
          const from = down.current
          down.current = null
          if (!from || from.id !== event.pointerId || Math.hypot(event.clientX - from.x, event.clientY - from.y) > 5) return
          const rect = doc?.defaultView?.frameElement?.getBoundingClientRect()
          if (!doc || !rect || event.button !== 0 || event.clientX < rect.left || event.clientX >= rect.right) return
          const part = partUnder(doc, play && !marking ? links.linked : parts, { x: (event.clientX - rect.x) / scale, y: (event.clientY - rect.y) / scale })
          if (play && !marking) {
            const target = part && links.destinations.get(part.path)
            if (target) play(target.n)
          } else note(part ?? undefined)
        }}>
        <div style={{ height: tall }}>
          <div className="canvas-paper" style={{ height: h * scale }}>
            <div className="canvas-page" inert data-is={dark ? 'dark' : 'light'} style={{ width: w, height: h, '--zoom': scale, transform: `scale(${String(scale)})` } as CSSProperties}>
              <ClosedFrame title={label} onLoad={loaded} />
            </div>
          </div>
          {play && !marking && doc && [...links.destinations].map(([path, target]) => {
            const part = links.linked.get(path)
            const at = areaOfPart(doc, path)
            return at && part && <span key={path} className="canvas-go" style={{ left: at.x * scale, top: (at.y + doc.documentElement.scrollTop) * scale, width: at.w * scale, height: at.h * scale }}>
              <Button look="plain" label={`${titledPart(part)}, go to ${target.name}`} onPress={() => { play(target.n) }}><span className="unseen"><Words>{target.name}</Words></span></Button>
            </span>
          })}
          {partAt && <span className="canvas-ring" data-chosen style={{ left: partAt.x * scale, top: top * scale, width: partAt.w * scale, height: partAt.h * scale }} />}
          {here.map((one) => {
            const part = one.pin.canvas.spot.on[0]?.part
            const at = doc && part && areaOfPart(doc, part.path)
            return at && <span key={one.id} className="canvas-pin" style={{ left: Math.min(w * scale - 14, (at.x + at.w) * scale), top: Math.max(14, (at.y + doc.documentElement.scrollTop) * scale) }}>
              <NoteSign number={one.id} state={one.state} found={one.found} size={30} isPin />
            </span>
          })}
        </div>
      </div>
      {marking && <p role="status">Choose a part, or use the note menu.</p>}
      {play && ((view.missing_links?.length ?? 0) > 0 || links.problems.length > 0) ? <div className="canvas-broken" role="status">
        {view.missing_links?.map((part) => <p key={part}><Words>{`The link on “${part}” is off. Check the part’s name and set or clear its destination.`}</Words></p>)}
        {links.problems.map((problem, i) => <p key={i}><Words>{problem}</Words></p>)}
      </div> : null}
      {here.length > 0 && <div className="canvas-width-notes">{here.map((one) => {
        const part = one.pin.canvas.spot.on[0]?.part
        return <article key={one.id}>
          <header><NoteSign number={one.id} state={one.state} found={one.found} /><strong><Words>{part ? titledPart(part) : view.name}</Words></strong><span><Words>{label}</Words></span></header>
          <NoteBody note={one.id} text={one.body} />
        </article>
      })}</div>}
    </section>
  )
}
