import type { ReactNode } from 'react'
import { AnyWords } from './any-words.tsx'
import { Button } from './button.tsx'
import { number } from './number.ts'
import { Popup } from './popup.tsx'
import { Scroller } from './scroller.tsx'
import './long-list.css'

/** A row of portraits or marks that would be too wide for its place. */
export function Counted({ label, count, preview, children }: {
  label: string
  count: number
  preview: ReactNode
  children: ReactNode | ((close: () => void) => ReactNode)
}) {
  const title = `${label}, ${number(count)}`
  return (
    <Popup label={title} width={300} button={<Button size="small" label={`Show ${title}`}><AnyWords inRow>{preview}</AnyWords>{number(count)}</Button>}>
      {(close) => <Scroller label={title} className="long-scroll">{typeof children === 'function' ? children(close) : children}</Scroller>}
    </Popup>
  )
}
