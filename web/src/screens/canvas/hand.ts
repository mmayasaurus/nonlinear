import { useMemo, useState } from 'react'
import type { Drafting } from '../../parts/drafts.ts'
import { toast } from '../../parts/toast.tsx'
import { thisWindow } from '../../store/carrier.ts'
import type { PartEdit } from '../../wire/PartEdit.ts'
import type { PartTo } from '../../wire/PartTo.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'
import { elementOf, pathOf, uniqueNames } from './frames.ts'
import type { Shown } from './screens.tsx'

// Only operations are drafts. HTML always comes from the core. A window has
// its own list, even if another window picks exactly the same button.
interface Draft {
  thing: number
  html: number
  version: number
  steps: PartEdit[][]
  at: number
  typing: PartEdit | null
  request: string
  resumed?: { key: string; request: string }
}
export type Preview = Pick<Draft, 'thing' | 'html' | 'version'> & { edits: PartEdit[] }
export const sameScreen = (draft: Pick<Draft, 'thing' | 'html'>, screen: Shown) =>
  draft.thing === screen.view.thing && draft.html === screen.html

const own = `hand ${thisWindow}`
const problem = 'Select a part with a unique data-name. If it’s missing or shared, ask the designer to change it.'
const length = /^(?:0|(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em|%))$/
const named = /^var\(--[a-z][a-z0-9-]*\)$/
const color = /^#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})$/i
const sizes = ['font-size', 'padding', 'gap', 'margin', 'border-radius', 'width', 'height']

export function allowed(to: PartTo): boolean {
  if ('arrange' in to) return ['up', 'down', 'copy', 'remove'].includes(to.arrange)
  if ('go' in to) return to.go === null || typeof to.go === 'string'
  if ('text' in to) return typeof to.text === 'string'
  if ('hidden' in to) return typeof to.hidden === 'boolean'
  if ('picture' in to) return typeof to.picture === 'string' && /^data:image\/(?:png|jpeg|gif|webp);base64,[a-zA-Z0-9+/=]+$/.test(to.picture)
  if ('style' in to) {
    const { property, value } = to.style
    if (typeof value !== 'string') return false
    if (property === 'font-family') return /^var\(--font-[a-z0-9][a-z0-9-]{0,39}\)$/.test(value)
    if (property === 'font-weight') return /^\d+$/.test(value) && Number(value) > 0 && Number(value) <= 1000
    if (property === 'border') return ['none', '1px solid', '2px solid', '1px dashed'].includes(value)
    if (['padding', 'gap', 'margin'].includes(property) && value.startsWith('var(--space-')) return named.test(value)
    const prefix = property === 'border-radius' ? 'var(--corner-' : 'var(--size-'
    return sizes.includes(property) && (length.test(value) || (value.startsWith(prefix) && named.test(value)))
  }
  const value = 'background' in to ? to.background : to.text_color
  return value === null || (typeof value === 'string' && (named.test(value) || color.test(value)))
}

function read(text: string | undefined): Draft | null {
  if (!text) return null
  try {
    const draft = JSON.parse(text) as Draft
    const valid = (e: PartEdit) => typeof e.name === 'string' && typeof e.path === 'string' && allowed(e.to)
    if ((!draft.resumed || (typeof draft.resumed.key === 'string' && typeof draft.resumed.request === 'string')) &&
      typeof draft.request === 'string' && Number.isInteger(draft.thing) && Number.isInteger(draft.version) &&
      Number.isInteger(draft.html) && Number.isInteger(draft.at) && draft.at >= 0 && draft.at <= draft.steps.length &&
      draft.steps.every((step) => step.length > 0 && step.every(valid)) && (!draft.typing || valid(draft.typing))) return draft
  } catch {
    // Never discard an unreadable draft or use it to change a document.
  }
  return null
}

function label(element: Element) {
  const words = [...element.childNodes].filter((one) => one.nodeType === Node.TEXT_NODE && one.textContent?.trim())
  if (words.length === 1 && ![...element.children].some((one) => one.textContent.trim())) return words[0]
  return undefined
}

export function cannotEdit(screen: Shown, part: ScreenPart, text = false): string | undefined {
  const element = elementOf(screen.doc, part.path)
  if (!element || !part.name || uniqueNames(screen.doc).get(part.name) !== element) return problem
  if (!screen.originals.has(part)) return 'Save the copy before editing it.'
  if (text && ['svg', 'picture', 'video', 'canvas'].includes(element.localName)) return 'This part has no label to change.'
  if (text && !label(element) && element.children.length > 0) {
    return 'Select the label itself. This part contains other content.'
  }
  return undefined
}

export function textOn(element: Element) {
  return label(element)?.textContent ?? element.getAttribute('placeholder') ?? element.getAttribute('value') ?? element.getAttribute('alt') ?? ''
}

/** A normal component cannot override an important inline shorthand on save. */
export function lockedStyle(style: CSSStyleDeclaration, property: string) {
  return style.getPropertyPriority('all') === 'important' ||
    ((property === 'font-size' || property === 'font-weight' || property === 'font-family') && style.getPropertyPriority('font') === 'important')
}

