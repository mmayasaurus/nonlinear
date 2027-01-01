import { useEffect, useRef, useState } from 'react'
import { Lost, Refused } from '../../store/carrier.ts'
import { useNotNow, useStore } from '../../store/hooks.tsx'
import type { VersionView } from '../../wire/VersionView.ts'
import type { FileContent } from '../usage-and-files.ts'
import { fileKind, MOST_TO_PLAY, MOST_TO_READ, textParts } from './kinds.ts'

// What is in a file, as much of it as the page shows. It is fetched with the window's key and
// shown from memory. So no address of it ever opens by itself, and nothing in it runs.

export function isDamaged(why: unknown): why is Refused {
  return why instanceof Refused && typeof why.detail === 'object' && why.detail !== null && 'damaged' in why.detail && why.detail.damaged === true
}

/** What is fetched of a file. `nothing`: it can't be shown here, or is too big to play. */
export function howMuch(name: string, size: number): 'all' | 'beginning' | 'nothing' {
  switch (fileKind(name)) {
    case 'text':
    case 'page':
      return 'beginning'
    case 'picture':
    case 'pdf':
      return 'all'
    case 'sound':
    case 'film':
      return size > MOST_TO_PLAY ? 'nothing' : 'all'
    default:
      return 'nothing'
  }
}

/** The bytes of a text as letters. If they end in the middle of the file, a letter that was cut in
    two is left out. */
export function readText(bytes: ArrayBuffer, isWhole: boolean): FileContent {
  const [first, second] = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength))
  // Windows writes such files, and says so with the first two bytes.
  const written = first === 0xff && second === 0xfe ? 'utf-16le' : first === 0xfe && second === 0xff ? 'utf-16be' : 'utf-8'
  const text = new TextDecoder(written).decode(bytes, { stream: !isWhole })
  const last = isWhole && text !== '' ? textParts(text).parts.at(-1) : undefined
  return { state: 'text', text, ...(written !== 'utf-8' && { utf16: true as const }), whole: isWhole, lines: isWhole ? (last ? last.from + last.lines.length - 1 : 0) : null }
}

/** What is in one version of a file. Give the component that calls this another `key` for another
    version. */
export function useContent(name: string, { sha, size }: Pick<VersionView, 'sha' | 'size'>): FileContent {
  const store = useStore()
  const much = howMuch(name, size)
  const [content, setContent] = useState<FileContent>(much === 'nothing' ? { state: 'left' } : { state: 'fetching', got: null })
  const [tries, setTries] = useState(0)
  useEffect(() => {
    if (much === 'nothing') return
    const until = new AbortController()
    const fetched = async () => {
      const { blob, isWhole } = await store.fetchFile(sha, {
        until: until.signal,
        ...(much === 'beginning' && { first: MOST_TO_READ }),
        onProgress: (part) => { if (!until.signal.aborted) setContent({ state: 'fetching', got: Math.round(part * (much === 'beginning' ? Math.min(size, MOST_TO_READ) : size)) }) },
      })
      const now: FileContent = much === 'beginning' ? readText(await blob.arrayBuffer(), isWhole) : { state: 'here', blob }
      if (!until.signal.aborted) setContent(now)
    }
    fetched().catch((why: unknown) => {
      if (!until.signal.aborted) setContent({ state: 'refused', why: why instanceof Error ? why.message : String(why), ...(why instanceof Lost && { isLost: true }), ...(isDamaged(why) && { damaged: true }) })
    })
    return () => { until.abort() }
  }, [store, sha, size, much, tries])

  // One that didn't come because Nonlinear was away comes once it is back.
  const isAway = useNotNow() !== undefined
  const wasAway = useRef(isAway)
  const isLost = content.state === 'refused' && content.isLost === true
  useEffect(() => {
    if (wasAway.current && !isAway && isLost) {
      setContent({ state: 'fetching', got: null })
      setTries((n) => n + 1)
    }
    wasAway.current = isAway
  }, [isAway, isLost])
  return content
}
