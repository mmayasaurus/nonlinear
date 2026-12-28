import type { ReactNode } from 'react'
import { Link } from 'react-aria-components/Link'
import { AnyWords } from '../../parts/any-words.tsx'

interface HeadProps {
  /** What the screen is called. */
  title: ReactNode
  /** The pages that it has, each with the address that it is at. */
  tabs?: readonly { name: string; href: string; isHere: boolean }[]
  /** What the tabs are, for VoiceOver: "Pages of Preferences". */
  tabsLabel?: string
  /** At the right: the one thing to do here, or how it stands. */
  right?: ReactNode
}

/** The head of a screen as it is drawn: its name, its pages, and what is at the right. A
    screen that has a head of its own needs none of this. */
export function Head({ title: called, tabs = [], tabsLabel, right }: HeadProps) {
  return (
    <header className="head">
      <h1><AnyWords>{called}</AnyWords></h1>
      {tabs.length > 0 && (
        <nav className="head-tabs" aria-label={tabsLabel ?? 'Pages'}>
          {tabs.map(({ name, href, isHere }) => (
            <Link key={href} className="head-tab" href={href} aria-current={isHere ? 'page' : undefined}>
              <AnyWords>{name}</AnyWords>
            </Link>
          ))}
        </nav>
      )}
      {right !== undefined && <div className="head-right"><AnyWords inRow>{right}</AnyWords></div>}
    </header>
  )
}
