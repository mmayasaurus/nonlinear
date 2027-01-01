import type { ReactNode } from 'react'
import { Refused } from '../said/refused.tsx'
import { PageHead } from '../../parts/page-head.tsx'
import { Amounts } from './at-prices.tsx'
import type { Tokens as Counted } from '../usage-and-files.ts'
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
export function UsageFrame({ page, plansHref, workHref, children, amounts }: UsageLinks & { amounts?: ReactNode; page: 'plans' | 'work'; children: ReactNode }) {
  const [isNarrow, watch] = useNarrow()
  const tabs = [{ id: 'plans', name: 'AI plans', href: plansHref }, { id: 'work', name: 'Work', href: workHref }] as const
  return (
    <div className="usage" ref={watch}>
      <PageHead title="Usage and stats" tabs={tabs} page={page}>{!isNarrow && amounts}</PageHead>
      <div className="usage-body" data-page={page} data-place={`usage-${page}`}><Narrow value={isNarrow}>{isNarrow && amounts}{children}</Narrow></div>
    </div>
  )
}

export interface UsageProps extends UsageLinks, Omit<PlansProps, 'accounts'>, Omit<TokensProps, 'shownAbove'> {
  longChat?: ReactNode
  spent?: Counted['spent']
  problem?: string | undefined
  /** Nothing while they come. */
  accounts: PlansProps['accounts'] | null
}

/** "Usage and stats: AI plans". What is left stands at the top, then what was read and written. */
export function Usage(props: UsageProps) {
  const { accounts, off } = props
  const tokens = props.tokens && 'days' in props.tokens && props.tokens.span === props.span ? props.tokens : null
  // Not while nothing is counted: then no costs will come.
  const isComing = !tokens && !(props.tokens && 'folders' in props.tokens) && !props.tokenProblem
  return (
    <UsageFrame amounts={<Amounts tokens={tokens} spent={tokens?.spent ?? props.spent} isComing={isComing} />} page="plans" plansHref={props.plansHref} workHref={props.workHref}>
      {props.problem && <Refused>{props.problem}</Refused>}
      {accounts ? <Plans {...props} accounts={accounts} /> : !props.problem && <NotYet off={off} />}
      {/* Only of a program whose limits stand above does the part below say so. */}
      <Tokens {...props} shownAbove={(accounts ?? []).filter(({ answer }) => answer.kind === 'limits').map(({ program }) => program)} />
      {props.longChat}
    </UsageFrame>
  )
}
