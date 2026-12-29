import type { ReactNode } from 'react'
import { Button } from '../parts/button.tsx'
import { useGoesAway } from '../parts/hanging.ts'
import { Scroller } from '../parts/scroller.tsx'
import { headHere } from './pieces.tsx'
import type { WalkProps } from './props.ts'

/** One page of a walk: what is on it scrolls, and its foot stays where it is. */
export function Page({ name, foot, wide = false, children }: { name: string; foot: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <div className="walk-page" data-wide={wide || undefined}>
      <Scroller label={name} className="walk-scroll">
        <div className="walk-column">{children}</div>
      </Scroller>
      {foot}
    </div>
  )
}

interface FootProps {
  /** "Later" is on every page. It leaves the walk as it is. */
  onLater?: () => void
  onBack?: (() => void) | undefined
  /** Something to press at the left, in place of "Later". */
  before?: ReactNode
  /** In a few words. Read out when it changes. */
  note: ReactNode
  /** What goes on, at the right. */
  children: ReactNode
}

export function Foot({ onLater, onBack, before, note, children }: FootProps) {
  return (
    <footer className="walk-foot">
      <div>
        {onLater && <Button size="tall" onPress={onLater}>Later</Button>}
        {before}
        {onBack && <Button look="quiet" size="tall" onPress={onBack}>Back</Button>}
        <p role="status">{note}</p>
        {children}
      </div>
    </footer>
  )
}

/** The way to everything on one page. It is there from the first page on. */
export function KnowHow({ onPage }: Pick<WalkProps, 'onPage'>) {
  return <Button ref={useGoesAway<HTMLButtonElement>(headHere)} onPress={() => { onPage({ on: 'sheet' }) }}>I know how this works</Button>
}
