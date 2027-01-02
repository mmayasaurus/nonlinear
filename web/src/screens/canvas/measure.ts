import { contrast, hexOf } from '../../theme/contrast.ts'
import type { ScreenFault } from '../../wire/ScreenFault.ts'
import type { Measured } from '../../wire/Measured.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'
import { projectStyles, type Suggestion } from './project-styles.ts'
import type { Shape } from './sync.ts'
import type { ScreenView } from '../../wire/ScreenView.ts'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import type { targetsOf } from './called.ts'
import { areaOfPart, cssOf, elementOf, inFrame, isPhone, linkOf, pathOf, uniqueNames } from './frames.ts'

// What is hard to read or to press on a screen, by what its frame says of itself. Nothing in the frame runs for
// it. What can't be known, such as the colors of a picture below a text, is counted and never called wrong.

/** Red, green and blue from 0 to 255, and how much of it covers what lies below. */
export type Ink = readonly [r: number, g: number, b: number, a: number]
const number = (word: string) => (word.endsWith('%') ? Number(word.slice(0, -1)) / 100 : Number(word))
/** A color as the style of an element says it. `null`: a way to write one that isn't read here. */
export function inkOf(color: string): Ink | null {
  const its = /^(rgba?|color)\((.+)\)$/.exec(color.trim())
  const words = its?.[2]?.split(/[\s,/]+/) ?? []
  const isSrgb = its?.[1] === 'color'
  if (isSrgb && words.shift() !== 'srgb') return null
  const [r = NaN, g = NaN, b = NaN, a = 1] = words.map(number)
  const ink = (isSrgb ? [r * 255, g * 255, b * 255, a] : [r, g, b, a]).map((part, i) => Math.min(i === 3 ? 1 : 255, Math.max(0, part)))
  return ink.some(Number.isNaN) ? null : [ink[0] ?? 0, ink[1] ?? 0, ink[2] ?? 0, ink[3] ?? 1]
}
const over = (top: Ink, [r, g, b]: Ink): Ink => {
  const [tr, tg, tb, a] = top
  return [tr * a + r * (1 - a), tg * a + g * (1 - a), tb * a + b * (1 - a), 1]
}
/** How well a text can be told from what lies below it, the nearest first and the last one without a hole.
    `null`: one of them isn't a plain color. */
export function contrastOn(text: Ink | null, below: readonly (Ink | null)[]): number | null {
  const last = below.findIndex((one) => one === null || one[3] === 1)
  const lowest = below[last]
  if (!text || !lowest) return null
  const ground = below.slice(0, last).reduceRight<Ink>((under, one) => (one ? over(one, under) : under), lowest)
  return contrast(hexOf(over(text, ground).slice(0, 3)), hexOf(ground.slice(0, 3)))
}

/** What one thing below a text gives to its ground. `ink` is `null` if its colors aren't known. `isMixed`: its color
    isn't the one that it names, because of a filter or of something that fades all of it together. */
export interface Layer { ink: Ink | null; opacity: number; isMixed: boolean }
export const inksOf = (layers: readonly Layer[]): (Ink | null)[] => layers.map(({ ink, opacity, isMixed }) => {
  if (opacity === 0 || ink?.[3] === 0) return [0, 0, 0, 0]
  return ink === null || isMixed ? null : [ink[0], ink[1], ink[2], ink[3] * opacity]
})

/** What can be pressed. */
const PRESSED = '[data-go]:not([data-go=""]),a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=switch],[role=tab],[role=menuitem],[role=option]'
/** Pictures of any kind: nobody knows their colors. */
const PICTURES = 'img,svg,picture,video,canvas'
/** So small on a phone, as Apple says, and with a pointer, as WCAG 2.2 says in 2.5.8. */
const needsToPress = (w: number, h: number) => (isPhone(w, h) ? 44 : 24)
/** Only the fingerprint goes into the drawing. Never copy a picture or the screen’s words there. */
export function putAway(shape: Shape): string[] {
  const saved = (shape['customData'] as { dismissed?: unknown } | undefined)?.dismissed
  return Array.isArray(saved) ? saved.filter((item): item is string => typeof item === 'string') : []
}

