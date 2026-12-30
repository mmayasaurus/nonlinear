// Keep only the places where the shape changes. A very small PDF can describe
// millions of pages, most of them the same size as its first one.
export const GAP = 16
export const CANVAS_SIDE = 16_384
export const CANVAS_AREA = 16_777_216
// Beyond this a single-precision coordinate can't distinguish adjacent pixels.
const TRACK = 2 ** 24

/** Both sides need at least one canvas pixel, and one sheet must fit on the scroll track. */
export function pageRatio({ width, height }: { width: number; height: number }, shownWidth = 1) {
  const ratio = height / width
  if (!(width > 0 && height > 0 && Number.isFinite(shownWidth / width))) return undefined
  return ratio >= 1 / CANVAS_SIDE && ratio <= CANVAS_SIDE && shownWidth * ratio <= TRACK ? ratio : undefined
}

export function pagePlaces(count: number, ratio: number, width: number, room: number, measured: ReadonlyMap<number, number>) {
  const high = (shape: number) => Math.max(1, Math.round(width * shape))
  // Leave room between very thin strips of paper. Otherwise dozens of pages
  // start drawing together, even though almost nothing of them can be seen.
  const step = (height: number) => Math.max(height + GAP, Math.ceil(room / 5))
  const usual = step(high(ratio))
  let extra = 0
  const changes = [...measured].sort(([a], [b]) => a - b).map(([index, shape]) => {
    extra += step(high(shape)) - usual
    return { index, extra }
  })
  const top = (index: number) => {
    let lo = 0
    let hi = changes.length
    while (lo < hi) {
      const mid = lo + Math.floor((hi - lo) / 2)
      const change = changes[mid]
      if (change && change.index < index) lo = mid + 1
      else hi = mid
    }
    return GAP + usual * index + (changes[lo - 1]?.extra ?? 0)
  }
  const page = (index: number) => {
    const height = high(measured.get(index) ?? ratio)
    return { number: index + 1, top: top(index), height, step: step(height) }
  }
  const at = (y: number) => {
    let lo = 0
    let hi = count
    while (lo + 1 < hi) {
      const mid = lo + Math.floor((hi - lo) / 2)
      if (top(mid) <= y + GAP / 2) lo = mid
      else hi = mid
    }
    return lo
  }
  const height = top(count)
  // A browser cannot lay out an element billions of pixels tall. Keep the
  // scrollbar within exact whole pixels and place the sheets relative to it.
  const track = Math.min(height, TRACK)
  const offsetFor = (y: number) => {
    // Leave two windows at each end unscaled. A Page Up or Down there must
    // never hit the end of the scrollbar while there is still paper to read.
    const spare = 2 * room
    const part = (y - spare) / Math.max(1, height - room - 2 * spare)
    return Math.round((height - track) * Math.max(0, Math.min(1, part)))
  }
  return { at, page, count, height, track, offsetFor }
}

type Places = ReturnType<typeof pagePlaces>

/** The page under the middle of the window, and one spare page at each end. */
export function pagesNear({ at, page, count }: Places, top: number, height: number) {
  const first = at(top)
  const start = Math.max(0, first - 1)
  const end = Math.min(count, at(top + height) + 2)
  return { first, current: at(top + height / 2) + 1, near: Array.from({ length: end - start }, (_, i) => page(start + i)) }
}
