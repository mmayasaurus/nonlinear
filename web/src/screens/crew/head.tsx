import type { ReactNode } from 'react'
import { PageHead } from '../../parts/page-head.tsx'
import { crewPages, type CrewPageId } from './settings-search.ts'
import './crew.css'

interface CrewScreenProps {
  /** Which of the three pages this is. */
  page: CrewPageId
  /** At the right of the head. */
  action?: ReactNode
  children: ReactNode
}

/** One page of "Crew and accounts": its head and what fills the rest. */
export function CrewScreen({ page, action, children }: CrewScreenProps) {
  return (
    <div className="crew-screen">
      <PageHead title={crewPages[page]}>
        {action}
      </PageHead>
      {children}
    </div>
  )
}
