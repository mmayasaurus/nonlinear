import type { ReactNode } from 'react'
import { PageHead } from '../../parts/page-head.tsx'
import type { CrewLinks } from './types.ts'
import './crew.css'

interface CrewScreenProps {
  /** Which of the three pages this is. */
  page: 'crew' | 'accounts' | 'hooks'
  links: Pick<CrewLinks, 'crew' | 'accounts' | 'hooks'>
  /** At the right of the head. */
  action?: ReactNode
  children: ReactNode
}

/** "Crew and accounts": its head, with the way to each of its three pages. It fills what it
    stands in. */
export function CrewScreen({ page, links, action, children }: CrewScreenProps) {
  const tabs = [
    { id: 'crew', name: 'Crew', href: links.crew },
    { id: 'accounts', name: 'AI accounts', href: links.accounts },
    { id: 'hooks', name: 'Hooks', href: links.hooks },
  ] as const
  return (
    <div className="crew-screen">
      <PageHead title="Crew and accounts" tabs={tabs} page={page}>
        {action}
      </PageHead>
      {children}
    </div>
  )
}
