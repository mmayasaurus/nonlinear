import type { Filter, Look } from './steps.ts'

// What is worked out pixel by pixel. WebKit has no `filter` on a canvas, so this does it. Nothing in here
// knows of the page.

export interface Pixels {
  readonly data: Uint8ClampedArray
  readonly width: number
  readonly height: number
}

/** Three lines, one for each of red, green and blue: its share of each of the three, and what is added. */
type Matrix = readonly [number, number, number, number, number, number, number, number, number, number, number, number]
const same: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]
/** First `one`, then `other`. */
function after(one: Matrix, other: Matrix): Matrix {
  const at = (row: number, column: number) => [0, 1, 2].reduce((sum, i) => sum + (other[row * 4 + i] ?? 0) * (one[i * 4 + column] ?? 0), column === 3 ? (other[row * 4 + 3] ?? 0) : 0)
  return Array.from({ length: 12 }, (_, i) => at(Math.floor(i / 4), i % 4)) as unknown as Matrix
}
const between = (from: Matrix, to: Matrix, share: number) => from.map((one, i) => one + ((to[i] ?? 0) - one) * share) as unknown as Matrix

/** How bright each of the three looks to an eye (Rec. 709). */
const [R, G, B] = [0.2126, 0.7152, 0.0722]
const strong = (much: number): Matrix => {
  const [r, g, b] = [R * (1 - much), G * (1 - much), B * (1 - much)]
  return [r + much, g, b, 0, r, g + much, b, 0, r, g, b + much, 0]
}
const apart = (much: number): Matrix => [much, 0, 0, 128 * (1 - much), 0, much, 0, 128 * (1 - much), 0, 0, much, 128 * (1 - much)]
const times = (r: number, g: number, b: number): Matrix => [r, 0, 0, 0, 0, g, 0, 0, 0, 0, b, 0]

const filters: Readonly<Record<Filter, Matrix>> = {
  none: same,
  gray: strong(0),
  sepia: [0.393, 0.769, 0.189, 0, 0.349, 0.686, 0.168, 0, 0.272, 0.534, 0.131, 0],
  warm: after(strong(1.15), times(1.1, 1.01, 0.84)),
  cool: after(strong(0.95), times(0.88, 1, 1.12)),
  vivid: after(strong(1.55), apart(1.12)),
  faded: after(after(strong(0.7), apart(0.78)), [1, 0, 0, 14, 0, 1, 0, 12, 0, 0, 1, 10]),
  negative: [-1, 0, 0, 255, 0, -1, 0, 255, 0, 0, -1, 255],
}

/** Everything about the colors in one step, so that nothing is cut off on the way. */
function matrixOf(look: Look): Matrix {
  const warm = look.warmth / 100
  return [
    between(same, filters[look.filter], look.strength / 100),
    // Up to three times as strong, and down to gray.
    strong(look.saturation > 0 ? 1 + look.saturation / 50 : 1 + look.saturation / 100),
    times(1 + 0.25 * warm, 1, 1 - 0.25 * warm),
    apart(look.contrast > 0 ? 1 + look.contrast / 50 : 1 + look.contrast / 125),
    [1, 0, 0, look.brightness * 1.1, 0, 1, 0, look.brightness * 1.1, 0, 0, 1, look.brightness * 1.1] as const,
  ].reduce(after, same)
}

/** Changes the colors in place. What is clear stays clear. */
export const recolor = (pixels: Pixels, look: Look) => { mix(pixels, matrixOf(look)) }

/** `invert(100%) hue-rotate(180deg) saturate(1.25)`, as the CSS filters have it. */
const forDark = after(after(filters.negative, [2 * R - 1, 2 * G, 2 * B, 0, 2 * R, 2 * G - 1, 2 * B, 0, 2 * R, 2 * G, 2 * B - 1, 0]), strong(1.25))
/** What Excalidraw does to a picture in the dark, where it turns the colors of the whole drawing around:
    turned around twice, the picture looks as it should. */
export const recolorForDark = (pixels: Pixels) => { mix(pixels, forDark) }

function mix({ data }: Pixels, [rr, rg, rb, r0, gr, gg, gb, g0, br, bg, bb, b0]: Matrix): void {
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0]
    data[i] = rr * r + rg * g + rb * b + r0
    data[i + 1] = gr * r + gg * g + gb * b + g0
    data[i + 2] = br * r + bg * g + bb * b + b0
  }
}

/** The mean of what is around each pixel, three times over, which looks like a lens out of focus. A clear
    pixel has no color to give. */
