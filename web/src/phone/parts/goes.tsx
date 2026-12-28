import type { ReactNode } from 'react'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'

/** Around something to press that can go away, because of the press or by itself. The focus goes
    where `returnTo` says then, or to the page. It takes no room of its own. */
export function Goes({ returnTo, children }: { returnTo?: ReturnTo; children: ReactNode }) {
  return <div ref={useGoesAway<HTMLDivElement>(returnTo)} className="goes">{children}</div>
}
