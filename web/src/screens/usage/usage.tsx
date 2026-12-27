import type { ReactNode } from 'react'
import { Link } from 'react-aria-components/Link'
import { Plans, type PlansProps } from './plans.tsx'
import { Tokens, type TokensProps } from './tokens.tsx'
import { Narrow, useNarrow } from './narrow.ts'
import './usage.css'

/** Where the two pages of this screen are. */
export interface UsageLinks {
  plansHref: string
  workHref: string
}

/** The head of the screen, with its two pages. */
export function UsageFrame({ page, plansHref, workHref, children }: UsageLinks & { page: 'plans' | 'work'; children: ReactNode }) {
  const [isNarrow, watch] = useNarrow()
  const tab = (id: typeof page, name: string, href: string) => (
    <Link className="usage-tab" href={href} {...(id === page && { 'aria-current': 'page' as const })}>{name}</Link>
  )
  return (
    <div className="usage" ref={watch}>
      <header className="usage-top">
        <h1>Usage and stats</h1>
        <nav aria-label="Usage and stats">{tab('plans', 'AI plans', plansHref)}{tab('work', 'Work', workHref)}</nav>
      </header>
      <div className="usage-body" data-page={page}><Narrow value={isNarrow}>{children}</Narrow></div>
    </div>
  )
}

export interface UsageProps extends UsageLinks, PlansProps, TokensProps {}

/** "Usage and stats: AI plans". What is left stands at the top, then what was read and written. */
export function Usage(props: UsageProps) {
  return (
    <UsageFrame page="plans" plansHref={props.plansHref} workHref={props.workHref}>
      <Plans {...props} />
      <Tokens {...props} />
    </UsageFrame>
  )
}
