import { useEffect, useId, useRef, useState } from 'react'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import { around } from './marks.ts'
import type { Area } from '../../wire/Area.ts'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import type { ScreenView } from '../../wire/ScreenView.ts'
import { cssOf, isPhone, pictureOfHtml } from './frames.ts'
import { boxOf, inLayers, insideOf, layerOf, nameOf, typeOf, wordsOf } from './said.ts'

// A small picture of a canvas, for the lists of canvases. Drawn from what the server has, so it is always
// as new as the canvas. Excalidraw stays out of it: it is big, and only an open canvas needs it.

type Point = readonly [number, number]
/** What fills a small picture. */
export interface Fills {
  getPicture: (sha: string) => Promise<Blob>
  /** The HTML of a screen on this canvas. */
  getScreen: (thing: number) => Promise<ScreenView>
  look: ProjectLook | null
}
interface Drawn {
  thing: CanvasThing
  x: number
  y: number
  w: number
  h: number
  points: readonly Point[]
}

const number = (one: unknown) => (typeof one === 'number' && Number.isFinite(one) ? one : 0)
const bodyOf = ({ body }: CanvasThing) => (typeof body === 'object' && body !== null && !Array.isArray(body) ? body : {}) as Record<string, unknown>
/** What a hand draws can have thousands of points. In a small picture nobody misses most of them. */
const MOST = 60
/** With more things than this, the smallest ones are left out. */
const THINGS = 400

function placeOf(thing: CanvasThing): Drawn {
  const { x, y, width, height, points, fontSize } = bodyOf(thing)
  const all = (Array.isArray(points) ? points : []) as Point[]
  const each = Math.max(1, Math.ceil(all.length / MOST))
  const some: Point[] = all.filter((_, i) => i % each === 0 || i === all.length - 1).map(([px, py]) => [number(px), number(py)])
  const words = typeOf(thing) === 'text' ? wordsOf(thing).split('\n') : []
  const size = number(fontSize) || 20
  const [w, h] = [number(width) || words.reduce((longest, line) => Math.max(longest, line.length), 0) * size * 0.55, number(height) || words.length * size * 1.25]
  if (some.length === 0) some.push([0, 0], [w, h])
  // An arrow can begin at its right end, and an agent can give any shape a width below zero.
  const its = around(some.map(([px, py]) => ({ x: px, y: py, w: 0, h: 0 })))
  return { thing, x: number(x) + its.x, y: number(y) + its.y, w: its.w, h: its.h, points: some.map(([px, py]) => [px - its.x, py - its.y]) }
}

/** The colors are those of whoever drew it. Black is what nobody chose, so it follows the theme. */
// eslint-disable-next-line no-restricted-syntax -- Excalidraw's own black, which only means that nobody chose a color
const usual: ReadonlySet<unknown> = new Set(['#1e1e1e', '#000000'])
const inkOf = (color: unknown) => (typeof color !== 'string' || usual.has(color) ? 'var(--ink)' : color)
const groundOf = (color: unknown) => (typeof color !== 'string' || color === 'transparent' ? 'none' : color)

function One({ drawn: { thing, x, y, w, h, points }, inside, ...fills }: { drawn: Drawn; inside: string | undefined } & Fills) {
  const body = bodyOf(thing)
  const type = typeOf(thing)
  const stroke = inkOf(body['strokeColor'])
  const size = number(body['fontSize']) || 20
  const lines = type === 'text' ? wordsOf(thing).split('\n') : (inside ?? wordsOf(thing)).split('\n')
  const shape = { stroke, fill: groundOf(body['backgroundColor']), strokeWidth: Math.max(1.5, number(body['strokeWidth'])) }
  const middle = { x: x + w / 2, y: y + h / 2 }
  if (type === 'image') return <Picture sha={String(body['fileId'])} {...{ x, y, w, h }} getPicture={fills.getPicture} />
  if (type === 'frame' && thing.screen) return <Screen {...{ thing, x, y, w, h }} {...fills} />
  if (type === 'text') return <text x={x} y={y + size} fill={stroke} fontSize={size}>{lines.map((line, i) => <tspan key={i} x={x} dy={i === 0 ? 0 : size * 1.25}>{line}</tspan>)}</text>
  const path = points.map(([px, py]) => `${(x + px).toFixed(1)} ${(y + py).toFixed(1)}`).join('L')
  const [end, before] = [points.at(-1), points.at(-2)]
  const turn = end && before ? Math.atan2(end[1] - before[1], end[0] - before[0]) : 0
  /** One side of the head of an arrow. */
  const tip = (by: number) => (end ? `M${String(x + end[0])} ${String(y + end[1])}L${String(x + end[0] - 14 * Math.cos(turn + by))} ${String(y + end[1] - 14 * Math.sin(turn + by))}` : '')
  return (
    <>
      {type === 'ellipse' ? <ellipse cx={middle.x} cy={middle.y} rx={w / 2} ry={h / 2} {...shape} />
        : type === 'diamond' ? <path d={`M${String(middle.x)} ${String(y)}L${String(x + w)} ${String(middle.y)}L${String(middle.x)} ${String(y + h)}L${String(x)} ${String(middle.y)}z`} {...shape} />
        : type === 'arrow' || type === 'line' || type === 'freedraw' ? <path d={`M${path}${type === 'arrow' ? tip(0.5) + tip(-0.5) : ''}`} {...shape} fill="none" />
        : <rect x={x} y={y} width={w} height={h} rx={type === 'frame' ? 16 : 10} {...shape} />}
      {type !== 'frame' && lines.join('').trim() !== '' && (
        <text x={middle.x} y={middle.y + size * 0.35 - (lines.length - 1) * size * 0.62} fill={stroke} fontSize={size} textAnchor="middle">
          {lines.map((line, i) => <tspan key={i} x={middle.x} dy={i === 0 ? 0 : size * 1.25}>{line}</tspan>)}
        </text>
      )}
    </>
  )
}