/** Preview in the same script-free frame. Never parse what someone typed as HTML or as a CSS rule. */
export function preview(doc: Document, edits: PartEdit[], parts: ScreenPart[]) {
  if (!edits.length) return
  const nodes = parts.map((part) => ({ part, element: elementOf(doc, part.path) }))
  let moved = false
  for (const { name, path, to } of edits) {
    const { element, part } = nodes.find(({ part }) => part.path === path && part.name === name) ?? {}
    if (!part || !element || element.getAttribute('data-name') !== name || !allowed(to)) throw new Error(problem)
    if ('arrange' in to) {
      moved = true
      if (to.arrange === 'up') element.previousElementSibling?.before(element)
      if (to.arrange === 'down') element.nextElementSibling?.after(element)
      if (to.arrange === 'remove') element.remove()
      if (to.arrange === 'copy') {
        const copy = element.cloneNode(true) as Element
        copy.setAttribute('data-name', `${name}-copy`)
        element.after(copy)
        nodes.push({ part: { ...part, name: `${name}-copy` }, element: copy })
      }
    } else if ('go' in to) {
      if (to.go === null) element.removeAttribute('data-go')
      else element.setAttribute('data-go', to.go)
    } else if ('text' in to) {
      const node = label(element)
      if (node) node.textContent = to.text
      else if (element.localName === 'input' || element.hasAttribute('placeholder') || element.hasAttribute('value')) {
        element.setAttribute(element.hasAttribute('value') && !element.hasAttribute('placeholder') ? 'value' : 'placeholder', to.text)
      } else if (element.localName === 'img') element.setAttribute('alt', to.text)
      else if (element.children.length === 0) element.textContent = to.text
      else throw new Error('Select the label itself to change its text.')
      part.text = to.text
    } else if ('picture' in to) {
      if (element.localName !== 'img') throw new Error('Select an image to replace it.')
      element.setAttribute('src', to.picture)
    } else {
      const style = (element as HTMLElement).style
      if ('hidden' in to) {
        if (to.hidden === part.hidden) continue
        if (to.hidden) {
          const priority = style.getPropertyPriority('display')
          element.setAttribute('data-hidden', style.display + (priority ? ' !important' : ''))
          style.setProperty('display', 'none', 'important')
        } else {
          // Let CSS separate the priority, including comments and escaped letters.
          const stored = element.ownerDocument.createElement('span').style
          stored.cssText = 'display:' + (element.getAttribute('data-hidden') ?? '')
          style.setProperty('display', stored.display, stored.getPropertyPriority('display'))
          element.removeAttribute('data-hidden')
        }
        part.hidden = to.hidden
      } else {
        const property = 'style' in to ? to.style.property : 'background' in to ? 'background' : 'color'
        if (lockedStyle(style, property)) throw new Error('This style is marked !important. Ask the designer to change it.')
        style.setProperty(property, 'style' in to ? to.style.value : ('background' in to ? to.background : to.text_color) ?? '')
      }
    }
  }
  if (moved) {
    parts.length = 0
    for (const { part, element } of nodes) {
      if (!element?.isConnected) continue
      part.path = pathOf(element)
      parts.push(part)
    }
  }
}

export function useHand(drafting: Drafting) {
  const key = own
  const [before, compare] = useState(false)
  const raw = drafting.drafts[key]?.text
  const draft = useMemo(() => read(raw), [raw])
  const others = useMemo(() => Object.entries(drafting.drafts).flatMap(([name, one]) => {
    if (name === key || !name.startsWith('hand ')) return []
    const found = read(one.text)
    return found ? [{ key: name, ...found }] : []
  }), [drafting.drafts, key])
  // Typing is in the input, outside the frame. Only refill the frame after
  // keeping those words, or a step, undo or comparison changes what it shows.
  const previewText = useMemo(() => draft && JSON.stringify({ thing: draft.thing, version: draft.version, html: draft.html,
    edits: before ? [] : draft.steps.slice(0, draft.at).flat() }), [draft, before])
  const shown = useMemo(() => previewText === null ? null : JSON.parse(previewText) as Preview, [previewText])
  const write = (next: Omit<Draft, 'request'>) => {
    compare(false)
    if (next.steps.length === 0 && !next.typing) drafting.throwAway(key)
    else drafting.write(key, JSON.stringify({ ...next, request: crypto.randomUUID() }))
  }
  const step = (screen: Shown, edits: PartEdit[], typing = false) => {
    if (draft && !sameScreen(draft, screen)) {
      toast({ text: 'Save the changes to the other screen first.', wrong: true })
      return
    }
    const start = draft ?? { thing: screen.view.thing, version: screen.view.version, html: screen.html, steps: [], at: 0, typing: null }
    if (typing) write({ ...start, typing: edits[0] ?? null })
    else write({ ...start, at: start.at + 1, steps: [...start.steps.slice(0, start.at), edits], typing: null })
  }
  const go = (at: number) => {
    if (draft && at >= 0 && at <= draft.steps.length) write({ ...draft, at, typing: null })
  }
  const saved = () => {
    if (raw !== undefined) drafting.putAway(key, raw)
    const source = draft?.resumed
    if (source && draft.at > 0 && source.key.startsWith('hand ') && source.request === draft.request) {
      const sent = drafting.drafts[source.key]?.text
      if (sent && read(sent)?.request === source.request) drafting.putAway(source.key, sent)
    }
    compare(false)
  }
  // The other window may still be writing. Work on a snapshot with the
  // same request number until something changes, then acknowledge only that snapshot.
  const resume = (name: string) => {
    const source = read(drafting.drafts[name]?.text)
    if (!source || raw !== undefined) return
    drafting.write(key, JSON.stringify({ ...source, resumed: { key: name, request: source.request } }))
    compare(false)
  }
  return { key, draft, shown, before, compare, step, go, saved, others, resume, unreadable: raw !== undefined && !draft }
}
