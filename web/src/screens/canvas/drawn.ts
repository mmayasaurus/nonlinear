// What somebody can see of an element, as a list of values to compare and never to show. One rule for the whole
// page: whatever draws something counts, with all that it takes from elsewhere on the page, and what draws nothing
// doesn't. So a name, an unused definition, or the color of a border that isn't there is no difference.

/** Some values of one element, each on its own, so that a color can be compared with the text color beside it. */
export type Drawn = readonly string[]
/** What an SVG takes from elsewhere on the page. It is compared once, however often it is used. `isCut`: as the edge
    of something, where its own paint is never seen. */
interface Used {
  from: Element
  isCut: boolean
}
type Picture = readonly (string | Used)[]

const at = (style: CSSStyleDeclaration, name: string) => style.getPropertyValue(name)
const isClear = (color: string) => color === '' || color === 'none' || color === 'transparent' || /(?:^rgba\(.*, 0\)|\/ 0\))$/u.test(color)
const isOff = (length: string) => length === '' || Number.parseFloat(length) === 0
const tidy = (text: string) => text.replace(/\s+/gu, ' ').trim()

/** So many values are looked at for two pages. The fullest page that the core takes needs about half. Only a page that is
    made for it, with pictures in pictures in pictures, comes here, and then nobody can say what has changed. */
const MOST = 2_000_000
/** And so far one thing in an SVG can lead to the next. */
const DEEP = 200

/** Two pages that are compared. It remembers what an SVG draws, and which of its pieces were found to be the same. */
export class Looked {
  #left = MOST
  #deep = 0
  readonly #shapes = new Map<Element, Map<string, Picture>>()
  readonly #pairs = new Map<Element, Map<string, Map<Element, boolean>>>()

  /** Once for each element in each role, or a picture in which one piece is used by the next would never end. */
  shape(one: Element, role: string, make: () => Picture): Picture {
    const all = this.#shapes.get(one) ?? new Map<string, Picture>()
    this.#shapes.set(one, all)
    const known = all.get(role)
    if (known) return known
    const made = this.#left < 0 ? [] : make()
    this.#left -= made.length + 1
    all.set(role, made)
    return made
  }

