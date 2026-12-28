import type { ReactNode } from 'react'
import { PageHead } from '../../parts/page-head.tsx'
import './crew.css'

const names = { crew: 'Crew', accounts: 'AI accounts', hooks: 'Hooks' } as const

interface CrewScreenProps {
  /** Which of the three pages this is. */
  page: keyof typeof names
  /** At the right of the head. */
  action?: ReactNode
  children: ReactNode
}

/** One page of "Crew and accounts": its head and what fills the rest. */
export function CrewScreen({ page, action, children }: CrewScreenProps) {
  return (
    <div className="crew-screen">
      <PageHead title={names[page]}>
        {action}
      </PageHead>
      {children}
    </div>
  )
}
