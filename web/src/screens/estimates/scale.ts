import { number } from '../../parts/number.ts'
import type { Estimates } from '../../wire/Estimates.ts'
import type { TeamView } from '../../wire/TeamView.ts'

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
export function summedUp(sizes: readonly (number | null | undefined)[]): { points: string; without: string } {
  const all = sizes.filter((size) => size != null)
  const points = all.reduce((sum, one) => sum + one, 0)
  const without = sizes.length - all.length
  return {
    points: all.length === 0 ? '' : `${plain(points)} ${points === 1 ? 'point' : 'points'}`,
    without: without === 0 ? '' : `${number(without)} without an estimate`,
  }
}

type Teams = { teams: readonly Pick<TeamView, 'prefix' | 'estimates'>[] }

/** The setting of a team. Nothing if it hides estimates. */
export function scaleOf({ teams }: Teams, team: string | undefined): Estimates | undefined {
  const estimates = teams.find(({ prefix }) => prefix === team)?.estimates
  return estimates?.scale === 'off' ? undefined : estimates
}

/** The settings of those teams that show estimates. */
export const scalesOf = (known: Teams) => known.teams.flatMap(({ prefix }) => scaleOf(known, prefix) ?? [])

/** Whether the estimates of these issues can be added up. 5 is something else where a team counts in hours. */
export const addsUp = (known: Teams, rows: readonly { team: string }[]) =>
  new Set(rows.flatMap(({ team }) => scaleOf(known, team)?.scale ?? [])).size < 2

/** An estimate where the issues of several teams are together. If they write it in two ways, both are there. */
export const sizeIn = (known: Teams, size: number) => [...new Set([...scalesOf(known).map((scale) => sizeName(size, scale)), ...(scalesOf(known).length === 0 ? [plain(size)] : [])])].join(' / ')

/** A team's setting in a few words. */
export function scaleName(estimates: Estimates): string {
  if (estimates.scale === 'off') return 'off'
  const steps = estimates.scale === 'any' ? 'any number' : stepsOf(estimates).map(({ name }) => name).join(', ')
  return estimates.split_above === null ? steps : `${steps}, suggest splitting above ${sizeName(estimates.split_above, estimates)}`
}