function fingerprint(text: string) {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    .then((bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))))
}

/** Use the same closed frame and wait for the same layout for both readers. */
export function checkScreen(page: ScreenView, look: ProjectLook | null | undefined, dark: boolean, w: number, h: number, targets: ReturnType<typeof targetsOf>, signal: AbortSignal, patience?: number, prepare?: (doc: Document, parts: ScreenPart[]) => void) {
  return inFrame(page.html, cssOf(look, dark), dark, w, h, signal, async (doc) => {
    const current = prepare ? page.parts.map((part) => ({ ...part })) : page.parts
    prepare?.(doc, current)
    const parts = new Map(current.map((part) => [part.path, part]))
    await Promise.all([doc.fonts.ready, ...[...doc.images].map((one) => one.decode().catch(() => undefined))])
    signal.throwIfAborted()
    const stamps: string[] = []
    const markers = new Map<number, string>()
    const sources: string[] = []
    const missing = new Map<number, string>()
    const uncertain = new Set<string | undefined>()
    const tested = new Map<string, Set<string>>()
    const names = uniqueNames(doc)
    const appearance = await fingerprint(JSON.stringify(look ?? null))
    const context = [Math.round(w), dark, appearance]
    const found: Found[] = []
    const result = measure(doc, parts, page.version, w, h, dark, { targets, names, look, uncertain, tested, found })
    // A dense group can have many pairs. Read each element once and let the
    // window handle input between batches of fingerprints, keeping their order.
    const describe = (node: Element) => {
      const name = node.getAttribute('data-name')
      const path = pathOf(node)
      const identity = name && names.get(name) === node ? ['name', name] : ['path', path]
      const style = doc.defaultView?.getComputedStyle(node)
      return { path, identity, html: node.outerHTML, style: [style?.color, style?.backgroundColor, style?.fontFamily, style?.fontSize, style?.width, style?.height] }
    }
    const known = new Map<Element, ReturnType<typeof describe>>()
    const details = (node: Element) => {
      const saved = known.get(node)
      if (saved) return saved
      const one = describe(node)
      known.set(node, one)
      return one
    }
    const batch = 1024
    for (let i = 0; i < found.length; i += batch) {
      signal.throwIfAborted()
      const fingerprints = found.slice(i, i + batch).map(({ el, what, other }, j) => {
        const at = details(el ?? doc.body)
        const partner = other && details(other)
        if (el && !result.findings[i + j]?.part) markers.set(i + j, at.path)
        const source = JSON.stringify([at.identity, partner?.identity])
        sources.push(source)
        return fingerprint(JSON.stringify([context, source, at.html, partner?.html, what, ...at.style]))
      })
      stamps.push(...await Promise.all(fingerprints))
    }
    for (const name of page.missing_links ?? []) {
      if (result.findings.some((one) => 'link' in one.what && one.part?.name === name)) continue
      const candidate = current.find((part) => part.name === name)
      const at = candidate && names.get(name) === elementOf(doc, candidate.path) && areaOfPart(doc, candidate.path)
      missing.set(result.total, name)
      result.findings.push({ part: candidate && at ? { ...candidate, at } : null, what: { link: {} } })
      sources.push(JSON.stringify(['missing', name]))
      stamps.push(await fingerprint(JSON.stringify([context, 'missing', name, page.version])))
      result.total++
    }
    return { measured: result, uncertain, tested, appearance, missing, sources, stamps, markers }
  }, patience)
}

