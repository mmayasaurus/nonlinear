import Color from 'colorjs.io'
import { markdown } from '../../guide/forms.ts'
import { hexOf } from '../../theme/contrast.ts'
import type { StylesRead } from '../../wire/StylesRead.ts'
import { entries, groups, kinds, type Entry, type Group, type Reading } from './look-values.ts'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import { allowed } from './hand.ts'
import { original, sheet } from './picture/draw.ts'
import { asPicture } from './picture/kind.ts'

export type ReadStyles = (css: string, html: string | null, look?: ProjectLook) => Promise<StylesRead>

const names: [string, Group][] = [
  ['font-size-', 'sizes'], ['font-family-', 'fonts'], ['text-size-', 'sizes'], ['border-radius-', 'corners'],
  ['radius-', 'corners'], ['spacing-', 'spacing'], ['box-shadow-', 'shadows'],
  ...kinds.filter((kind) => kind !== 'colors' && kind !== 'parts').map((kind): [string, Group] => [groups[kind].prefix, kind]),
]
const plain = new Map<string, [Group, string]>([
  ['color', ['colors', 'text']], ['background-color', ['colors', 'background']], ['font-family', ['fonts', 'body']],
  ['font-size', ['sizes', 'body']], ['border-radius', ['corners', 'default']], ['box-shadow', ['shadows', 'default']],
  ['gap', ['spacing', 'gap']], ['padding', ['spacing', 'padding']], ['margin', ['spacing', 'margin']],
])

// The core has already read the rules and declarations with cssparser.
// Only names and individual values reach here, never a sheet to install.
function named(property: string): [Group, string] | undefined {
  if (!property.startsWith('--')) return plain.get(property)
  const name = property.slice(2)
  // To CSS "bold" is the name of a font as good as any.
  if (['font-weight', 'font-style', 'font-stretch', 'font-variant', 'font-feature', 'font-variation', 'font-display'].some((other) => name.startsWith(other))) return
  if (['font-size', 'font-family', 'border-radius', 'box-shadow'].includes(name)) return plain.get(name)
  for (const [prefix, kind] of names) {
    if (name.startsWith(prefix)) return [kind, name.slice(prefix.length)]
    if (name.endsWith('-' + prefix.slice(0, -1))) return [kind, name.slice(0, -prefix.length)]
  }
  if (['space', 'spacing', 'gap'].includes(name)) return ['spacing', name]
  if (['radius', 'corner'].includes(name)) return ['corners', name]
  if (name === 'shadow') return ['shadows', name]
  if (name === 'font') return ['fonts', name]
  if (name === 'size') return ['sizes', name]
  return ['colors', name]
}

// The core decides again when the look is saved: `is_a_font` in canvas/look.rs and `shadow` in canvas/css.rs. What is
// taken here has to pass there, or one value of a file would hold up all the others.
function isFont(text: string) {
  if (new TextEncoder().encode(text).length > 200) return false
  let open = ''
  for (const letter of text) {
    if (letter === '"' || letter === "'") open = open === '' ? letter : open === letter ? '' : open
    else if (!/[\p{Alphabetic}\p{N} ,_.-]/u.test(letter)) return false
  }
  return open === ''
}

function isColorName(word: string) {
  if (!/^[a-z]+$/i.test(word)) return false
  if (word.toLowerCase() === 'currentcolor') return true
  try {
    return !!new Color(word)
  } catch {
    return false
  }
}

function isShadow(text: string) {
  if (text === 'none') return true
  // What stands in the brackets of a color is every second piece.
  const pieces = text.split(/[()]/)
  return pieces.length % 2 === 1 && pieces.every((piece, i) => {
    if (i % 2 === 1) {
      const numbers = piece.split(/[ ,/]+/).filter(Boolean)
      return numbers.length >= 3 && numbers.length <= 4 && numbers.every((one) => /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)%?$/.test(one))
    }
    const words = piece.split(/[ ,]+/)
    if (i < pieces.length - 1 && !['rgb', 'rgba', 'hsl', 'hsla'].includes(words.pop()?.toLowerCase() ?? '')) return false
    return words.filter(Boolean).every((one) => one === '0' || one.toLowerCase() === 'inset' || /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em)$/.test(one)
      || (one.startsWith('#') ? allowed({ text_color: one }) : isColorName(one)))
  })
}

function valueOf(kind: Group, raw: string): string | undefined {
  // Of another value, which this one doesn't know.
  if (!raw || (kind !== 'parts' && raw.startsWith('var('))) return
  if (kind === 'parts') return raw
  if (kind === 'logos') return allowed({ picture: raw }) ? raw : undefined
  if (kind === 'colors') {
    if (raw.startsWith('#') && allowed({ text_color: raw })) return raw
    try {
      const color = new Color(raw)
      if (!color.inGamut('srgb')) return
      return color.to('srgb').toString({ format: 'hex' })
    } catch {
      return
    }
  }
  if (kind === 'fonts' || kind === 'shadows') {
    // A long one usually stands on several lines.
    const line = raw.split(/\s+/).join(' ').trim()
    return (kind === 'fonts' ? isFont(line) : isShadow(line)) && CSS.supports(kind === 'fonts' ? 'font-family' : 'box-shadow', line) ? line : undefined
  }
  return allowed({ style: { property: 'font-size', value: raw } }) ? raw : undefined
}

