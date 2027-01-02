import type { ReactElement, ReactNode } from 'react'
import { PageHead } from '../../parts/page-head.tsx'
import { settingsPages, type SettingsPageId } from '../settings/table.ts'
import './crew.css'

interface CrewScreenProps {
  /** Which of the pages this is. */
  page: SettingsPageId | 'crew' | 'worktrees'
  /** What stands in the head, if that isn't the usual name of the page. */
  title?: string | ReactElement
  /** True while the page is still waiting for the server (e.g. `isLoading={problem === undefined}`
      in `LiveCrew`). Sets `aria-busy="true"` so the window waits to focus a searched setting
      instead of saying it is missing before the page arrives. */
  isLoading?: boolean
  /** At the right of the head. */
  action?: ReactNode
  menu?: ReactNode
  children?: ReactNode
}

const nameOf = (page: CrewScreenProps['page']) => page === 'crew' ? 'Crew' : page === 'worktrees' ? 'Worktrees' : settingsPages[page].name

/** A page about agents, in Settings or in the app: its head and what fills the rest. */
export function CrewScreen({ page, title = nameOf(page), isLoading = false, action, menu, children }: CrewScreenProps) {
  return (
    <div className="crew-screen" aria-busy={isLoading || undefined}>
      <PageHead title={title} menu={menu}>
        {action}
      </PageHead>
      {children}
    </div>
  )
}
