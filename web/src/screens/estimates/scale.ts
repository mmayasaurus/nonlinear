import type { Estimates } from '../planning/made-of.ts'
import { number } from '../../parts/number.ts'

/** One step of a team's scale: the number that is kept, and how the team writes it. */
export interface Step {
  value: number
  name: string
}

const scales = {
  fibonacci: [1, 2, 3, 5, 8, 13, 21],
  doubling: [1, 2, 4, 8, 16, 32, 64],
  even: [1, 2, 3, 4, 5, 6, 7],
  shirts: [1, 2, 3, 5, 8, 13, 21],
} as const
const shirts = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']
/** The last two belong to it only if the team says so. */
const USUAL = 5

/** The steps that can be chosen. With any number, or without estimates, there are none. */
export function stepsOf({ scale, longer, zero }: Estimates): Step[] {
  if (scale === 'off' || scale === 'any') return []
  const steps = scales[scale].slice(0, longer ? undefined : USUAL).map((value, i) => ({ value, name: scale === 'shirts' ? (shirts[i] ?? '') : String(value) }))
  return zero ? [{ value: 0, name: '0' }, ...steps] : steps
}

/** Points can be halves. */
const plain = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 2 })

/** An estimate as the team writes it: "5", or "L". One that isn't on its scale stays the number that it is. */
export function sizeName(value: number, estimates: Estimates): string {
  return stepsOf({ ...estimates, longer: true, zero: true }).find((step) => step.value === value)?.name ?? plain(value)
}

/** Whether it is one of the steps. Any number is, if the team takes any. */
export function isOnScale(value: number, estimates: Estimates): boolean {
  if (estimates.scale === 'off') return true
  return estimates.scale === 'any' ? value >= 0 : stepsOf(estimates).some((step) => step.value === value)
}

export function isTooBig(value: number | null, { scale, split_above }: Estimates): boolean {
  return value !== null && scale !== 'off' && split_above !== null && value > split_above
}

/** What the estimates of some issues come to: "18 points" and "1 without an estimate". One without an
    estimate is never counted as 0. */
export function summedUp(ids: readonly string[], estimates: ReadonlyMap<string, number>): { points: string; without: string } {
  const all = ids.flatMap((id) => estimates.get(id) ?? [])
  const sum = all.reduce((one, other) => one + other, 0)
  const without = ids.length - all.length
  return {
    points: all.length === 0 ? '' : `${plain(sum)} ${sum === 1 ? 'point' : 'points'}`,
    without: without === 0 ? '' : `${number(without)} without an estimate`,
  }
}