const keyOf = (name: string) => name.toLowerCase().split(' ').filter(Boolean).join('-')
const letters = 'abcdefghijklmnopqrstuvwxyz'
const validName = (kind: Group, name: string) => name.length > 0 && name.length <= 40 && !name.startsWith('-')
  && (kind !== 'colors' || letters.includes(name.charAt(0)))
  && Array.from(name).every((c) => (letters + '0123456789-').includes(c))

function put(out: Reading, file: string, from: string, group: [Group, string] | undefined, raw: string, dark: boolean) {
  const value = group && valueOf(group[0], raw)
  if (!group || !value || !validName(...group)) {
    out.left.push(`${file} · ${from}: ${raw}`)
    return
  }
  const [kind, name] = group
  const source: [string, string] = [file, from]
  const row: Entry = dark ? { kind, name, value: '', dark: value, dark_source: source } : { kind, name, value, source }
  out.rows.push(row)
  return row
}

export function fromCSS(file: string, read: StylesRead): Reading {
  const out: Reading = { rows: [], left: read.left_out.map((line) => `${file} · ${line}`) }
  for (const [property, value, dark] of read.values) put(out, file, property, named(property), value, dark)
  return out
}

// DESIGN.md subset: a heading per kind, a bullet per named value, optional
// indented Dark and Use lines. Quote multiline values so HTML stays data.
const reserved = (text: string) => ['://', '<', 'url(', '@import', 'javascript:', 'data:', 'mailto:'].some((part) => text.toLowerCase().includes(part))
function written(text: string, guidance = false) {
  // Keep examples in guidance literal even when they look like links, HTML or CSS.
  if (guidance && reserved(text)) {
    return JSON.stringify(text).replaceAll('<', '\\u003c').replaceAll(':', '\\u003a').replaceAll('(', '\\u0028').replaceAll('@', '\\u0040')
  }
  return text.includes('\n') || text.includes('\r') || text.startsWith('"') || text.startsWith('`') || text.trim() !== text || text.includes('<') ? JSON.stringify(text).replaceAll('<', '\\u003c') : text
}
function readText(raw: string) {
  if (!raw.startsWith('"')) return raw
  try {
    const text: unknown = JSON.parse(raw)
    return typeof text === 'string' ? text : raw
  } catch {
    return raw
  }
}

export function designOf(look: ProjectLook) {
  const lines = ['# Project look']
  let last: Group | undefined
  for (const one of entries(look)) {
    if (last !== one.kind) lines.push('', '## ' + groups[one.kind].title, '')
    last = one.kind
    lines.push(`- ${one.name}: ${written(one.value)}`)
    if (one.dark) lines.push('  Dark: ' + written(one.dark))
    if (one.usage) lines.push('  Use: ' + written(one.usage, true))
  }
  return lines.join('\n') + '\n'
}

export function fromDesign(file: string, text: string): Reading {
  const out: Reading = { rows: [], left: [] }
  let kind: Group | undefined
  let last: Entry | undefined
  let dark = false
  // Read only actual headings and top-level bullets. Keep their original
  // spelling, including CSS quotes. Fences, links and HTML never become a page.
  const lines = new Map<number, 'heading' | 'item' | 'detail'>()
  for (const block of markdown(text)) {
    if (block.type !== 'element' || !block.position) continue
    if (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(block.tagName)) lines.set(block.position.start.line, 'heading')
    if (block.tagName !== 'ul') continue
    for (const item of block.children) {
      if (item.type !== 'element' || item.tagName !== 'li' || !item.position) continue
      const { start } = item.position
      lines.set(start.line, 'item')
      // A nested list, quote or code block can't supply details for its parent.
      for (const child of item.children) {
        if (!child.position || !(child.type === 'text' || (child.type === 'element' && child.tagName === 'p'))) continue
        const { start: from, end } = child.position
        for (let i = Math.max(start.line + 1, from.line); i <= end.line; i++) lines.set(i, 'detail')
      }
    }
  }
  for (const [i, line] of text.split('\n').entries()) {
    const trim = line.trim()
    if (!trim) continue
    const form = lines.get(i + 1)
    if (form !== 'detail') last = undefined
    if (!form || (form === 'detail' && !line.startsWith('  ') && !line.startsWith('\t'))) {
      out.left.push(`${file} · ${trim}`)
      continue
    }
    if (form === 'heading' && !trim.startsWith('## ')) {
      kind = undefined
      if (trim !== '# Project look') out.left.push(`${file} · ${trim}`)
      continue
    }
    if (form === 'heading') {
      const heading = trim.slice(3).trim().toLowerCase()
      dark = heading.startsWith('dark ')
      const name = dark ? heading.slice(5) : heading.startsWith('light ') ? heading.slice(6) : heading
      kind = kinds.find((id) => name === id || name === groups[id].title.toLowerCase() || name === groups[id].one)
      if (!kind) out.left.push(`${file} · ${trim}`)
      continue
    }
    const at = trim.indexOf(':')
    const raw = trim.slice(at + 1).trim()
    const value = raw.startsWith('`') && raw.endsWith('`') ? raw.slice(1, -1) : readText(raw)
    if (form === 'item' && kind && at > 2 && (trim.startsWith('- ') || trim.startsWith('* '))) {
      let name = trim.slice(2, at).trim()
      for (const mark of ['**', '`']) {
        if (name.startsWith(mark) && name.endsWith(mark)) name = name.slice(mark.length, -mark.length)
      }
      last = put(out, file, name, [kind, keyOf(name)], value, dark)
    } else if (last && form === 'detail' && trim.startsWith('Dark:')) {
      put(out, file, last.name, [last.kind, last.name], value, true)
    } else if (last && form === 'detail' && trim.startsWith('Use:') && value && !last.usage && !reserved(raw)) {
      last.usage = value
    } else {
      out.left.push(`${file} · ${trim}`)
    }
  }
  return out
}

