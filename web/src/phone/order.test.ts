import { expect, test } from 'vitest'
import { cases } from '../../../crates/wire/fixtures/order.json'
import type { Kind } from '../wire/Kind.ts'
import type { Way } from '../wire/Way.ts'
import { judge } from './order.ts'

test('every_order_case_has_its_verdict', () => {
  type Numbers = [number, number]
  type Case = [Numbers, Way, Kind, Numbers, Numbers, string]
  expect(cases.length).toBeGreaterThanOrEqual(39)
  for (const [last, way, kind, [series, n], piece, want] of cases as Case[]) {
    const head = { v: 1, mailbox: 'a'.repeat(64), way, series, n, piece, fresh: kind === 'whole' }
    expect(judge({ series: last[0], n: last[1] }, head, kind), JSON.stringify([last, way, kind, series, n, piece])).toBe(want)
  }
})
