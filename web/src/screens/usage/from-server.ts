import type { AccountLimits } from '../../wire/AccountLimits.ts'
import type { AskView } from '../../wire/AskView.ts'
import type { Counts } from '../../wire/Counts.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { SessionFolder } from '../../wire/SessionFolder.ts'
import type { Tokens as Said } from '../../wire/Tokens.ts'
import type { WorkStats as Work } from '../../wire/WorkStats.ts'
import type { NotCounting, PlanAccount, Span, Tokens, WorkNow, WorkStats } from '../usage-and-files.ts'

// What the server says about usage and work, in the form in which the page shows it. Nothing is
// added up here: each number is one that the server gave.

/** How many days a span has, as the server is asked for them. `null`: all there are. */
export const daysOf: Readonly<Record<Span, number | null>> = { '7': 7, '30': 30, '90': 90, all: null }

/** The accounts, each with what its program said last about its limits. No server asks them for
    that yet. So one that never said anything can't be asked, and is never shown as a zero. */
export function plansOf(limits: readonly AccountLimits[], crew: readonly CrewView[], rows: readonly IssueRow[]): PlanAccount[] {
  return limits.map(({ account, name, program, family, known }) => {
    const agents = crew.filter((one) => one.account === name)
    const has = (row: IssueRow) => agents.some((one) => one.name === row.claim?.crew)
    const issues = rows.filter(has)
    return {
      id: `${program} ${String(account)}`,
      name,
      program: family,
      agents: agents.map((one) => ({ name: one.name, portrait: one.portrait })),
      working: { agents: agents.map((one) => one.name).filter((one) => issues.some(({ claim }) => claim?.crew === one)), issues: issues.map(({ id }) => id) },
      credits: null,
      ask_again_at: null,
      answer: known ? { kind: 'limits', at: known.at, limits: known.limits.map((limit) => ({ ...limit, stops_all: null })) } : { kind: 'cannot_ask' },
    }
  })
}

const programNames = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity' } as const

const isNothing = ({ read, written, read_again, sessions }: Counts) => read === 0 && written === 0 && read_again === 0 && sessions === 0

/** What was counted, or that nothing is. `folders` is what the server would read. Nothing at all
    as long as it isn't known. */
export function tokensOf(
  said: Said | undefined,
  { span, limits, folders }: { span: Span; limits: readonly AccountLimits[]; folders: readonly SessionFolder[] | undefined },
): Tokens | NotCounting | null {
  if (!said) return null
  // Also of a program whose files nobody reads something may be asked: "Not counted".
  const others = limits.filter(({ program }) => said.programs.every((one) => one.program !== program))
  if (!said.is_counting) return folders ? { folders: [...folders], counted_before: said.programs.some(({ since }) => since !== null) } : null
  return {
    span,
    days: said.days,
    agents: said.agents.map(({ agent, model, counts }) => ({ name: agent.name, portrait: agent.portrait, model, counts })),
    no_agent: said.no_agent,
    programs: [
      ...said.programs.map(({ program, counts }) => ({ name: programNames[program], counts })),
      ...[...new Set(others.map(({ family }) => family))].map((name) => ({ name, counts: null })),
    ],
    accounts: [
      ...said.programs.flatMap(({ program, accounts }) =>
        accounts
          .filter(({ name, counts }) => name !== null || !isNothing(counts))
          .map(({ account, name, counts }) => ({ key: `${program} ${String(account)}`, name: name ?? 'An account that you removed', counts })),
      ),
      ...others.map(({ program, account, name }) => ({ key: `${program} ${String(account)}`, name, counts: null })),
    ],
    models: said.models.map(({ name, counts }) => ({ name: name ?? 'Not known', counts })),
    issues: said.issues,
    other_issues: said.other_issues,
    no_issue: said.no_issue,
    counted_programs: said.counted_programs,
    // The server has no prices, and doesn't know who was paid for.
    would_have_cost: null,
    paid_in_span: null,
    is_reading: said.is_reading,
    files: said.files,
    missing: said.programs
      .filter(({ not_read, not_understood }) => not_read > 0 || not_understood > 0)
      .map(({ program, not_read, not_understood }) => ({ program: programNames[program], not_read, not_understood })),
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