interface Box { left: number; top: number; right: number; bottom: number }
const boxOf = ({ left, top, right, bottom }: Box): Box => ({ left, top, right, bottom })
const around = (all: readonly Box[]): Box => all.reduce((one, other) => ({ left: Math.min(one.left, other.left), top: Math.min(one.top, other.top), right: Math.max(one.right, other.right), bottom: Math.max(one.bottom, other.bottom) }))

const scrolls = (way: string) => way === 'auto' || way === 'scroll'

/** No element: it is about the screen as a whole. */
type Found = { el: Element | null; what: ScreenFault; other: Element | undefined }
/** How much of a box is left in what it is cut off by. */
const shown = (from: number, to: number, start: number, end: number) => Math.min(to, end) - Math.max(from, start)

export function measure(doc: Document, parts: ReadonlyMap<string, ScreenPart>, version: number, w: number, h: number, dark: boolean, { targets, names, found = [], look, uncertain, tested }: {
  names?: ReturnType<typeof uniqueNames>
  tested?: Map<string, Set<string>>
  targets?: ReturnType<typeof targetsOf>
  found?: Found[]
  look?: ProjectLook | null | undefined
  uncertain?: Set<string | undefined>
} = {}): Measured {
  const view = doc.defaultView
  if (!view) throw new Error('The screen didn’t load.')
  const styleOf = (el: Element) => view.getComputedStyle(el)
  const root = doc.documentElement
  // What is set here for a moment counts more than anything that the screen says, and moves nothing.
  const undo: (() => void)[] = []
  const set = ({ style }: HTMLElement | SVGElement, name: string, value: string) => {
    const [was, priority] = [style.getPropertyValue(name), style.getPropertyPriority(name)]
    style.setProperty(name, value, 'important')
    undo.unshift(() => { if (was === '') style.removeProperty(name); else style.setProperty(name, was, priority) })
  }
  // What lets a press through still lies there.
  for (const el of root.querySelectorAll<HTMLElement | SVGElement>('*')) if (styleOf(el).pointerEvents === 'none') set(el, 'pointer-events', 'auto')
  // The ground of a page that has none of its own, in its mode.
  set(root, 'transition', 'none')
  set(root, 'outline-color', 'canvas')
  const plain = inkOf(styleOf(root).outlineColor)

  const unknown: Element[] = []
  const add = (el: Element | null, what: ScreenFault, other?: Element) => { found.push({ el, what, other }) }
  // Absence from the findings is evidence only for a check that actually ran here.
  const paths = new Map<Element, string>()
  const path = (el: Element) => {
    const saved = paths.get(el)
    if (saved !== undefined) return saved
    const value = pathOf(el)
    paths.set(el, value)
    return value
  }
  const saw = (el: Element, ...kinds: string[]) => {
    if (!tested) return
    const key = path(el)
    const checks = tested.get(key) ?? new Set<string>()
    for (const kind of kinds) checks.add(kind)
    tested.set(key, checks)
  }

  // ---- The screen as a whole ----

  const long = Math.max(root.scrollHeight, doc.body.scrollHeight)
  const wide = Math.max(root.scrollWidth, doc.body.scrollWidth)
  if (long > h + 1) add(null, { overflow: { side: 'height', shows: h, needs: long } })
  if (wide > w + 1) add(null, { overflow: { side: 'width', shows: w, needs: wide } })

  // ---- What cuts something off ----

  type Cut = ScreenFault | 'gone' | null
  /** `is`: what is missing, or `gone` if something around it hides all of it. `left`: where the rest of it shows. */
  const cutOff = (el: Element, box: Box, slack: number): { is: Cut; left: Box; content: Box } => {
    let left = box
    let clipped: Cut = null
    /** It goes past what is around it, up to what it is placed by. */
    let goesBy: 'absolute' | 'fixed' | null = null
    const check = (by: Box, x: boolean, y: boolean): Cut => {
      const [wideOf, highOf] = [left.right - left.left, left.bottom - left.top]
      const [showsW, showsH] = [x ? shown(left.left, left.right, by.left, by.right) : wideOf, y ? shown(left.top, left.bottom, by.top, by.bottom) : highOf]
      if (x) left = { ...left, left: Math.max(left.left, by.left), right: Math.min(left.right, by.right) }
      if (y) left = { ...left, top: Math.max(left.top, by.top), bottom: Math.min(left.bottom, by.bottom) }
      // Such as the next page of something, a closed panel, or words only for VoiceOver.
      if (showsW <= 1 || showsH <= 1 || (x && by.right - by.left <= 2) || (y && by.bottom - by.top <= 2)) return 'gone'
      if (wideOf - showsW > 1) return { cut_off: { side: 'width', shows: showsW, needs: wideOf } }
      if (highOf - showsH > slack) return { cut_off: { side: 'height', shows: showsH, needs: highOf } }
      return null
    }
    for (let one: Element | null = el; one && one !== doc.body && one !== root; one = one.parentElement) {
      const style = styleOf(one)
      const holdsAll = [style.transform, style.translate, style.rotate, style.scale, style.filter, style.backdropFilter, style.perspective].some((its) => its !== '' && its !== 'none')
      if (holdsAll || (goesBy === 'absolute' && style.position !== 'static')) goesBy = null
      if (goesBy !== null) continue
      // Only a box cuts off what is in it.
      if (style.display !== 'inline' && style.display !== 'contents') {
        const at = boxOf(one.getBoundingClientRect())
        const [x, y] = [style.overflowX, style.overflowY]
        const no = check(at, x !== 'visible' && !scrolls(x), y !== 'visible' && !scrolls(y))
        if (no === 'gone') return { is: no, left, content: left }
        // A farther ancestor can still hide the whole part.
        clipped ??= no
        // Somebody can scroll to the rest of it, as far as what scrolls shows itself.
        if (scrolls(x)) left = { ...left, left: Math.max(left.left, at.left), right: Math.min(left.right, at.right) }
        if (scrolls(y)) left = { ...left, top: Math.max(left.top, at.top), bottom: Math.min(left.bottom, at.bottom) }
        if (left.right <= left.left || left.bottom <= left.top) return { is: null, left, content: left }
      }
      if (style.position === 'absolute' || style.position === 'fixed') goesBy = style.position
    }
    const content = left
    const no = check({ left: 0, top: 0, right: w, bottom: h }, true, true)
    // What lies outside of the screen is told once, for the screen.
    return { is: clipped ?? (no === 'gone' ? null : no), left, content }
  }

  // Use the visible width, but keep content that can be reached by scrolling down.
  const onPage = ({ is, left, content }: ReturnType<typeof cutOff>) =>
    is !== 'gone' && left.right > left.left && content.bottom > Math.max(0, content.top)

  // ---- What a text stands on ----

  const isMixed = (style: CSSStyleDeclaration) => style.filter !== 'none' || style.mixBlendMode !== 'normal'
  const inkIn = (one: Element): Ink | null => {
    const its = styleOf(one)
    const paints = (which: string) => {
      const { content, backgroundImage, backgroundColor } = view.getComputedStyle(one, which)
      return !['', 'none', 'normal'].includes(content) && (backgroundImage !== 'none' || inkOf(backgroundColor)?.[3] !== 0)
    }
    const isPlain = !one.matches(PICTURES) && its.backgroundImage === 'none' && its.backdropFilter === 'none' && its.backgroundClip !== 'text' && !its.boxShadow.includes('inset') && !paints('::before') && !paints('::after')
    return isPlain ? inkOf(its.backgroundColor) : null
  }
  const contrastOf = (el: Element, style: CSSStyleDeclaration, { left, top, right, bottom }: Box): number | null => {
    const stack = doc.elementsFromPoint((left + right) / 2, (top + bottom) / 2)
    const place = stack.indexOf(el)
    // Outside of the screen, or scrolled away: nobody can say what lies there.
    if (place < 0 || style.textShadow !== 'none') return null
    const line: Element[] = []
    for (let one: Element | null = el; one; one = one.parentElement) line.push(one)
    const layerOf = (one: Element): Layer => {
      // What is around the text fades together with it. That is looked at below.
      if (line.includes(one)) return { ink: inkIn(one), opacity: 1, isMixed: false }
      const layer: Layer = { ink: inkIn(one), opacity: Number(styleOf(one).opacity), isMixed: isMixed(styleOf(one)) }
      for (let up = one.parentElement; up && !line.includes(up); up = up.parentElement) {
        const its = styleOf(up)
        if (its.opacity === '0') layer.opacity = 0
        else if (its.opacity !== '1' || isMixed(its)) layer.isMixed = true
      }
      return layer
    }
    // A tint or a cover above the text changes it too.
    if (inksOf(stack.slice(0, place).map(layerOf)).some((ink) => ink?.[3] !== 0)) return null
    const below = stack.slice(place)
    // As in every browser: the ground of the root covers the page, or that of the body if the root has none.
    const ground = inkIn(root)?.[3] === 0 ? doc.body : root
    if (!below.includes(ground)) below.push(ground)
    const inks = [...inksOf(below.map(layerOf)), plain]
    const last = inks.findIndex((ink) => ink === null || ink[3] === 1)
    let text = inkOf(style.webkitTextFillColor || style.color)
    for (const one of line) {
      const its = styleOf(one)
      if (isMixed(its)) return null
      const clear = Number(its.opacity)
      if (clear === 1) continue
      // What fades together with its ground has another color than either says.
      if (text === null || below.slice(0, last + 1).some((other, i) => one.contains(other) && inks[i]?.[3] !== 0)) return null
      text = [text[0], text[1], text[2], text[3] * clear]
    }
    return contrastOn(text, inks)
  }

  // ---- Every text, and everything that can be pressed ----

  const texts = new Map<Element, Box[]>()
  const walk = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
  const range = doc.createRange()
  while (walk.nextNode()) {
    const el = walk.currentNode.parentElement
    if (!el || (walk.currentNode.textContent ?? '').trim() === '' || el.closest('svg,style,script,select,textarea,template,noscript')) continue
    range.selectNodeContents(walk.currentNode)
    const boxes = [...range.getClientRects()].filter(({ width, height }) => width > 0 && height > 0)
    if (boxes.length > 0) texts.set(el, [...(texts.get(el) ?? []), ...boxes.map(boxOf)])
  }
  const isSeen = (el: Element) => {
    if (styleOf(el).visibility !== 'visible') return false
    for (let one: Element | null = el; one; one = one.parentElement) if (styleOf(one).opacity === '0') return false
    return true
  }
  // What is written in a field is no text of the page. Of its hint the color isn't said.
  for (const el of doc.body.querySelectorAll<HTMLInputElement>('input,select,textarea')) {
    const { left, top, right, bottom } = el.getBoundingClientRect()
    if (right <= left || bottom <= top || /^(?:checkbox|radio|range|color|file|image)$/.test(el.type)) continue
    if (el.value !== '') texts.set(el, [{ left, top, right, bottom }])
    else if (el.placeholder && isSeen(el)) unknown.push(el)
  }
  const styles = look && (look.colors.length || look.fonts.length || look.sizes.length || look.spacing?.length || look.corners.length)
    ? projectStyles(look, dark, parseFloat(styleOf(root).fontSize)) : null
  if (targets) names ??= uniqueNames(doc)
  const occupied: { el: Element; box: Box }[] = []
  for (const el of [doc.body, ...doc.body.querySelectorAll('*')]) {
    const boxes = texts.get(el)
    const isPressed = el.matches(PRESSED)
    let isCut = false
    const picture = el.matches('img,svg,[role=img]')
    const link = el.matches('a,[role=link],[data-go]:not([data-go=""])')
    if ((!boxes && !isPressed && !picture && !link && !styles) || !isSeen(el)) continue
    const style = styleOf(el)
    const size = parseFloat(style.fontSize)
    // Letters can stand out of a tight line a little without being cut off.
    const text = boxes && cutOff(el, around(boxes), size / 4)
    if (styles && el.getClientRects().length > 0) {
      const suggest = (look: Suggestion | undefined) => { if (look) add(el, { look }) }
      const ground = style.backgroundImage === 'none' && inkOf(style.backgroundColor)
      const box = cutOff(el, boxOf(el.getBoundingClientRect()), 2)
      if (ground && onPage(box)) {
        saw(el, 'look-background')
        suggest(styles.color('background', ground))
      }
      if (onPage(box) && el !== doc.body) {
        for (const property of ['padding', 'gap', 'margin', 'border-radius']) {
          if (!(property === 'border-radius' ? look?.corners.length : look?.spacing?.length)) continue
          saw(el, 'look-' + property)
          suggest(styles.distance(property, style.getPropertyValue(property), size))
        }
      }
      if (text && onPage(text)) {
        const ink = inkOf(style.color)
        if (ink) saw(el, 'look-color')
        saw(el, 'look-font-family', 'look-font-size')
        if (ink) suggest(styles.color('color', ink))
        suggest(styles.font(style.fontFamily))
        suggest(styles.size(style.fontSize, parseFloat(styleOf(el.parentElement ?? root).fontSize)))
      }
    }
    if (picture || link || isPressed) {
      const bounds = el.getBoundingClientRect()
      if (bounds.width > 1 && bounds.height > 1) {
        const { is, left, content } = cutOff(el, boxOf(bounds), 2)
        if (is !== 'gone') {
          if (left.right > left.left && left.bottom > left.top) {
            if (picture) saw(el, 'picture')
            if (picture || isPressed) saw(el, 'overlap')
            if (isPressed) saw(el, 'small', 'cut')
            if (link || isPressed) saw(el, 'link')
          }
          if (picture && !(el.localName === 'img' && el.getAttribute('alt') === '') && !el.closest('[aria-hidden=true],[role=none],[role=presentation]') &&
            !el.getAttribute('alt')?.trim() && !el.getAttribute('aria-label')?.trim() &&
            !el.getAttribute('aria-labelledby')?.split(/\s+/).some((id) => doc.getElementById(id)?.textContent.trim()) &&
            !el.querySelector('title')?.textContent.trim()) add(el, { picture: {} })
          if (link && targets && names) {
            const go = el.getAttribute('data-go')
            const to = go && linkOf(el, parts.get(path(el)), names, targets)
            const href = el.getAttribute('href')
            const local = !go && href?.startsWith('#') && doc.getElementById(href.slice(1))
            if (!local && (!to || to === 'name')) add(el, { link: {} })
          }
          if (picture || isPressed) occupied.push({ el, box: content })
        }
      }
    }
    if (boxes && text) {
      const { is: cut, left, content } = text
      const isShort = style.overflowX !== 'visible' && !scrolls(style.overflowX) && style.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1
      if (cut !== 'gone') {
        if (left.right > left.left && left.bottom > left.top) saw(el, 'cut', 'overlap')
        const no: ScreenFault | null = isShort ? { cut_off: { side: 'width', shows: el.clientWidth, needs: el.scrollWidth } } : cut
        if (no) add(el, no)
        if (!isPressed && el !== doc.body) {
          for (const box of boxes) occupied.push({ el, box: {
            left: Math.max(box.left, content.left), top: Math.max(box.top, content.top),
            right: Math.min(box.right, content.right), bottom: Math.min(box.bottom, content.bottom),
          } })
        }
        isCut = no !== null
        if (!el.closest(':disabled,[aria-disabled=true]')) {
          // In the middle of the first line, as far as it shows.
          const first = boxes[0] ?? left
          const line = { left: Math.max(first.left, left.left), top: Math.max(first.top, left.top), right: Math.min(first.right, left.right), bottom: Math.min(first.bottom, left.bottom) }
          const is = contrastOf(el, style, line.right > line.left && line.bottom > line.top ? line : left)
          const needs = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5
          if (is === null) unknown.push(el)
          else {
            saw(el, 'contrast')
            if (is < needs) add(el, { contrast: { is, needs } })
          }
        }
      }
    }
    if (isPressed) {
      const cutOf = (one: Element) => {
        const box = one.getBoundingClientRect()
        return isSeen(one) && box.width > 1 && box.height > 1 ? cutOff(one, boxOf(box), 2).is : 'gone'
      }
      const cut = cutOf(el)
      if (cut === 'gone') continue
      if (cut && !isCut) add(el, cut)
      const isInText = style.display === 'inline' && [...el.parentElement?.childNodes ?? []].some((one) => one.nodeType === 3 && (one.textContent ?? '').trim() !== '')
      // A press on a label counts too, if there is one to be seen. The roomiest of them is what a hand needs.
      const labels = 'labels' in el ? [...(el as HTMLInputElement).labels ?? []].filter((label) => cutOf(label) !== 'gone') : []
      const [{ width, height }] = [el, ...labels].map((one) => one.getBoundingClientRect()).sort((one, other) => Math.min(other.width, other.height) - Math.min(one.width, one.height)) as [DOMRect]
      const needs = needsToPress(w, h)
      if (!isInText && (width < needs - 0.5 || height < needs - 0.5)) add(el, { small: { w: width, h: height, needs } })
    }
  }
  // Compare occupied lines, pictures and controls, never a container with its contents.
  // Walk down the page, dropping boxes above the current line. Report each pair once.
  let active: typeof occupied = []
  const pairs = new Map<Element, Set<Element>>()
  for (const here of occupied.sort((a, b) => a.box.top - b.box.top)) {
    const { el, box } = here
    active = active.filter((one) => one.box.bottom > box.top + 2)
    for (const { el: other, box: by } of active) {
      const w = shown(box.left, box.right, by.left, by.right)
      const h = shown(box.top, box.bottom, by.top, by.bottom)
      if (w <= 2 || h <= 2 || el.contains(other) || other.contains(el)) continue
      if (pairs.get(el)?.has(other)) continue
      if (pairs.get(other)?.has(el)) continue
      const met = pairs.get(el) ?? new Set<Element>()
      met.add(other)
      pairs.set(el, met)
      // The order can reverse after an edit. Only one finding is listed,
      // but a note on either part must stay open while they still overlap.
      saw(other, 'overlap-partner')
      add(el, { overlap: { w, h } }, other)
    }
    active.push(here)
  }
  for (const back of undo) back()

  const placed = new Map<ScreenPart, ScreenPart>()
  const partOf = (el: Element | null): ScreenPart | null => {
    for (let one = el; one && one !== doc.body; one = one.parentElement) {
      const part = parts.get(path(one))
      if (!part) continue
      const measured = placed.get(part)
      if (measured) return measured
      const { x, y, width, height } = one.getBoundingClientRect()
      const here = { ...part, at: { x, y, w: width, h: height } }
      placed.set(part, here)
      return here
    }
    return null
  }
  if (uncertain) for (const el of unknown) uncertain.add(partOf(el)?.path)
  // Somebody can have pulled a frame to any size, and the server takes only whole ones from 0 on.
  const whole = (side: number) => Math.min(Math.max(Math.round(side), 0), 2 ** 32 - 1)
  return { version, width: whole(w), height: whole(h), dark, unknown: unknown.length, total: found.length, findings: found.map(({ el, what }) => ({ part: 'look' in what && el && !parts.has(path(el)) ? null : partOf(el), what })) }
}
