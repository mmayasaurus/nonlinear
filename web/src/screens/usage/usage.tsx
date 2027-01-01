import type { ReactNode } from 'react'
import { Refused } from '../said/refused.tsx'
import { PageHead } from '../../parts/page-head.tsx'
import { Plans, type PlansProps } from './plans.tsx'
import { Tokens, type TokensProps } from './tokens.tsx'
import { Narrow, useNarrow } from './narrow.ts'
import { NotYet } from './numbers.tsx'
import './usage.css'

/** Where the two pages of this screen are. */
export interface UsageLinks {
  plansHref: string
  workHref: string
}

/** The head of the screen, with its two pages. */
export function UsageFrame({ page, plansHref, workHref, children }: UsageLinks & { page: 'plans' | 'work'; children: ReactNode }) {
  const [isNarrow, watch] = useNarrow()
  const tabs = [{ id: 'plans', name: 'AI plans', href: plansHref }, { id: 'work', name: 'Work', href: workHref }] as const
  return (
    <div className="usage" ref={watch}>
      <PageHead title="Usage and stats" tabs={tabs} page={page} />
      <div className="usage-body" data-page={page} data-place={`usage-${page}`}><Narrow value={isNarrow}>{children}</Narrow></div>
    </div>
  )
}

export interface UsageProps extends UsageLinks, Omit<PlansProps, 'accounts'>, Omit<TokensProps, 'shownAbove'> {
  problem?: string | undefined
  /** Nothing while they come. */
  accounts: PlansProps['accounts'] | null
}

/** "Usage and stats: AI plans". What is left stands at the top, then what was read and written. */
export function Usage(props: UsageProps) {
  const { accounts, off } = props
  return (
    <UsageFrame page="plans" plansHref={props.plansHref} workHref={props.workHref}>
      {props.problem && <Refused>{props.problem}</Refused>}
      {accounts ? <Plans {...props} accounts={accounts} /> : !props.problem && <NotYet off={off} />}
      {/* Only of a program whose limits stand above does the part below say so. */}
      <Tokens {...props} shownAbove={(accounts ?? []).filter(({ answer }) => answer.kind === 'limits').map(({ program }) => program)} />
    </UsageFrame>
  )
}
