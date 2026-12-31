import { useCallback, useEffect, useState } from 'react'
import { Lost } from '../../store/carrier.ts'
import { useStore } from '../../store/hooks.tsx'
import { fileKind, typed } from './kinds.ts'

export const MOST_THUMB = 20 * 1024 * 1024
export const MOST_THUMBS = 100 * 1024 * 1024

export interface PictureItem {
  key: string
  sha: string
  name: string
  size: number
}

/** Picks picture files within the per-file (20 MB) and combined (100 MB) thumbnail budgets. */
export function fitPictures(items: readonly PictureItem[]): { key: string; sha: string; name: string }[] {
  const byKey = new Map<string, { key: string; sha: string; name: string }>()
  let left = MOST_THUMBS
  for (const item of items) {
    if (fileKind(item.name) !== 'picture' || byKey.has(item.key)) continue
    if (item.size > Math.min(MOST_THUMB, left)) continue
    left -= item.size
    byKey.set(item.key, { key: item.key, sha: item.sha, name: item.name })
  }
  return [...byKey.values()]
}

/** Fetches thumbnail object URLs for picture files and revokes them when the set changes or unmounts.
    Retries automatically if the connection returns after a loss. */
export function usePictureUrls(wanted: readonly { key: string; sha: string; name: string }[], isAway: boolean): (key: string) => string | undefined {
  const store = useStore()
  const spec = JSON.stringify(wanted)
  const [loaded, setLoaded] = useState<{ spec: string; urls: ReadonlyMap<string, string>; lost: boolean }>({ spec: '[]', urls: new Map(), lost: false })
  const [wasAway, setWasAway] = useState(isAway)
  const [tries, setTries] = useState(0)
  if (wasAway !== isAway) {
    setWasAway(isAway)
    if (wasAway && !isAway && loaded.spec === spec && loaded.lost) setTries((n) => n + 1)
  }

  useEffect(() => {
    const items = JSON.parse(spec) as { key: string; sha: string; name: string }[]
    if (items.length === 0) return
    const until = new AbortController()
    const created: string[] = []
    for (const { key, sha, name } of items) {
      store.fetchFile(sha, { until: until.signal }).then(
        ({ blob }) => {
          if (until.signal.aborted) return
          const url = URL.createObjectURL(typed(blob, name))
          created.push(url)
          setLoaded((now) => {
            const urls = new Map(now.spec === spec ? now.urls : undefined)
            urls.set(key, url)
            return { spec, urls, lost: now.spec === spec && now.lost }
          })
        },
        (why: unknown) => {
          if (!until.signal.aborted && why instanceof Lost) {
            setLoaded((now) => ({ spec, urls: now.spec === spec ? now.urls : new Map(), lost: true }))
          }
        },
      )
    }
    return () => {
      until.abort()
      for (const url of created) URL.revokeObjectURL(url)
    }
  }, [store, spec, tries])

  return useCallback((key: string) => (loaded.spec === spec ? loaded.urls.get(key) : undefined), [loaded, spec])
}
