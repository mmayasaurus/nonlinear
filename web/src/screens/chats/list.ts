import { useEffect, useEffectEvent, useState } from 'react'

// These parts come from one preview or model list. Leaving it cancels
// interest in its reply, without holding up the next list.
export function useNextPart<K extends string | number, T>(
  key: K | undefined, from: number, total: number,
  read: (key: K) => Promise<T>, append: (part: T) => void,
) {
  const [failure, setFailure] = useState<{ key: K; says: string }>()
  const load = useEffectEvent(read)
  const add = useEffectEvent(append)
  useEffect(() => {
    if (key === undefined || from >= total) return
    let current = true
    load(key).then((part) => {
      if (current) add(part)
    }, (why: unknown) => {
      if (current) setFailure({ key, says: why instanceof Error ? why.message : String(why) })
    })
    return () => { current = false }
  }, [key, from, total])
  return failure && failure.key === key ? failure.says : undefined
}
