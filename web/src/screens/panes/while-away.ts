import { words } from '../../store/words.ts'

/** Why nothing can be written in a field now. That Nonlinear doesn't answer is no reason: a field
    takes every letter then, and only saving waits. `off` of `useNotNow()` is right for buttons, and
    this for fields. */
export const offForFields = (off: string | undefined) => (off === words.notWhileAway ? undefined : off)

/** What stands beside a field with words that wait. */
export const waitsHere = words.onlyHere
