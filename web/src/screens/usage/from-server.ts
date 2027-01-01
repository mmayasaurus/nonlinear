import { programs } from '../crew/words.ts'
import type { AccountLimits } from '../../wire/AccountLimits.ts'
import type { Allowance } from '../../wire/Allowance.ts'
import type { AskView } from '../../wire/AskView.ts'
import type { Counts } from '../../wire/Counts.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { SessionFolder } from '../../wire/SessionFolder.ts'
import type { Tokens as Said } from '../../wire/Tokens.ts'
import type { WorkStats as Work } from '../../wire/WorkStats.ts'
import type { Limit, NotCounting, PlanAccount, PlanAnswer, Period, Span, Tokens, WorkNow, WorkStats } from '../usage-and-files.ts'

// What the server says about usage and work, in the form in which the page shows it. Nothing is
// added up here: each number is one that the server gave.

/** How many days a span has, as the server is asked for them. `null`: all there are. */
export const daysOf: Readonly<Record<Span, number | null>> = { '7': 7, '30': 30, '90': 90, all: null }

/** Keep the balance in its own units. Only a known share has a bar. */
export function limitOf(allowance: Allowance): Limit {
  const { name, left, starts_anew, runs_out } = allowance
  let used: number | null = null
  if ('percent' in left) used = 100 - left.percent
  else if ('money' in left || 'requests' in left) {
    const amount = 'money' in left ? left.money : left.requests
    if (amount.of) used = 100 * (1 - amount.left / amount.of)
  }
  return { name, used, full_again: starts_anew, runs_out, stops_all: null, allowance }
}

function answerOf({ known, can_ask }: AccountLimits): PlanAnswer {
  if (!known) return can_ask ? { kind: 'asking' } : { kind: 'cannot_ask' }
  const { at, allowances } = known
  const first = allowances[0]?.left
  if (allowances.length === 1 && first && 'not_known' in first) {
    const why = first.not_known
    if (why === 'not_told') return { kind: 'cannot_ask', notTold: true }
    if (why === 'used_model') return { kind: 'used_model', at, shows: null, last: null }
    if (why === 'paid_key') return { kind: 'paid_key' }
    if (typeof why === 'object') return { kind: 'no_answer', at, last: null, reason: why.no_answer }
  }
  return { kind: 'limits', at, limits: allowances.map(limitOf) }
}

export function plansOf(limits: readonly AccountLimits[], crew: readonly CrewView[], rows: readonly IssueRow[]): PlanAccount[] {
  return limits.map((plan) => {
    const { account, name, program, known, can_ask } = plan
    const agents = crew.filter((one) => one.account === name)
    const has = (row: IssueRow) => agents.some((one) => one.name === row.claim?.crew)
    const issues = rows.filter(has)
    return {
      id: `${program} ${String(account)}`,
      name,
      program: programOf(plan),
      agents: agents.map((one) => ({ name: one.name, portrait: one.portrait })),
      working: { agents: agents.map((one) => one.name).filter((one) => issues.some(({ claim }) => claim?.crew === one)), issues: issues.map(({ id }) => id) },
      credits: null,
      canAsk: can_ask,
      isAsking: plan.is_asking,
      ask_again_at: known && can_ask ? known.at + 600_000 : null,
      answer: answerOf(plan),
    }
  })
}

const programOf = ({ family, program }: AccountLimits) => family === 'GLM' ? family : programs[program].name

const isNothing = ({ read, written, read_again, sessions }: Counts) => read === 0 && written === 0 && read_again === 0 && sessions === 0

/** What was counted, or that nothing is. `folders` is what the server would read. Nothing at all
    as long as it isn't known. */
export function tokensOf(
  said: Said | undefined,
  { span, limits, folders }: { span: Period; limits: readonly AccountLimits[]; folders: readonly SessionFolder[] | undefined },
): Tokens | NotCounting | null {
  if (!said) return null
  // Also of a program whose files nobody reads something may be asked: "Not counted".
  const others = limits.filter(({ program }) => said.programs.every((one) => one.program !== program))
  if (!said.is_counting) return folders ? { folders: [...folders], counted_before: said.programs.some(({ since }) => since !== null) } : null
  return {
    span,
    days: said.days,
    previous: said.previous,
    sources: said.sources,
    earlier_prices: said.earlier_prices,
    spent: said.spent,
    agents: said.agents.map(({ agent, model, counts }) => ({ name: agent.name, portrait: agent.portrait, model, counts })),
    no_agent: said.no_agent,
    programs: [
      ...said.programs.map(({ program, counts }) => ({ name: programs[program].name, counts })),
      ...[...new Set(others.map(programOf))].map((name) => ({ name, counts: null })),
    ],
    accounts: [
      ...said.programs.flatMap(({ program, accounts }) =>
        accounts
          .filter(({ name, counts }) => name !== null || !isNothing(counts))
          .map(({ account, name, counts }) => ({ key: `${program} ${String(account)}`, name: name ?? 'Removed account', program: programs[program].name, counts })),
      ),
      ...others.map(({ program, account, name }) => ({ key: `${program} ${String(account)}`, name, counts: null })),
    ],
    projects: said.projects.map(({ id, name, counts }) => ({ key: String(id), name: name ?? 'No project', counts })),
    models: said.models.map(({ name, counts }) => ({ name: name ?? 'Unknown', counts })),
    issues: said.issues,
    other_issues: said.other_issues,
    no_issue: said.no_issue,
    counted_programs: said.counted_programs,
    would_have_cost: said.would_have_cost && {
      dollars: said.would_have_cost.micros === null ? null : said.would_have_cost.micros / 1_000_000,
      without: said.would_have_cost.without.map((name) => name ?? 'a model that isn’t named'),
    },
    // The server doesn't know who was paid for.
    paid_in_span: null,
    is_reading: said.is_reading,
    files: said.files,
    missing: said.programs
      .filter(({ not_read, not_understood }) => not_read > 0 || not_understood > 0)
      .map(({ program, not_read, not_understood }) => ({ program: programs[program].name, not_read, not_understood })),
  }
}

export function workOf(said: Work | undefined, span: Span): WorkStats | null {
  if (!said) return null
  const { days, finished, opened, open_before, open_after, agents, projects, waited, took, stuck, checks } = said
  return {
    span,
    days,
    finished,
    opened,
    open_before,
    open_now: open_after,
    agents: agents.map(({ agent, ...did }) => ({ name: agent.name, portrait: agent.portrait, ...did })),
    projects,
    waited,
    took,
    stuck,
    checks,
  }
}

/** What waits for the owner now, and who is stuck. */
export function nowOf(asks: readonly AskView[], rows: readonly IssueRow[]): WorkNow {
  const open = asks.filter(({ answered_at }) => answered_at === null)
  const checks = rows.filter(({ flags }) => flags.includes('needs_your_check'))
  return {
    waiting: open.length + checks.length,
    // Since when a check waits doesn't stand in its row. So with one among them nobody knows
    // which is the oldest.
    oldest: open.length > 0 && checks.length === 0 ? Math.min(...open.map(({ asked_at }) => asked_at)) : null,
    stuck: rows.filter(({ flags }) => flags.includes('stuck')).map(({ id, claim }) => ({ agent: claim?.crew ?? null, issue: id })),
  }
}
