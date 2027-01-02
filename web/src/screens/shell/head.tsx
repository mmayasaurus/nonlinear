import type { ReactNode } from 'react'
import { PageHead } from '../../parts/page-head.tsx'

interface HeadProps {
  /** What the screen is called. */
  title: string
  /** The pages that it has, each with the address that it is at. */
  tabs?: readonly { name: string; href: string; isHere: boolean }[]
  /** What the tabs are, for VoiceOver: "Pages of Usage and stats". */
  tabsLabel?: string
  /** At the right: the one thing to do here, or how it stands. */
  right?: ReactNode
}

/** The head where the window itself has something to say in the place of a screen: nothing is at
    this address, or the screen broke. It is the `PageHead` of every screen, by addresses. */
export function Head({ title, tabs = [], tabsLabel, right }: HeadProps) {
  const here = tabs.find(({ isHere }) => isHere)?.href
  return (
    <PageHead
      title={title}
      tabs={tabs.map(({ name, href }) => ({ id: href, name, href }))}
      {...(here !== undefined && { page: here })}
      {...(tabsLabel !== undefined && { label: tabsLabel })}
    >
      {right}
    </PageHead>
  )
}
