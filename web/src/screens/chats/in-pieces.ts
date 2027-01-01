// An answer can be 200 KB long, and it grows ten times a second. `Markdown` is made for texts
// that stay as they are. So an answer is cut into parts that are finished, each of which is
// read once, and what is still being written, which is only shown as it is.

/** What tells about a line stands in its first letters: "1234567890. " has the most. */
const TELLS = 12
const listItem = /^(?:[-*+]|\d{1,9}[.)])(?:\s|$)/
/** Says where the links with this name lead, or is a footnote. */
const definition = /^ {0,3}\[[^\]\n]+\]:/

/** What code is in after this line, by the signs that began it. Nothing: in none. */
export function fenceAfter(fence: string | undefined, line: string): string | undefined {
  const [, signs, rest = ''] = /^\s*(`{3,}|~{3,})(.*)$/.exec(line) ?? []
  if (signs === undefined) return fence
  if (fence === undefined) return signs.startsWith('~') || !rest.includes('`') ? signs : undefined
  return signs.startsWith(fence) && rest.trim() === '' ? undefined : fence
}

export interface Pieces {
  /** Each is a text of its own. Once one is here it never changes. */
  done: string[]
  /** What is still being written. */
  coming: string
}

/** Cuts a text where a part of it is certainly over: at an empty line, outside of code, before
    a line that doesn't go on with a list. Whatever comes later, the parts stay the same. */
export function inPieces(text: string): Pieces {
  const done: string[] = []
  let from = 0
  let at = 0
  let fence: string | undefined
  let isList = false
  let isAfterEmpty = false
  while (at < text.length) {
    const end = text.indexOf('\n', at)
    const isOver = end !== -1
    const line = text.slice(at, isOver ? end : text.length)
    // Of the last line only the beginning is here. It can't tell yet what it is.
    const tells = isOver || line.length >= TELLS
    if (tells && fence === undefined && isAfterEmpty && at > from && /^\S/.test(line)) {
      const isItem = listItem.test(line)
      if (!(isList && isItem)) {
        done.push(text.slice(from, at))
        from = at
        isList = isItem
      }
      // A list can also begin right below other words.
    } else if (tells && fence === undefined && listItem.test(line)) isList = true
    if (!isOver) break
    fence = fenceAfter(fence, line)
    isAfterEmpty = line.trim() === ''
    at = end + 1
  }
  return { done, coming: text.slice(from) }
}

/** Whether one place says where the links of others lead. In code nothing does. */
function namesLinks(text: string): boolean {
  let fence: string | undefined
  return text.split('\n').some((line) => {
    const isCode = fence !== undefined
    fence = fenceAfter(fence, line)
    return !isCode && definition.test(line)
  })
}

/** The parts of an answer to which nothing comes any more. If one place in it says where the
    links of the others lead, it stays whole, or those would be no links. */
export function wholeInPieces(text: string): string[] {
  if (namesLinks(text)) return [text]
  const { done, coming } = inPieces(text)
  return coming === '' ? done : [...done, coming]
}

/** So many letters stand in one block while they come. */
const BLOCK = 4000

/** What is still being written, in blocks. Only the last one grows, so the browser doesn't
    lay out all of it again for each word, also if it is one line of 200 KB. */
export function inBlocks(text: string): string[] {
  const blocks: string[] = []
  let from = 0
  while (text.length - from > BLOCK) {
    const most = from + BLOCK
    const space = Math.max(text.lastIndexOf('\n', most - 1), text.lastIndexOf(' ', most - 1))
    let end = space > from + BLOCK / 2 ? space + 1 : most
    // Most emoji are two signs, and half of one is nothing.
    if (/[\udc00-\udfff]/.test(text.charAt(end))) end += 1
    blocks.push(text.slice(from, end))
    from = end
  }
  blocks.push(text.slice(from))
  return blocks
}
