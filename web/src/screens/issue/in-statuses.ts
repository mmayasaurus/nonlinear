import { lasting } from '../../parts/ago.tsx'
import type { StatusView } from '../../wire/StatusView.ts'
import { waited } from '../issues/words.tsx'

/** One line in the status-time popup on an issue's page. */
export interface StatusSpan {
  id: number
  name: string
  kind: string
  ms: number
  isCurrent: boolean
}

/** How long the issue has been in its present status, in the same words as board cards (`waited`),
    written after a comma: "today", "3 days", "2 weeks". */
export function waitedInline(since: number, today: string): string {
  const words = waited(since, today)
  return words === 'Today' ? 'today' : words
}

/** Total time spent in one status from `WindowOp::InStatuses`. */
export function formatStatusTime(ms: number): string {
  return lasting(0, Math.max(0, ms))
}

/** Orders the statuses an issue was in by its team's status order, with its present status placed
    last (`isCurrent: true`). Statuses from an earlier team stand right before the present one. */
export function statusSpans(
  entries: readonly (readonly [number, number])[],
  teamStatuses: readonly StatusView[],
  currentStatusId: number | null,
  allStatuses: readonly StatusView[] = teamStatuses,
): StatusSpan[] {
  const rank = new Map(teamStatuses.map((status, i) => [status.id, i]))
  const byId = new Map(allStatuses.map((status) => [status.id, status]))
  for (const status of teamStatuses) byId.set(status.id, status)

  const others: { span: StatusSpan; order: number; seen: number }[] = []
  let current: StatusSpan | undefined
  for (const [seen, [id, ms]] of entries.entries()) {
    const info = byId.get(id)
    const span: StatusSpan = {
      id,
      name: info?.name ?? 'Another status',
      kind: info?.kind ?? 'backlog',
      ms,
      isCurrent: currentStatusId !== null && id === currentStatusId,
    }
    if (span.isCurrent) current = span
    else others.push({ span, order: rank.get(id) ?? Number.MAX_SAFE_INTEGER, seen })
  }
  others.sort((a, b) => a.order - b.order || a.seen - b.seen)
  return current ? [...others.map(({ span }) => span), current] : others.map(({ span }) => span)
}
