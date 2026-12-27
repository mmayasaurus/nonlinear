import type { ReactNode } from 'react'
import { Leads } from '../../parts/link.tsx'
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

const pages = [
  { id: 'crew', name: 'Crew' },
  { id: 'accounts', name: 'AI accounts' },
  { id: 'hooks', name: 'Hooks' },
] as const

/** "Crew and accounts": its head, with the way to each of its three pages. It fills what it
    stands in. */
export function CrewScreen({ page, links, action, children }: CrewScreenProps) {
  return (
    <div className="crew-screen">
      <header className="crew-head">
        <h1>Crew and accounts</h1>
        <nav aria-label="Crew and accounts">
          {pages.map(({ id, name }) => (
            <span key={id} className="crew-tab" data-here={id === page || undefined}>
              <Leads href={links[id]} className="crew-tab-link" {...(id === page && { label: `${name}, this page` })}>
                {name}
              </Leads>
            </span>
          ))}
        </nav>
        <div className="crew-action">{action}</div>
      </header>
      {children}
    </div>
  )
}
