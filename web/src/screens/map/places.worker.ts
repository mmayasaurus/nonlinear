import { outline } from './outline.ts'
import { placed } from './places.ts'
import type { Answer, Asked } from './asked.ts'

// Runs beside the page, so that the window never stands still, however many issues there are.

self.onmessage = ({ data: { number, all, shown, wanted } }: MessageEvent<Asked>) => {
  const map = outline(all, shown, wanted)
  self.postMessage({ number, map, places: placed(map) } satisfies Answer)
}
