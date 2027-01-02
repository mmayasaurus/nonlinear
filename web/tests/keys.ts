// Keys that the web view or React Aria chooses by the computer's habits, rather than our own
// shortcuts. On a Mac these stay the Mac's keys.

const isMac = process.platform === 'darwin'

/** Selects all text in a field, or every issue in a list or board. */
export const selectAll = isMac ? 'Meta+a' : 'Control+a'

/** Moves the caret to the start of a multi-line text field. */
export const toStartOfText = isMac ? 'Meta+ArrowUp' : 'Control+Home'

/** Moves the caret to the end of a multi-line text field. */
export const toEndOfText = isMac ? 'Meta+ArrowDown' : 'Control+End'

/** Moves the caret to the end of a one-line text field. */
export const toEndOfLine = isMac ? 'Meta+ArrowRight' : 'End'

/** Moves the caret to the start of a one-line text field. */
export const toStartOfLine = isMac ? 'Meta+ArrowLeft' : 'Home'

/** Takes back what was typed last in a text field. */
export const undo = isMac ? 'Meta+z' : 'Control+z'