/** A screen as it is now, or its name while its page isn't there: on the way, waiting for an agent, or broken. */
function Screen({ thing, x, y, w, h, getScreen, look }: { thing: CanvasThing; x: number; y: number; w: number; h: number } & Fills) {
  const [page, setPage] = useState<{ html: number; text: string }>()
  const [drawn, setDrawn] = useState<{ html: number; picture: string }>()
  const html = thing.screen?.html ?? null
  const { customData } = bodyOf(thing) as { customData?: { dark?: boolean } }
  const isDark = customData?.dark === true
  const get = useRef(getScreen)
  useEffect(() => { get.current = getScreen })
  useEffect(() => {
    if (html === null) return
    let isOver = false
    get.current(thing.n).then((view) => { if (!isOver) setPage({ html, text: view.html }) }, () => undefined) // Its name stays.
    return () => { isOver = true }
  }, [html, thing.n])
  const css = cssOf(look, isDark)
  useEffect(() => {
    if (!page) return
    const over = new AbortController()
    pictureOfHtml(page.text, css, isDark, w, h, over.signal).then((picture) => { if (!over.signal.aborted) setDrawn({ html: page.html, picture }) }, () => undefined) // The same.
    return () => { over.abort() }
  }, [page, css, isDark, w, h])
  const picture = drawn?.html === html ? drawn.picture : undefined
  const round = isPhone(w, h) ? 36 : 8
  const clip = useId()
  const { name } = nameOf(thing)
  const size = Math.min(56, (1.6 * w) / Math.max(8, name.length))
  return (
    <>
      <clipPath id={clip}><rect x={x} y={y} width={w} height={h} rx={round} /></clipPath>
      <rect x={x} y={y} width={w} height={h} rx={round} fill="var(--card)" stroke="var(--mut)" strokeWidth={5} strokeDasharray={html === null ? '14 12' : undefined} />
      {picture === undefined
        ? <text x={x + w / 2} y={y + h / 2 + size * 0.35} fill="var(--ink)" fontSize={size} textAnchor="middle">{name}</text>
        : <image href={picture} x={x} y={y} width={w} height={h} preserveAspectRatio="none" clipPath={`url(#${clip})`} />}
    </>
  )
}

function Picture({ sha, x, y, w, h, getPicture }: { sha: string; x: number; y: number; w: number; h: number; getPicture: (sha: string) => Promise<Blob> }) {
  const href = usePicture(sha, getPicture)
  return href === undefined ? <rect x={x} y={y} width={w} height={h} fill="var(--sel)" /> : <image href={href} x={x} y={y} width={w} height={h} preserveAspectRatio="none" />
}

/** A picture that the server keeps, as an address for the page. Nothing until it is there. */
export function usePicture(sha: string | null, getPicture: (sha: string) => Promise<Blob>): string | undefined {
  const [its, setIts] = useState<{ sha: string; address: string }>()
  const get = useRef(getPicture)
  useEffect(() => { get.current = getPicture })
  useEffect(() => {
    if (sha === null) return
    let address: string | undefined
    let isOver = false
    get.current(sha).then((blob) => {
      if (isOver) return
      address = URL.createObjectURL(blob)
      setIts({ sha, address })
    }, () => undefined) // Its place stays empty.
    return () => {
      isOver = true
      if (address !== undefined) URL.revokeObjectURL(address)
    }
  }, [sha])
  return its && its.sha === sha ? its.address : undefined
}

/** `picked`: the number of the design that was picked. The others are paler then. `frame`: what of the canvas
    shows, so that two of these have one scale. */
export function Sketch({ things, picked, frame, ...fills }: { things: readonly CanvasThing[]; picked?: number | undefined; frame?: Area } & Fills) {
  const all = inLayers(things, layerOf).map(placeOf)
  /** Words that stand in a box are drawn with it. */
  const inside = insideOf(things)
  const shown = all.filter(({ thing }) => {
    const box = boxOf(thing)
    return box === undefined || !inside.has(box)
  })
  if (shown.length === 0) return null
  const edge = 24
  const { x: left, y: top, w: wide, h: high } = around(shown)
  const big = shown.length > THINGS ? new Set(shown.toSorted((one, other) => other.w * other.h - one.w * one.h).slice(0, THINGS)) : undefined
  const best = shown.find(({ thing }) => thing.n === picked)
  const isPale = ({ thing, x, y }: Drawn) => best !== undefined && thing.n !== picked && !(x >= best.x && y >= best.y && x <= best.x + best.w && y <= best.y + best.h)
  return (
    <svg className="canvas-sketch" viewBox={frame ? [frame.x, frame.y, frame.w, frame.h].join(' ') : `${String(left - edge)} ${String(top - edge)} ${String(wide + 2 * edge)} ${String(high + 2 * edge)}`} aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">
      {(big ? shown.filter((drawn) => big.has(drawn)) : shown).map((drawn) => <g key={drawn.thing.id} opacity={isPale(drawn) ? 0.4 : undefined}><One drawn={drawn} inside={inside.get(drawn.thing.id)} {...fills} /></g>)}
    </svg>
  )
}
