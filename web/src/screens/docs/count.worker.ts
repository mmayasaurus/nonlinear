import { Counter, wordCount, type Asked, type Numbers } from './count.ts'

let counter: Counter | undefined
self.onmessage = ({ data: { start, resume, updates, text, selection, compare } }: MessageEvent<Asked>) => {
  counter ??= new Counter(start ?? text, resume)
  const { mine, ...numbers } = counter.count(text, updates)
  self.postMessage({
    ...numbers,
    ...(selection !== undefined && { selected: wordCount(selection) }),
    // Usually the sender already has this exact text. After a joint edit it
    // needs the personal copy too, in case the next count fails.
    ...(mine !== undefined && (compare || (updates.length > 0 && mine !== text)) && { mine }),
  } satisfies Numbers)
}
