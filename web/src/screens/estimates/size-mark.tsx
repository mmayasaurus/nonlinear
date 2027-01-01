import type { Estimates } from '../../wire/Estimates.ts'
import { sizeName } from './scale.ts'
import './estimates.css'

/** An estimate in its small box, as the team writes it. */
export function Size({ value, estimates }: { value: number; estimates: Estimates }) {
  return <span className="size"><span className="unseen">Estimate </span>{sizeName(value, estimates)}</span>
}
