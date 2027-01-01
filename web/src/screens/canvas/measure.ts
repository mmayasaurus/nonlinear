import { contrast, hexOf } from '../../theme/contrast.ts'
import type { ScreenFault } from '../../wire/ScreenFault.ts'
import type { Measured } from '../../wire/Measured.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'
import { isPhone, pathOf } from './frames.ts'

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
const PRESSED = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=switch],[role=tab],[role=menuitem],[role=option]'
/** Pictures of any kind: nobody knows their colors. */
const PICTURES = 'img,svg,picture,video,canvas'
/** So small on a phone, as Apple says, and with a pointer, as WCAG 2.2 says in 2.5.8. */
const needsToPress = (w: number, h: number) => (isPhone(w, h) ? 44 : 24)
/** So many findings are told at once. The next ones come when they are asked for. */
const AT_ONCE = 20

interface Box { left: number; top: number; right: number; bottom: number }
const boxOf = ({ left, top, right, bottom }: Box): Box => ({ left, top, right, bottom })
const around = (all: readonly Box[]): Box => all.reduce((one, other) => ({ left: Math.min(one.left, other.left), top: Math.min(one.top, other.top), right: Math.max(one.right, other.right), bottom: Math.max(one.bottom, other.bottom) }))

const scrolls = (way: string) => way === 'auto' || way === 'scroll'

/** No element: it is about the screen as a whole. */
type Found = { el: Element | null; what: ScreenFault }
/** How much of a box is left in what it is cut off by. */
const shown = (from: number, to: number, start: number, end: number) => Math.min(to, end) - Math.max(from, start)

export function measure(doc: Document, parts: ReadonlyMap<string, ScreenPart>, version: number, w: number, h: number, dark: boolean, after = 0): Measured {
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

  const found: Found[] = []
  let unknown = 0
  const add = (el: Element | null, what: ScreenFault) => { found.push({ el, what }) }

  // ---- The screen as a whole ----

  const long = Math.max(root.scrollHeight, doc.body.scrollHeight)
  const wide = Math.max(root.scrollWidth, doc.body.scrollWidth)
  if (long > h + 1) add(null, { overflow: { side: 'height', shows: h, needs: long } })
  if (wide > w + 1) add(null, { overflow: { side: 'width', shows: w, needs: wide } })

  // ---- What cuts something off ----

  type Cut = ScreenFault | 'gone' | null
  /** `is`: what is missing, or `gone` if something around it hides all of it. `left`: where the rest of it shows. */
  const cutOff = (el: Element, box: Box, slack: number): { is: Cut; left: Box } => {
    let left = box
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
        if (no) return { is: no, left }
        // Somebody can scroll to the rest of it, as far as what scrolls shows itself.
        if (scrolls(x)) left = { ...left, left: Math.max(left.left, at.left), right: Math.min(left.right, at.right) }
        if (scrolls(y)) left = { ...left, top: Math.max(left.top, at.top), bottom: Math.min(left.bottom, at.bottom) }
        if (left.right <= left.left || left.bottom <= left.top) return { is: null, left }
      }
      if (style.position === 'absolute' || style.position === 'fixed') goesBy = style.position
    }
    const no = check({ left: 0, top: 0, right: w, bottom: h }, true, true)
    // What lies outside of the screen is told once, for the screen.
    return { is: no === 'gone' ? null : no, left }
  }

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
    else if (el.placeholder && isSeen(el)) unknown += 1
  }
  for (const el of [doc.body, ...doc.body.querySelectorAll('*')]) {
    const boxes = texts.get(el)
    const isPressed = el.matches(PRESSED)
    let isCut = false
    if ((!boxes && !isPressed) || !isSeen(el)) continue
    const style = styleOf(el)
    const size = parseFloat(style.fontSize)
    if (boxes) {
      // Letters stand out of a tight line by a little, and nothing of them is lost.
      const { is: cut, left } = cutOff(el, around(boxes), size / 4)
      const isShort = style.overflowX !== 'visible' && !scrolls(style.overflowX) && style.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1
      if (cut !== 'gone') {
        const no: ScreenFault | null = isShort ? { cut_off: { side: 'width', shows: el.clientWidth, needs: el.scrollWidth } } : cut
        if (no) add(el, no)
        isCut = no !== null
        if (!el.closest(':disabled,[aria-disabled=true]')) {
          // In the middle of the first line, as far as it shows.
          const first = boxes[0] ?? left
          const line = { left: Math.max(first.left, left.left), top: Math.max(first.top, left.top), right: Math.min(first.right, left.right), bottom: Math.min(first.bottom, left.bottom) }
          const is = contrastOf(el, style, line.right > line.left && line.bottom > line.top ? line : left)
          const needs = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5
          if (is === null) unknown += 1
          else if (is < needs) add(el, { contrast: { is, needs } })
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
  for (const back of undo) back()

  const partOf = (el: Element | null): ScreenPart | null => {
    for (let one = el; one && one !== doc.body; one = one.parentElement) {
      const part = parts.get(pathOf(one))
      if (!part) continue
      const { x, y, width, height } = one.getBoundingClientRect()
      return { ...part, at: { x, y, w: width, h: height } }
    }
    return null
  }
  // Somebody can have pulled a frame to any size, and the server takes only whole ones from 0 on.
  const whole = (side: number) => Math.min(Math.max(Math.round(side), 0), 2 ** 32 - 1)
  return { version, width: whole(w), height: whole(h), dark, unknown, total: found.length, findings: found.slice(after, after + AT_ONCE).map(({ el, what }) => ({ part: partOf(el), what })) }
}
