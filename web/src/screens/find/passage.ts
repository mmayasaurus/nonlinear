import { use, useLayoutEffect } from 'react'
import { Around } from '../shell/around.ts'
import type { FindPlace } from '../../wire/FindPlace.ts'

/** A result names only the version and the range, never the words on the page. */
export function readPlace(value: string): FindPlace | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)\.(\d+)(?:\.(\d+))?$/.exec(value)
  if (!match) return undefined
  const [, id, version, from, to, page] = match
  return { id: Number(id), version: Number(version), from: Number(from), to: Number(to), ...(page && { pdf_page: Number(page) }) }
}

/** The server counts UTF-8 bytes. Markdown and the editor count lines from zero. */
export function passageOf(text: string, at: FindPlace) {
  const all = new TextEncoder().encode(text)
  if (at.from >= at.to || at.to > all.length) return undefined
  const read = new TextDecoder()
  const before = read.decode(all.subarray(0, at.from))
  const part = read.decode(all.subarray(at.from, at.to))
  const start = before.length
  return { line: before.split('\n').length - 1, start, end: start + part.length, text: part.trim() }
}

export function markResult(one: Element | null | undefined) {
  if (!one) return
  one.setAttribute('data-found-passage', '')
  one.scrollIntoView({ block: 'center' })
  return () => { one.removeAttribute('data-found-passage') }
}

/** One jump on arrival. A later refresh leaves the reader where they are. */
export function useMarkResult(selector: string | undefined) {
  const pane = use(Around)?.pane
  useLayoutEffect(() => {
    if (!selector) return
    const root = pane === undefined ? document : document.querySelector(`[data-pane="${String(pane)}"]`)
    return markResult(root?.querySelector(selector))
  }, [pane, selector])
}