export async function checkedParts(rows: Entry[], read: ReadStyles, importing = false): Promise<Reading> {
  const left: string[] = []
  const checked: Entry[] = []
  for (const one of rows) {
    if (one.kind !== 'parts') { checked.push(one); continue }
    const next = { ...one }
    for (const side of ['value', 'dark'] as const) {
      const value = one[side]
      if (!value) continue
      const source = (side === 'value' ? one.source : one.dark_source)?.join(' · ') ?? one.name
      try {
        const { html, left_out: omitted } = await read('', value)
        for (const item of omitted) left.push(`${source} · ${item}`)
        if (!html?.trim()) throw new Error('No HTML remains after filtering. Add a visible element.')
        next[side] = html
      } catch (why) {
        const message = `${source} · ${why instanceof Error ? why.message : 'Check the HTML and try again.'}`
        if (!importing) throw new Error(message, { cause: why })
        left.push(message)
        next[side] = ''
      }
    }
    if (next.value || next.dark) checked.push(next)
  }
  return { rows: checked, left }
}

/** Most frequent actual pixels, without averaging colors that aren’t in the picture. */
export function palette(data: Uint8ClampedArray) {
  const counts = new Map<string, number>()
  const stride = Math.max(1, Math.floor(data.length / (4 * 262144))) * 4
  for (let i = 0; i < data.length; i += stride) {
    const alpha = data[i + 3]
    if (!alpha) continue
    const color = hexOf([...data.subarray(i, i + (alpha === 255 ? 3 : 4))])
    counts.set(color, (counts.get(color) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([color]) => color)
}

/** A logo goes into every screen, every pick and every version of the look. This is enough for 256 points on a sharp display. */
const LOGO = 512

export async function readFiles(files: readonly File[], read: ReadStyles, as: 'styles' | 'logo' | 'colors', dark: boolean): Promise<Reading> {
  const out: Reading = { rows: [], left: [] }
  for (const file of files) {
    try {
      if (as === 'styles') {
        const text = await file.text()
        const result = file.name.toLowerCase().endsWith('.css') ? fromCSS(file.name, await read(text, null)) : fromDesign(file.name, text)
        const clean = await checkedParts(result.rows, read, true)
        for (const one of clean.rows) out.rows.push(one)
        for (const line of result.left) out.left.push(line)
        for (const line of clean.left) out.left.push(line)
        if (!result.rows.length && !result.left.length) out.left.push(`${file.name} · No styles found`)
      } else {
        const picture = await asPicture(file)
        if (!picture.type || picture.type === 'image/svg+xml') throw new Error('Choose a PNG, JPEG, GIF or WebP picture.')
        const canvas = await original(picture)
        if (as === 'logo') {
          const by = Math.min(1, LOGO / Math.max(canvas.width, canvas.height))
          const logo = by < 1 ? sheet(canvas.width * by, canvas.height * by) : canvas
          if (logo !== canvas) {
            const context = logo.getContext('2d')
            if (!context) throw new Error('Choose a smaller picture.')
            context.imageSmoothingQuality = 'high'
            context.drawImage(canvas, 0, 0, logo.width, logo.height)
            out.left.push(`${file.name} · Reduced to ${String(logo.width)} × ${String(logo.height)} px`)
          }
          put(out, file.name, 'logo', ['logos', 'main'], logo.toDataURL(), dark)
        } else {
          const context = canvas.getContext('2d')
          if (!context) throw new Error('Choose a smaller picture.')
          const colors = palette(context.getImageData(0, 0, canvas.width, canvas.height).data)
          if (!colors.length) out.left.push(`${file.name} · All pixels are transparent`)
          colors.forEach((color, i) => put(out, file.name, color, ['colors', 'sample-' + String(i + 1)], color, dark))
        }
      }
    } catch (why) {
      out.left.push(`${file.name} · ${why instanceof Error ? why.message : 'The file couldn’t be read. Choose it again.'}`)
    }
  }
  return out
}
