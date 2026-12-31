import { blur, fill, recolor, rgbOf } from './pixels.ts'
import { isPlain, plain, sizeAfter, type Cut, type Look, type Step, type Touched, type Way } from './steps.ts'

// Does the steps to a picture. The same code draws what somebody sees and what is saved.

type Drawing = CanvasRenderingContext2D

export function sheet(w: number, h: number): HTMLCanvasElement {
  return Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) })
}
function on(canvas: HTMLCanvasElement): Drawing {
  // Without this WebKit asks the graphics card for the pixels each time.
  const its = canvas.getContext('2d', { willReadFrequently: true })
  if (!its) throw new Error('This picture is too big to change here.')
  return its
}
const copyOf = (from: HTMLCanvasElement) => {
  const made = sheet(from.width, from.height)
  on(made).drawImage(from, 0, 0)
  return made
}

/** A smaller copy of a big picture, for as long as a slider moves, and by how much it is smaller. */
export function smaller(from: HTMLCanvasElement, most = 1_400): { picture: HTMLCanvasElement; by: number } | null {
  const by = most / Math.max(from.width, from.height)
  if (by >= 1) return null
  const picture = sheet(from.width * by, from.height * by)
  const its = on(picture)
  its.imageSmoothingQuality = 'high'
  its.drawImage(from, 0, 0, picture.width, picture.height)
  return { picture, by }
}

/** A picture as it came, in its own size. One that is made of lines has none, and gets a big one. */
export async function original(blob: Blob): Promise<HTMLCanvasElement> {
  const address = URL.createObjectURL(blob)
  try {
    const picture = new Image()
    picture.src = address
    await picture.decode()
    const [w, h] = [picture.naturalWidth || 300, picture.naturalHeight || 200]
    const scale = blob.type === 'image/svg+xml' ? Math.max(1, 1600 / Math.max(w, h)) : 1
    const made = sheet(w * scale, h * scale)
    on(made).drawImage(picture, 0, 0, made.width, made.height)
    return made
  } finally {
    URL.revokeObjectURL(address)
  }
}

/** The picture in its colors, before anything is drawn on it. */
export function inColors(from: HTMLCanvasElement, look: Look): HTMLCanvasElement {
  if (isPlain(look)) return from
  let made = copyOf(from)
  if (look.blur > 0) {
    // As wide as the picture is big, so that it looks the same in a small one. A strong blur leaves nothing
    // small, so it is worked out on a smaller copy, and is as quick as a weak one.
    const radius = (look.blur / 100) * 0.03 * Math.max(from.width, from.height)
    const share = Math.max(1, Math.floor(radius / 4))
    const small = sheet(from.width / share, from.height / share)
    const its = on(small)
    its.drawImage(from, 0, 0, small.width, small.height)
    const pixels = its.getImageData(0, 0, small.width, small.height)
    blur(pixels, Math.max(1, radius / share))
    its.putImageData(pixels, 0, 0)
    made = sheet(from.width, from.height)
    const over = on(made)
    over.imageSmoothingQuality = 'high'
    over.drawImage(small, 0, 0, made.width, made.height)
  }
  const its = on(made)
  const pixels = its.getImageData(0, 0, made.width, made.height)
  recolor(pixels, look)
  its.putImageData(pixels, 0, 0)
  return made
}

