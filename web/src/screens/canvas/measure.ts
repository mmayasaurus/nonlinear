import { contrast, hexOf } from '../../theme/contrast.ts'
import type { Finds } from '../../wire/Finds.ts'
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

type Found = { el: Element | null; what: Finds }
/** How much of a box is left in what it is cut off by. */
const shown = (from: number, to: number, start: number, end: number) => Math.min(to, end) - Math.max(from, start)

export function measure(doc: Document, parts: ReadonlyMap<string, ScreenPart>, version: number, w: number, h: number, dark: boolean, after = 0): Measured {
  const view = doc.defaultView
  if (!view) throw new Error('The screen didn’t load.')
  const styleOf = (el: Element) => view.getComputedStyle(el)
  const root = doc.documentElement
  // What lets a press through still lies there. It moves nothing.
  const sheet = doc.createElement('style')
  sheet.textContent = '*{pointer-events:auto!important}'
  doc.head.append(sheet)
  // The ground of a page that has none of its own, in its mode.
  root.style.setProperty('outline-color', 'canvas')
  const plain = inkOf(styleOf(root).outlineColor)
  root.style.removeProperty('outline-color')

  const found: Found[] = []
  let unknown = 0
  const add = (el: Element | null, what: Finds) => { found.push({ el, what }) }

  // ---- The screen as a whole ----

  const long = Math.max(root.scrollHeight, doc.body.scrollHeight)
  const wide = Math.max(root.scrollWidth, doc.body.scrollWidth)
  if (long > h + 1) add(null, { cut_off: { side: 'height', shows: h, needs: long } })
  if (wide > w + 1) add(null, { cut_off: { side: 'width', shows: w, needs: wide } })

  // ---- What cuts something off ----

  const cutOff = (el: Element, box: Box, slack: number): Finds | null => {
    let its = box
    let isFree = false
    const check = (by: Box, x: boolean, y: boolean): Finds | 'gone' | null => {
      const [wideOf, highOf] = [its.right - its.left, its.bottom - its.top]
      const [showsW, showsH] = [x ? shown(its.left, its.right, by.left, by.right) : wideOf, y ? shown(its.top, its.bottom, by.top, by.bottom) : highOf]
      // All of it is out of sight, such as the next page of something, or words only for VoiceOver.
      if (showsW <= 1 || showsH <= 1 || (x && by.right - by.left <= 2) || (y && by.bottom - by.top <= 2)) return 'gone'
      if (wideOf - showsW > 1) return { cut_off: { side: 'width', shows: showsW, needs: wideOf } }
      if (highOf - showsH > slack) return { cut_off: { side: 'height', shows: showsH, needs: highOf } }
      return null
    }
    for (let one: Element | null = el; one && one !== doc.body && one !== root; one = one.parentElement) {
      const style = styleOf(one)
      const holds = style.position !== 'static' || style.transform !== 'none'
      if (!isFree || holds) isFree = false
      // Only a box cuts off what is in it.
      if (!isFree && style.display !== 'inline' && style.display !== 'contents') {
        const at = boxOf(one.getBoundingClientRect())
        const [x, y] = [style.overflowX, style.overflowY]
        const scrolls = (way: string) => way === 'auto' || way === 'scroll'
        const no = check(at, x !== 'visible' && !scrolls(x), y !== 'visible' && !scrolls(y))
        if (no) return no === 'gone' ? null : no
        // Somebody can scroll to the rest of it, as far as what scrolls shows itself.
        if (scrolls(x)) its = { ...its, left: Math.max(its.left, at.left), right: Math.min(its.right, at.right) }
        if (scrolls(y)) its = { ...its, top: Math.max(its.top, at.top), bottom: Math.min(its.bottom, at.bottom) }
        if (its.right <= its.left || its.bottom <= its.top) return null
      }
      if (style.position === 'fixed') break
      if (style.position === 'absolute') isFree = true
    }
    const no = check({ left: 0, top: 0, right: w, bottom: h }, true, true)
    return no === 'gone' ? null : no
  }

  // ---- What a text stands on ----

  const contrastOf = (el: Element, style: CSSStyleDeclaration, box: Box): number | null => {
    const at = [(box.left + box.right) / 2, (box.top + box.bottom) / 2] as const
    const stack = doc.elementsFromPoint(...at)
    const place = stack.indexOf(el)
    const line: Element[] = []
    for (let one: Element | null = el; one; one = one.parentElement) line.push(one)
    const below = place < 0 ? line : stack.slice(place)
    const inks: (Ink | null)[] = []
    for (const one of below) {
      const its = styleOf(one)
      const ink = one.matches(PICTURES) || its.backgroundImage !== 'none' || its.backdropFilter !== 'none' ? null : inkOf(its.backgroundColor)
      inks.push(ink)
      if (ink === null || ink[3] === 1) break
    }
    const counted = inks.length
    // The ground of a page covers all of it, also where nothing lies.
    for (const one of [root, doc.body]) {
      const its = styleOf(one)
      inks.push(its.backgroundImage === 'none' ? inkOf(its.backgroundColor) : null)
    }
    inks.push(plain)
    let text = inkOf(style.webkitTextFillColor || style.color)
    for (const one of line) {
      const its = styleOf(one)
      if (its.filter !== 'none' || its.mixBlendMode !== 'normal') return null
      const clear = Number(its.opacity)
      if (clear === 1) continue
      // What fades together with its ground has another color than either says.
      const fades = below.slice(0, counted).some((other, i) => one.contains(other) && inks[i]?.[3] !== 0)
      if (fades || text === null) return null
      text = [text[0], text[1], text[2], text[3] * clear]
    }
    return style.textShadow !== 'none' ? null : contrastOn(text, inks)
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
  for (const el of doc.body.querySelectorAll('*')) {
    const boxes = texts.get(el)
    const isPressed = el.matches(PRESSED)
    let isCut = false
    if ((!boxes && !isPressed) || !isSeen(el)) continue
    const style = styleOf(el)
    const size = parseFloat(style.fontSize)
    if (boxes) {
      const first = boxes[0] ?? around(boxes)
      // Letters stand out of a tight line by a little, and nothing of them is lost.
      const cut = cutOff(el, around(boxes), size / 4)
      const isShort = style.overflowX !== 'visible' && style.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1
      const no: Finds | null = isShort ? { cut_off: { side: 'width', shows: el.clientWidth, needs: el.scrollWidth } } : cut
      if (no) add(el, no)
      isCut = no !== null
      if (!el.closest(':disabled,[aria-disabled=true]')) {
        const is = contrastOf(el, style, first)
        const needs = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5
        if (is === null) unknown += 1
        else if (is < needs) add(el, { contrast: { is, needs } })
      }
    }
    if (isPressed) {
      const own = el.getBoundingClientRect()
      if (own.width <= 1 || own.height <= 1) continue
      // A press on its label counts too.
      const labels = 'labels' in el ? [...(el as HTMLInputElement).labels ?? []] : []
      const box = around([own, ...labels.map((label) => label.getBoundingClientRect())])
      const cut = isCut ? null : cutOff(el, boxOf(own), 2)
      if (cut) add(el, cut)
      const isInText = style.display === 'inline' && [...el.parentElement?.childNodes ?? []].some((one) => one.nodeType === 3 && (one.textContent ?? '').trim() !== '')
      const [wideIs, highIs, needs] = [box.right - box.left, box.bottom - box.top, needsToPress(w, h)]
      if (!isInText && (wideIs < needs - 0.5 || highIs < needs - 0.5)) add(el, { small: { w: wideIs, h: highIs, needs } })
    }
  }
  sheet.remove()

  const partOf = (el: Element | null): ScreenPart | null => {
    for (let one = el; one && one !== doc.body; one = one.parentElement) {
      const part = parts.get(pathOf(one))
      if (!part) continue
      const { x, y, width, height } = one.getBoundingClientRect()
      return { ...part, at: { x, y, w: width, h: height } }
    }
    return null
  }
  return { version, width: Math.round(w), height: Math.round(h), dark, unknown, total: found.length, findings: found.slice(after, after + AT_ONCE).map(({ el, what }) => ({ part: partOf(el), what })) }
}