  /** The same to look at. What has the color of the text on both sides goes along with it, and that is said on its own.
      Where it would take too long to find out, they count as different. */
  isSame(one: Picture, other: Picture, color: string, otherColor: string): boolean {
    this.#left -= one.length
    if (this.#left < 0 || one.length !== other.length) return false
    return one.every((value, i) => {
      const its = other[i]
      if (typeof value === 'string' || typeof its !== 'object') return value === its || (value === color && its === otherColor)
      return value.isCut === its.isCut && this.#isSameUsed(value.from, its.from, value.isCut)
    })
  }

  #isSameUsed(one: Element, other: Element, isCut: boolean): boolean {
    const all = this.#pairs.get(one) ?? new Map<string, Map<Element, boolean>>()
    this.#pairs.set(one, all)
    const its = all.get(String(isCut)) ?? new Map<Element, boolean>()
    all.set(String(isCut), its)
    const known = its.get(other)
    if (known !== undefined) return known
    const views = [one, other].map((each) => each.ownerDocument.defaultView) as [Window | null, Window | null]
    if (!views[0] || !views[1] || this.#deep >= DEEP) return false
    // One that leads back to itself draws nothing, on either side.
    its.set(other, true)
    this.#deep++
    const same = this.isSame(shapeOf(one, views[0], this, true, isCut), shapeOf(other, views[1], this, true, isCut), views[0].getComputedStyle(one).color, views[1].getComputedStyle(other).color)
    this.#deep--
    its.set(other, same)
    return same
  }
}

// ---- Boxes ----

export const groundOf = (style: CSSStyleDeclaration): Drawn => {
  const [color, image] = [at(style, 'background-color'), at(style, 'background-image')]
  const its = [...(isClear(color) ? [] : [color]), ...(image === '' || image === 'none' ? [] : [image, ...['background-size', 'background-position', 'background-repeat', 'background-origin', 'background-blend-mode'].map((name) => at(style, name))])]
  return its.length === 0 ? its : [...its, at(style, 'background-clip')]
}
/** One for each side, and nothing for a side that nobody sees. */
export const edgesOf = (style: CSSStyleDeclaration): Drawn => {
  const sides = ['top', 'right', 'bottom', 'left'].map((side) => ['width', 'style', 'color'].map((what) => at(style, `border-${side}-${what}`)))
  const all = sides.map(([width = '', line = '', color = '']) => (isOff(width) || line === '' || line === 'none' || line === 'hidden' || isClear(color) ? '' : `${width} ${line} ${color}`))
  const image = at(style, 'border-image-source')
  return image === '' || image === 'none' ? all : [...all, image]
}
export const cornersOf = (style: CSSStyleDeclaration): Drawn => ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map((corner) => at(style, `border-${corner}-radius`))
const outlineOf = (style: CSSStyleDeclaration): Drawn => {
  const [width, line, color] = [at(style, 'outline-width'), at(style, 'outline-style'), at(style, 'outline-color')]
  return isOff(width) || line === '' || line === 'none' || isClear(color) ? [] : [width, line, color, at(style, 'outline-offset')]
}
const shadowOf = (style: CSSStyleDeclaration): Drawn => [at(style, 'box-shadow')].filter((shadow) => shadow !== '' && shadow !== 'none')

/** Whether its own box is to be seen, and with it its corners. */
export const hasBox = (style: CSSStyleDeclaration) =>
  groundOf(style).length + shadowOf(style).length > 0 || edgesOf(style).some((side) => side !== '') || !['', 'visible'].includes(at(style, 'overflow-x'))
const boxOf = (style: CSSStyleDeclaration): Drawn => [...groundOf(style), ...edgesOf(style), ...shadowOf(style), ...outlineOf(style), ...(hasBox(style) ? cornersOf(style) : [])]

/** What is done to it as a whole. Most elements have none of these. */
const effects = ['opacity', 'filter', 'backdrop-filter', '-webkit-backdrop-filter', 'mix-blend-mode', 'clip-path', 'mask-image', '-webkit-mask-image', 'transform', 'rotate', 'scale', 'translate']
const effectsOf = (style: CSSStyleDeclaration): Drawn => effects.flatMap((name) => {
  const value = at(style, name)
  return ['', 'none', 'normal', 'auto'].includes(value) || (name === 'opacity' && value === '1') ? [] : [name, value]
})

// ---- Text ----

/** What a text has beside its color, size, weight and font, which are said in words. Always as many, in one order. */
export function lettersOf(style: CSSStyleDeclaration): Drawn {
  const line = at(style, 'text-decoration-line')
  const hasLine = line !== '' && line !== 'none'
  const isEdged = !isOff(at(style, '-webkit-text-stroke-width'))
  const align = at(style, 'text-align')
  return [
    ...['font-style', 'font-stretch', 'font-variant-caps', 'font-feature-settings', 'letter-spacing', 'word-spacing', 'text-transform', 'text-shadow', '-webkit-text-fill-color', 'list-style-type', 'list-style-image'].map((name) => at(style, name)),
    at(style, 'direction') === 'rtl' ? align : align.replace('start', 'left').replace('end', 'right'),
    ...['text-decoration-line', 'text-decoration-style', 'text-decoration-color', 'text-decoration-thickness'].map((name) => (hasLine ? at(style, name) : '')),
    ...['-webkit-text-stroke-width', '-webkit-text-stroke-color'].map((name) => (isEdged ? at(style, name) : '')),
  ]
}
const wordsOf = (style: CSSStyleDeclaration): Drawn => [...['color', 'font-size', 'font-weight', 'font-family'].map((name) => at(style, name)), ...lettersOf(style)]

// ---- What stands before and after an element, from its CSS ----

const placeNames = ['width', 'height', 'top', 'right', 'bottom', 'left']
/** `looks`: whatever its size. `places`: how big and where, which can come from what is around it. */
function besides(one: Element, view: Window): { looks: string[]; places: string[] } {
  const all = { looks: [] as string[], places: [] as string[] }
  for (const which of ['::before', '::after']) {
    const style = view.getComputedStyle(one, which)
    const content = at(style, 'content')
    if (['', 'none', 'normal'].includes(content) || at(style, 'display') === 'none' || at(style, 'visibility') === 'hidden' || at(style, 'opacity') === '0') continue
    const hasWords = !/^(?:""|'')$/u.test(content)
    if (!hasWords && !hasBox(style)) continue
    all.looks.push(which, content, ...boxOf(style), ...effectsOf(style), ...(hasWords ? wordsOf(style) : []))
    all.places.push(...placeNames.map((name) => at(style, name)))
  }
  return all
}

// ---- Inside of an SVG ----

/** They draw nothing where they stand, only where something refers to them. */
const definitions: ReadonlySet<string> = new Set(['defs', 'symbol', 'clipPath', 'mask', 'linearGradient', 'radialGradient', 'pattern', 'marker', 'filter', 'title', 'desc', 'metadata', 'style', 'script'])
const groups: ReadonlySet<string> = new Set(['g', 'a', 'switch'])
const filled: ReadonlySet<string> = new Set(['path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line', 'text', 'tspan', 'textPath', 'use'])
const written: ReadonlySet<string> = new Set(['text', 'tspan', 'textPath'])
const geometry = ['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y']
const fills = ['fill', 'fill-opacity', 'fill-rule']
const strokes = ['stroke', 'stroke-opacity', 'stroke-width', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'vector-effect']
const markers = ['marker-start', 'marker-mid', 'marker-end']
/** Attributes that the computed style has as well, wherever they were written. `transform` isn't one in every browser. */
const styled: ReadonlySet<string> = new Set([...fills, ...strokes, ...markers, 'opacity', 'filter', 'clip-path', 'clip-rule', 'paint-order', 'color', 'display', 'visibility', 'stop-color', 'stop-opacity', 'flood-color', 'flood-opacity', 'lighting-color', 'text-anchor', 'dominant-baseline', 'font-size', 'font-weight', 'font-family', 'font-style', 'letter-spacing'])
/** They say what it is called or whom it is for, and nobody sees them. */
const isName = (name: string) => /^(?:id|class|style|role|tabindex|focusable|lang|version|xmlns.*|xml:.*|data-.*|aria-.*)$/u.test(name)

const paintOf = (style: CSSStyleDeclaration, tag: string): Drawn => {
  const some = (names: readonly string[]) => names.map((name) => at(style, name))
  const hasFill = filled.has(tag) && tag !== 'line' && !isClear(at(style, 'fill')) && at(style, 'fill-opacity') !== '0'
  const hasStroke = filled.has(tag) && !isClear(at(style, 'stroke')) && at(style, 'stroke-opacity') !== '0' && !isOff(at(style, 'stroke-width'))
  const its = [...(hasFill ? some(fills) : []), ...(hasStroke ? some(strokes) : []), ...(filled.has(tag) ? some(markers).filter((one) => one !== '' && one !== 'none') : [])]
  return hasFill && hasStroke ? [...its, at(style, 'paint-order')] : its
}

/** One element of an SVG with what is in it. `isMeant`: something refers to it. `isCut`: it is the edge of something
    else, so its own paint is never seen. */
const shapeOf = (one: Element, view: Window, looked: Looked, isMeant: boolean, isCut: boolean): Picture =>
  looked.shape(one, `${String(isMeant)} ${String(isCut)}`, () => readShape(one, view, looked, isMeant, isCut))
function readShape(one: Element, view: Window, looked: Looked, isMeant: boolean, isCut: boolean): Picture {
  const tag = one.localName
  const style = view.getComputedStyle(one)
  if (!isMeant && (definitions.has(tag) || at(style, 'display') === 'none')) return []
  if (at(style, 'opacity') === '0' && !isCut) return []
  const follow = (address: string, cuts: boolean): Picture => {
    const from = one.ownerDocument.getElementById(address.slice(address.indexOf('#') + 1))
    return from ? [{ from, isCut: cuts }] : ['nothing']
  }
  /** What a value refers to takes the place of the ID, which can have another name. */
  const resolved = (name: string, value: string): Picture => {
    const address = /^url\(\s*["']?(?!data:)[^"')]*(#[^"')]+)["']?\s*\)/iu.exec(value)
    return address?.[1] === undefined ? [value] : [value.slice(address[0].length), ...follow(address[1], name === 'clip-path')]
  }
  const isShown = at(style, 'visibility') !== 'hidden' && at(style, 'visibility') !== 'collapse'
  const children = [...one.childNodes].flatMap((node): Picture => {
    if (node.nodeType === 1) return shapeOf(node as Element, view, looked, false, isCut || tag === 'clipPath')
    const text = node.nodeType === 3 && isShown && (written.has(tag) || one.namespaceURI?.endsWith('xhtml') === true) ? tidy(node.nodeValue ?? '') : ''
    return text === '' ? [] : [text]
  })
  const whole = effectsOf(style).flatMap((value, i, all) => resolved(all[i - 1] ?? '', value))
  const paint = isCut ? [at(style, 'clip-rule')] : paintOf(style, tag)
  // The bare area around an icon, for example.
  if (filled.has(tag) && (!isShown || (paint.length === 0 && children.length === 0))) return []
  const given = [...one.attributes].flatMap(({ name, value }): Picture => {
    if (isName(name) || (styled.has(name) && at(style, name) !== '') || (tag === 'a' && name.endsWith('href'))) return []
    if (name.endsWith('href')) return value.startsWith('#') ? ['href', ...follow(value, isCut)] : ['href', value]
    return [name, ...resolved(name, tidy(value))]
  })
  if (groups.has(tag)) {
    const its = [...whole, ...given]
    return children.length === 0 ? [] : its.length === 0 ? children : [tag, ...its, '{', ...children, '}']
  }
  const more = [
    ...geometry.filter((name) => filled.has(tag) || tag === 'image' ? at(style, name) !== '' : false).flatMap((name) => [name, at(style, name)]),
    ...(tag === 'stop' ? [at(style, 'stop-color'), at(style, 'stop-opacity')] : []),
    ...(tag.startsWith('fe') ? [at(style, 'flood-color'), at(style, 'flood-opacity'), at(style, 'lighting-color')] : []),
    ...(written.has(tag) ? [...wordsOf(style).slice(1), at(style, 'text-anchor'), at(style, 'dominant-baseline')] : []),
    ...(one.namespaceURI?.endsWith('xhtml') ? [...boxOf(style), ...wordsOf(style)] : []),
  ]
  return [tag, ...given, ...paint.flatMap((value) => resolved('', value)), ...more, ...whole, '{', ...children, '}']
}
/** What an SVG draws. How big it is, and the box that it has like any other element, are looked at elsewhere. */
function pictureOf(svg: Element, view: Window, looked: Looked): Picture {
  const style = view.getComputedStyle(svg)
  return [svg.getAttribute('viewBox') ?? '', svg.getAttribute('preserveAspectRatio') ?? '', at(style, 'overflow-x'), ...[...svg.children].flatMap((one) => shapeOf(one, view, looked, false, false))]
}

// ---- A part of a screen ----

const states = ['type', 'checked', 'disabled', 'srcset', 'poster']
const silent: ReadonlySet<string> = new Set(['title', 'style', 'script', 'meta', 'link', 'source', 'template', 'br', 'option'])
/** What a part draws beside what is said of it in words: its own, and what is in it that is no part itself, such as
    a plain colored box. `looks` and `places` as above. */
export function restOf(one: Element, parts: ReadonlySet<Element>, view: Window, looked: Looked): { looks: Picture; places: Drawn } {
  const [looks, places]: [(string | Used)[], string[]] = [[], []]
  const add = (its: ReturnType<typeof besides>) => { looks.push(...its.looks); places.push(...its.places) }
  const style = view.getComputedStyle(one)
  // Where it is turned or moved to can come from its size.
  const addEffects = (of: CSSStyleDeclaration, around: Element | null) => {
    // What lies on top. It counts only for what is placed, or stands in a row or a grid.
    const level = at(of, 'z-index')
    if (!['', 'auto'].includes(level) && (!['', 'static'].includes(at(of, 'position')) || (around && /flex|grid/u.test(at(view.getComputedStyle(around), 'display'))))) looks.push('z-index', level)
    effectsOf(of).forEach((value, i, all) => { (all[i - (i % 2)] === 'transform' ? places : looks).push(value) })
  }
  addEffects(style, one.parentElement)
  looks.push(...outlineOf(style), ...states.flatMap((name) => { const value = one.getAttribute(name); return value === null ? [] : [name, value] }))
  if (['img', 'video'].includes(one.localName)) looks.push(at(style, 'object-fit'), at(style, 'object-position'))
  add(besides(one, view))
  if (one.localName === 'svg') {
    looks.push(...pictureOf(one, view, looked))
    return { looks, places }
  }
  if (one.localName === 'select') looks.push(...[...one.querySelectorAll('option')].filter((option) => option.hasAttribute('selected')).map((option) => tidy(option.textContent)))
  const inside = (around: Element) => {
    for (const child of around.children) {
      if (parts.has(child) || silent.has(child.localName)) continue
      const its = view.getComputedStyle(child)
      if (at(its, 'display') === 'none' || at(its, 'opacity') === '0') continue
      if (at(its, 'visibility') !== 'hidden') {
        if (child.localName === 'svg') { looks.push(...pictureOf(child, view, looked)); continue }
        if (boxOf(its).some((value) => value !== '')) {
          const { x, y, width, height } = child.getBoundingClientRect()
          const home = one.getBoundingClientRect()
          looks.push('box', ...boxOf(its))
          places.push(...[x - home.x, y - home.y, width, height].map((value) => String(Math.round(value))))
        }
        addEffects(its, around)
        const words = tidy([...child.childNodes].filter((node) => node.nodeType === 3).map((node) => node.nodeValue ?? '').join(' '))
        if (words !== '') looks.push(words, ...wordsOf(its))
        add(besides(child, view))
      }
      inside(child)
    }
  }
  inside(one)
  return { looks, places }
}

/** More than this on one page takes long to read twice. No design that somebody looks at has nearly as many. */
const FULL = 4_000
/** Everything on a page as it looks now. In a window of another size something else can show. Nothing for a page that is
    too full to tell. */
export function pageLooks(doc: Document): string | null {
  const view = doc.defaultView
  const all = [doc.documentElement, ...doc.documentElement.querySelectorAll('body, body *')]
  if (!view || all.length > FULL) return null
  return JSON.stringify(all.map((one, i) => {
    const style = view.getComputedStyle(one)
    const { x, y, width, height } = one.getBoundingClientRect()
    const { looks, places } = besides(one, view)
    // The first two are as high as the window, and that alone is nothing to see.
    return [i < 2 ? [] : [x, y, width, height].map(Math.round), at(style, 'visibility'), boxOf(style), effectsOf(style), wordsOf(style), one.namespaceURI?.endsWith('svg') ? [paintOf(style, one.localName), at(style, 'stop-color')] : [], looks, places]
  }))
}