function lineOf(way: Way): Path2D {
  const path = new Path2D()
  const [first] = way
  if (!first) return path
  path.moveTo(...first)
  // A single press is a dot.
  if (way.length === 1) path.lineTo(first[0] + 0.01, first[1])
  for (const spot of way.slice(1)) path.lineTo(...spot)
  return path
}
/** The outline of a shape that fills a picture. */
function outlineOf(cut: Cut, w: number, h: number): Path2D {
  const path = new Path2D()
  const at = (x: number, y: number) => [x * w, y * h] as const
  if (cut === 'circle') path.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, 2 * Math.PI)
  else if (cut === 'rounded') path.roundRect(0, 0, w, h, Math.min(w, h) * 0.12)
  else if (cut === 'diamond') {
    for (const [x, y] of [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]] as const) path.lineTo(...at(x, y))
  } else if (cut === 'star') {
    // Ten corners, by turns far out and close to the middle. It touches the edges at the top, left and right.
    for (let i = 0; i < 10; i++) {
      const [turn, far] = [(Math.PI * i) / 5, i % 2 === 0 ? 1 : 0.45]
      path.lineTo(...at(0.5 + (Math.sin(turn) * far) / 1.902, (1 - Math.cos(turn) * far) / 1.809))
    }
  } else {
    path.moveTo(...at(0.5, 1))
    path.bezierCurveTo(...at(0.12, 0.72), ...at(0, 0.5), ...at(0, 0.3))
    path.bezierCurveTo(...at(0, -0.06), ...at(0.42, -0.08), ...at(0.5, 0.2))
    path.bezierCurveTo(...at(0.58, -0.08), ...at(1, -0.06), ...at(1, 0.3))
    path.bezierCurveTo(...at(1, 0.5), ...at(0.88, 0.72), ...at(0.5, 1))
  }
  path.closePath()
  return path
}

/** What only draws over the picture: this also shows it while the hand is still at it. */
export function paint(its: Drawing, step: Step): void {
  its.save()
  its.lineCap = 'round'
  its.lineJoin = 'round'
  if ('stroke' in step || 'erase' in step) {
    const { way, width } = 'stroke' in step ? step.stroke : step.erase
    if ('stroke' in step) its.strokeStyle = step.stroke.color
    else its.globalCompositeOperation = 'destination-out'
    its.lineWidth = width
    its.stroke(lineOf(way))
  } else if ('shape' in step) {
    const { kind, from: [x, y], to: [right, bottom], width, color, isFull } = step.shape
    its.strokeStyle = color
    its.fillStyle = color
    its.lineWidth = width
    const path = new Path2D()
    if (kind === 'box') path.rect(Math.min(x, right), Math.min(y, bottom), Math.abs(right - x), Math.abs(bottom - y))
    else if (kind === 'ellipse') path.ellipse((x + right) / 2, (y + bottom) / 2, Math.abs(right - x) / 2, Math.abs(bottom - y) / 2, 0, 0, 2 * Math.PI)
    else {
      path.moveTo(x, y)
      path.lineTo(right, bottom)
      if (kind === 'arrow') {
        const turn = Math.atan2(bottom - y, right - x)
        const long = Math.min(Math.hypot(right - x, bottom - y) / 2, width * 5)
        for (const by of [0.5, -0.5]) {
          path.moveTo(right, bottom)
          path.lineTo(right - long * Math.cos(turn + by), bottom - long * Math.sin(turn + by))
        }
      }
    }
    if (isFull && (kind === 'box' || kind === 'ellipse')) its.fill(path)
    its.stroke(path)
  } else if ('text' in step) {
    const { words, x, y, size, color } = step.text
    its.fillStyle = color
    its.textBaseline = 'top'
    its.font = `600 ${String(size)}px ${getComputedStyle(document.documentElement).getPropertyValue('--font-app') || 'sans-serif'}`
    for (const [i, line] of words.split('\n').entries()) its.fillText(line, x, y + i * size * 1.25)
  }
  its.restore()
}

/** Does one step, and leaves the picture before it as it was. `came`: that picture in the colors that it
    came in. */