export function blur({ data, width, height }: Pixels, radius: number): void {
  const wide = Math.round(radius)
  if (wide < 1) return
  const most = Math.max(width, height)
  const line = new Float32Array(most * 4)
  const along = (start: number, step: number, count: number) => {
    const sum = [0, 0, 0, 0]
    const add = (at: number, sign: number) => {
      const i = start + Math.min(count - 1, Math.max(0, at)) * step
      const clear = (data[i + 3] ?? 0) * sign
      for (let c = 0; c < 3; c++) sum[c] = (sum[c] ?? 0) + (data[i + c] ?? 0) * clear
      sum[3] = (sum[3] ?? 0) + clear
    }
    for (let at = -wide; at <= wide; at++) add(at, 1)
    for (let at = 0; at < count; at++) {
      const clear = sum[3] ?? 0
      for (let c = 0; c < 3; c++) line[at * 4 + c] = clear === 0 ? 0 : (sum[c] ?? 0) / clear
      line[at * 4 + 3] = clear / (2 * wide + 1)
      add(at + wide + 1, 1)
      add(at - wide, -1)
    }
    for (let at = 0; at < count; at++) for (let c = 0; c < 4; c++) data[start + at * step + c] = line[at * 4 + c] ?? 0
  }
  for (let time = 0; time < 3; time++) {
    for (let y = 0; y < height; y++) along(y * width * 4, 4, width)
    for (let x = 0; x < width; x++) along(x * 4, width * 4, height)
  }
}

/** Fills everything around a spot that looks like it, up to where another color begins. `by`: the same
    picture in other colors, if those say what looks like it. */
export function fill({ data: to, width, height }: Pixels, x: number, y: number, color: readonly [number, number, number], { data }: Pixels = { data: to, width, height }, near = 40): void {
  const [left, top] = [Math.floor(x), Math.floor(y)]
  if (left < 0 || top < 0 || left >= width || top >= height) return
  const start = (top * width + left) * 4
  const [r0, g0, b0, a0] = [data[start] ?? 0, data[start + 1] ?? 0, data[start + 2] ?? 0, data[start + 3] ?? 0]
  const done = new Uint8Array(width * height)
  const fits = (at: number) => {
    if (done[at]) return false
    const i = at * 4
    const alpha = data[i + 3] ?? 0
    if (Math.abs(alpha - a0) > near * 2) return false
    // A clear pixel has a color that nobody sees.
    if (alpha < 16 && a0 < 16) return true
    return Math.abs((data[i] ?? 0) - r0) <= near && Math.abs((data[i + 1] ?? 0) - g0) <= near && Math.abs((data[i + 2] ?? 0) - b0) <= near
  }
  const waiting = [top * width + left]
  for (let at = waiting.pop(); at !== undefined; at = waiting.pop()) {
    if (!fits(at)) continue
    const row = Math.floor(at / width) * width
    let [from, to] = [at, at]
    while (from > row && fits(from - 1)) from--
    while (to < row + width - 1 && fits(to + 1)) to++
    for (let one = from; one <= to; one++) {
      done[one] = 1
      // Only the first of those side by side has to wait: it finds the others.
      for (const next of [one - width, one + width]) {
        if (next >= 0 && next < width * height && fits(next) && (one === from || !fits(next - 1))) waiting.push(next)
      }
    }
  }
  const [red, green, blue] = color
  for (let at = 0; at < done.length; at++) {
    // An edge is a mix of both sides. Half of the color goes there, so that no pale line stays around it.
    const isEdge = !done[at] && ((at % width > 0 && done[at - 1]) || (at % width < width - 1 && done[at + 1]) || done[at - width] || done[at + width])
    if (!done[at] && !isEdge) continue
    const i = at * 4
    // What is clear has a color too, that nobody sees. The less of it there is, the less it counts.
    const clear = isEdge ? (to[i + 3] ?? 0) : 0
    const all = clear + 255
    to[i] = ((to[i] ?? 0) * clear + red * 255) / all
    to[i + 1] = ((to[i + 1] ?? 0) * clear + green * 255) / all
    to[i + 2] = ((to[i + 2] ?? 0) * clear + blue * 255) / all
    to[i + 3] = isEdge ? all / 2 : 255
  }
}

export function rgbOf(hex: string): [number, number, number] {
  const number = Number.parseInt(hex.slice(1), 16)
  return [(number >> 16) & 255, (number >> 8) & 255, number & 255]
}
export const hexOf = (r: number, g: number, b: number) => `#${[r, g, b].map((one) => one.toString(16).padStart(2, '0')).join('')}`
