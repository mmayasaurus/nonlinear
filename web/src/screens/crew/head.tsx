import type { ReactElement, ReactNode } from 'react'
import { PageHead } from '../../parts/page-head.tsx'
import { crewPages, crewSearch, type CrewPageId } from './settings-search.ts'
import './crew.css'

interface CrewScreenProps {
  /** Which of the pages this is. */
  page: CrewPageId
  /** What stands in the head, if that isn't the usual name of the page. */
  title?: string | ReactElement
  /** True while the page is still waiting for the server (e.g. `isLoading={problem === undefined}`
      in `LiveCrew`). Sets `aria-busy="true"` so the window waits to focus a searched setting
      instead of saying it is missing before the page arrives. */
  isLoading?: boolean
  /** At the right of the head. */
  action?: ReactNode
  menu?: ReactNode
  /** Where the page is that this one stands behind, if it does. */
  behindHref?: string
  children?: ReactNode
}

/** One page of "Crew and accounts": its head and what fills the rest. */
export function CrewScreen({ page, title = crewPages[page], isLoading = false, action, menu, behindHref, children }: CrewScreenProps) {
  const { behindPage } = crewSearch[page]
  return (
    <div className="crew-screen" aria-busy={isLoading || undefined}>
      <PageHead title={title} menu={menu} {...(behindPage !== undefined && behindHref !== undefined && { behind: { name: crewPages[behindPage], href: behindHref } })}>
        {action}
      </PageHead>
      {children}
    </div>
  )
}
