import { expect, test } from 'vitest'
import {
  formatChatSpend,
  formatLimit,
  formatModelPrice,
  formatMoney,
  isFreePrice,
  limitPercent,
  parseDollarCents,
  parsePricePerMillion,
  sumChatBills,
} from './money.ts'

test('money formatting keeps sub-cent real spend visible and formats limits cleanly', () => {
  expect(formatMoney(0)).toBe('$0.00')
  expect(formatMoney(50)).toBe('< $0.0001')
  expect(formatMoney(120)).toBe('$0.0001')
  expect(formatMoney(1_500)).toBe('$0.0015')
  expect(formatMoney(12_400_000)).toBe('$12.40')
  expect(formatLimit('no')).toBe('No limit')
  expect(formatLimit({ cents: 200 })).toBe('$2')
  expect(formatLimit({ cents: 250 })).toBe('$2.50')
  expect(limitPercent(500_000, { cents: 200 })).toBe(25)
  expect(limitPercent(500_000, 'no')).toBeNull()
})

test('unknown or negative model prices are never treated as free', () => {
  expect(isFreePrice(null)).toBe(false)
  expect(isFreePrice({ input: -1, output: -1 })).toBe(false)
  expect(isFreePrice({ input: 0, output: 0 })).toBe(true)
  expect(formatModelPrice(null).main).toBe('Price not reported')
  expect(formatModelPrice(null, true, false, ['request'])).toMatchObject({ main: 'Price not reported. Also costs something for each request.', isUnknown: true })
  expect(formatModelPrice({ input: 0, output: 0 }, true, false, ['request'])).toMatchObject({ main: 'Costs something for each request, nothing for the text', isFree: false })
  expect(formatModelPrice(null, true, true).main).toBe('Depends on the model it picks')
  expect(formatModelPrice({ input: 0, output: 0 }, true).main).toBe('Free')
  expect(formatModelPrice({ input: 1_250_000, output: 10_000_000 }, true).exact).toBe('from $1.25 in · $10 out')
  expect(formatModelPrice({ input: 1, output: 10_001 }).exact).toBe('$0.000001 in · $0.010001 out')
  expect(formatModelPrice({ input: 600_000, output: 2_400_000 })).toEqual({
    main: 'About 4 cents to read 100 pages, 2 cents to write 10.',
    exact: '$0.60 in · $2.40 out',
    isFree: false,
    isUnknown: false,
  })
  expect(formatModelPrice({ input: 600_000, output: 2_400_000 }, true).main).toBe(
    'From about 4 cents to read 100 pages, 2 cents to write 10.',
  )
})

test('dollar limit and token price parsers reject zero/invalid limits and handle formatting', () => {
  expect(parseDollarCents('$20')).toBe(2000)
  expect(parseDollarCents('2.50')).toBe(250)
  expect(parseDollarCents('1,250.05')).toBe(125_005)
  expect(parseDollarCents('1,50')).toBe(150)
  expect(parseDollarCents('1,2,3')).toBeNull()
  expect(parseDollarCents('0.001')).toBeNull()
  expect(parseDollarCents('0')).toBeNull()
  expect(parseDollarCents('-5')).toBeNull()
  expect(parseDollarCents('abc')).toBeNull()
  expect(parsePricePerMillion('0')).toBe(0)
  expect(parsePricePerMillion('$0.50')).toBe(500_000)
  expect(parsePricePerMillion('0,05')).toBe(50_000)
  expect(parsePricePerMillion('2')).toBe(2_000_000)
  expect(parsePricePerMillion('-1')).toBeNull()
})

test('chat bills sum reported, estimated, and unknown replies without dropping unknown costs', () => {
  expect(formatChatSpend(sumChatBills([]))).toBe('$0.00 spent in this chat so far')
  const mixed = sumChatBills([
    { bill: { key_id: 1, input: 100, output: 50, cost: { reported: 50_000 } } },
    { bill: { key_id: 1, input: 200, output: 80, cost: { estimated: 70_000 } } },
    { bill: { key_id: 1, input: null, output: null, cost: 'unknown' } },
  ])
  expect(mixed).toEqual({ micros: 120_000, billedCount: 3, hasEstimated: true, unknownCount: 1 })
  expect(formatChatSpend(mixed)).toBe('About $0.12 spent in this chat (estimated) · 1 reply with unreported cost')
})