export function doStep(from: HTMLCanvasElement, step: Step, came = from): HTMLCanvasElement {
  if ('stroke' in step || 'erase' in step || 'shape' in step || 'text' in step) {
    const made = copyOf(from)
    paint(on(made), step)
    return made
  }
  if ('fill' in step) {
    const made = copyOf(from)
    const its = on(made)
    const pixels = its.getImageData(0, 0, made.width, made.height)
    fill(pixels, step.fill.x, step.fill.y, rgbOf(step.fill.color), came === from ? pixels : on(came).getImageData(0, 0, made.width, made.height))
    its.putImageData(pixels, 0, 0)
    return made
  }
  const { w, h } = sizeAfter({ w: from.width, h: from.height }, step)
  const made = sheet(w, h)
  const its = on(made)
  its.imageSmoothingQuality = 'high'
  if ('turn' in step) {
    its.translate(w / 2, h / 2)
    its.rotate((step.turn * Math.PI) / 2)
    its.drawImage(from, -from.width / 2, -from.height / 2)
  } else if ('mirror' in step) {
    its.translate(step.mirror === 'x' ? w : 0, step.mirror === 'y' ? h : 0)
    its.scale(step.mirror === 'x' ? -1 : 1, step.mirror === 'y' ? -1 : 1)
    its.drawImage(from, 0, 0)
  } else if ('crop' in step) its.drawImage(from, -step.crop.x, -step.crop.y)
  else {
    if ('cut' in step) its.clip(outlineOf(step.cut, w, h))
    its.drawImage(from, 0, 0, w, h)
  }
  return made
}

/** Does all steps, and keeps each picture on the way. So a new step, or one that is taken back, only does
    what is new. */
export class Steps {
  #below: HTMLCanvasElement | null = null
  #look: Look | null = null
  /** The first is the picture without any step. `null`: it was let go of, because all of them take a lot
      of room. */
  #done: { step: Step | null; picture: HTMLCanvasElement | null }[] = []
  /** The same steps without the colors that were set. */
  #came: Steps | null = null

  /** `below`: the original, or what was cut out of it. */
  draw(below: HTMLCanvasElement, { look, steps }: Pick<Touched, 'look' | 'steps'>): HTMLCanvasElement {
    const isNew = this.#below !== below || this.#look !== look
    // It takes as much room as all of this, so it goes as soon as nothing needs it.
    if (this.#below !== below || isPlain(look) || !steps.some((step) => 'fill' in step)) this.#came = null
    let same = 0
    while (!isNew && same < steps.length && this.#done[same + 1]?.step === steps[same]) same++
    if (isNew || !this.#done[same]?.picture) {
      const first = isNew ? null : this.#done[0]?.picture
      this.#done = [{ step: null, picture: first ?? inColors(below, look) }]
      same = 0
    }
    this.#below = below
    this.#look = look
    this.#done.length = same + 1
    let picture = this.#done[same]?.picture ?? below
    // Of a big one only the last few stay. The first always does, because the colors take longest.
    const keeps = Math.max(2, Math.floor(60_000_000 / (picture.width * picture.height)))
    for (const [i, step] of [...steps.entries()].slice(same)) {
      // How far a fill goes is told by the picture as it came. Else another filter would send it elsewhere.
      const came = 'fill' in step && !isPlain(look) ? (this.#came ??= new Steps()).draw(below, { look: plain, steps: steps.slice(0, i) }) : picture
      picture = doStep(picture, step, came)
      this.#done.push({ step, picture })
      const old = this.#done.length - 1 - keeps
      if (old > 0) this.#done.splice(old, 1, { step: this.#done[old]?.step ?? null, picture: null })
    }
    return picture
  }
}

/** What is saved. A photo stays a photo, unless something in it is clear now. */
export async function saved(picture: HTMLCanvasElement, type: string): Promise<Blob> {
  const { data } = on(picture).getImageData(0, 0, picture.width, picture.height)
  let isFull = type === 'image/jpeg'
  for (let i = 3; isFull && i < data.length; i += 4) isFull = data[i] === 255
  const blob = await new Promise<Blob | null>((done) => { picture.toBlob(done, isFull ? 'image/jpeg' : 'image/png', 0.93) })
  if (!blob) throw new Error('This picture is too big to save. Make it smaller and try again.')
  return blob
}
