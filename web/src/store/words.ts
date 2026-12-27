// What the store says by itself. Everything else that a person reads about a change is the
// server's own sentence.

export const words = {
  /** For `off`. */
  notWhileAway: 'Not while Nonlinear doesn’t answer',
  notInABackup: 'Not in a backup that you only look into',
  notInThisWindow: 'Not in this window. Open a new one',
  notYet: 'Not before everything is here',

  onlyHere: 'Kept only in this window until Nonlinear answers.',
  saving: 'Saving…',
  /** Nonlinear was started again, and this window's key is no good any more. */
  over: 'This is only in this window, and it can’t be saved from here. Copy it before you close the window.',
  /** The same, of something that had been sent. */
  overUnsure:
    'Nonlinear stopped before it said whether it saved this. Look in a new window, and copy this before you close the old one.',
  otherData:
    'Nonlinear works with other data now, such as from a backup, so this wasn’t saved there. Look at what is there, then save it again or let it go.',
  unsureOnce: 'Nonlinear stopped answering before it said whether that worked. Look before you try again.',
  away: 'Nonlinear doesn’t answer, so nothing was done. Try again when it is back.',
  closed: 'This window was closed before it was saved.',
} as const
