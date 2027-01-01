import { Counter, wordCount, type Asked, type Numbers } from './count.ts'

let counter: Counter | undefined
self.onmessage = ({ data: { start, updates, text, selection, compare } }: MessageEvent<Asked>) => {
  counter ??= new Counter(start ?? text)
  const { mine, ...numbers } = counter.count(text, updates)
  self.postMessage({
    ...numbers,
    ...(selection !== undefined && { selected: wordCount(selection) }),
    ...(compare && mine !== undefined && { mine }),
  } satisfies Numbers)
}
