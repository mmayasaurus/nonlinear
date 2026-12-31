// What the parts and the store both say while Nonlinear doesn't answer.

/** Why a button that needs Nonlinear is off then. It is the one reason that no field takes: what
    is written can still be written, and only saving waits. So `Field` and `StillWrites` know it by
    these words. */
export const AWAY = 'Unavailable while Nonlinear isn’t responding'

/** What a field with words in it says then. */
export const ONLY_HERE = 'Only in this window until Nonlinear responds.'

/** Why what only leads to a field is off: never because Nonlinear is away. */
export const offToWrite = (off: string | undefined) => (off === AWAY ? undefined : off)

/** For a field whose button is off: only that Nonlinear is away has anything to say beside it. */
export const whileAway = (off: string | undefined) => (off === AWAY ? off : undefined)
