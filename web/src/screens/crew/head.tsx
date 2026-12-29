import type { ReactElement, ReactNode } from 'react'
import { PageHead } from '../../parts/page-head.tsx'
import { crewPages, type CrewPageId } from './settings-search.ts'
import './crew.css'

interface CrewScreenProps {
  /** Which of the three pages this is. */
  page: CrewPageId
  /** What stands in the head, if that isn't the usual name of the page. */
  title?: string | ReactElement
  /** True while the page is still waiting for the server (e.g. `isLoading={problem === undefined}`
      in `LiveCrew`). Sets `aria-busy="true"` so the window waits to focus a searched setting
      instead of saying it is missing before the page arrives. */
  isLoading?: boolean
  /** At the right of the head. */
  action?: ReactNode
  children?: ReactNode
}

/** One page of "Crew and accounts": its head and what fills the rest. */
export function CrewScreen({ page, title = crewPages[page], isLoading = false, action, children }: CrewScreenProps) {
  return (
    <div className="crew-screen" aria-busy={isLoading || undefined}>
      <PageHead title={title}>
        {action}
      </PageHead>
      {children}
    </div>
  )
}
