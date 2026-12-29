import { pickedColors } from '../../icons/marks.tsx'
import type { Color } from '../../theme/palettes.ts'

/** The colors that a bar can have: those of a project, and those of a status. */
export const barColors: readonly Color[] = pickedColors

/** How much of its color is in a bar, in percent: of a project, of the part of it that is done, and
    of an issue. Each has an edge of the full color. */
export const [PALE, PART, ISSUE] = [12, 38, 30] as const

/** The color of a kind of status, by its name. */
export const colorOf: Readonly<Record<string, Color>> = { progress: 'prog', review: 'rev', needs_check: 'check', done: 'done', stuck: 'stuck' }

export const over = (color: Color, share: number) => `color-mix(in srgb, var(--${color}) ${String(share)}%, var(--panel))`
