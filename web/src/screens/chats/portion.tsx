import { useRef, useState } from 'react'
import { More } from '../../parts/long-list.tsx'
import { Button } from '../../parts/button.tsx'
import { Goes } from './keeps-focus.tsx'

// Menu items and their foot have to be passed separately to React Aria.
export function usePortion<T>(rows: readonly T[], query: string, first: number) {
  const more = useRef<HTMLDivElement>(null)
  const fewer = useRef<HTMLButtonElement>(null)
  const [opened, setOpened] = useState({ query, count: first })
  const count = opened.query === query ? opened.count : first
  const shown = rows.slice(0, count)
  const next = Math.min(15, rows.length - shown.length)
  const buttons = next > 0 || count > first ? <>
    <span role="status">{shown.length} of {rows.length} shown</span>
    {next > 0 && <div ref={more}><More count={next} open={count > first} returnTo={() => fewer.current} onPress={() => { setOpened({ query, count: shown.length + next }) }} /></div>}
    {count > first && <Goes returnTo={() => more.current?.querySelector('button')}><Button ref={fewer} look="text" onPress={() => { setOpened({ query, count: first }) }}>Show fewer</Button></Goes>}
  </> : null
  return { rows: shown, buttons }
}
