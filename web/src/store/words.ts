import { AWAY, ONLY_HERE } from '../parts/away.ts'

// What the store, the carrier and the window's net for what isn't saved say by themselves:
// the one place for it. Everything else that a person reads about a change is the server's own
// sentence.

export const words = {
  /** For `off`. */
  notWhileAway: AWAY,
  notInABackup: 'Not in a backup that you only look into',
  notInThisWindow: 'Not in this window. Open a new one',
  notYet: 'Not before everything is here',

  mayAlready: 'The earlier change may already be saved. Check first, then press again to send the new one.',
  onlyHere: ONLY_HERE,
  saving: 'Saving…',
  notTakenYet: 'Nonlinear hasn’t said whether this was saved. This window keeps it and tries again.',
  /** Nonlinear was started again, and this window's key is no good any more. */
  over: 'This is only in this window, and it can’t be saved from here. Copy it before you close the window.',
  /** The same, of something that had been sent. */
  overUnsure:
    'Nonlinear stopped before it said whether it saved this. Look in a new window, and copy this before you close the old one.',
  /** This one was never sent. One before it was, about the same thing. */
  overOlder:
    'Your earlier choice may be saved. This one is only here. Copy it and check in a new window.',
  otherData:
    'Nonlinear works with other data now, such as from a backup, so this wasn’t saved there. Look at what is there, then save it again or let it go.',
  /** The same of an answer about a folder. It names that by a number, which can be another one's in
      other data. */
  otherFolder:
    'Nonlinear works with other data now, such as from a backup, so this answer wasn’t saved there. Let it go and look under “Waiting on you”. If the question is there, you can answer again.',
  /** Of an undo whose change was made before the owner went back to a backup. */
  notInThisData: 'Nonlinear works with other data now, such as from a backup. Look in the history whether that change is there.',
  unsureOnce: 'Nonlinear stopped answering before it said whether that worked. Look before you try again.',
  away: 'Nonlinear doesn’t answer, so nothing was done. Try again when it is back.',
  /** Of one question of a screen. All else goes on. */
  noAnswerToThis: 'There is no answer to this yet. Nonlinear is asked again by itself.',
  /** For ⌘Z. */
  lastUnknown: 'Nonlinear didn’t say in time which change was the last one. Try again in a moment.',
  /** For the first screen, where nobody did anything, and the window goes on asking. */
  notThereYet: 'Nonlinear doesn’t answer yet. This window keeps asking, so there is nothing to do but wait.',
  /** What is left of a change after somebody chose anew what the no was about. */
  restLeft: 'The rest of this edit wasn’t saved. Save it again or let it go.',
  letGo: 'You let this go before it was saved.',

  // ---- What the carrier says when no answer of the server can be shown ----

  noAnswer: 'Nonlinear doesn’t answer.',
  cantBeRead: 'The answer can’t be read.',
  brokeOff: 'The connection broke before all of the answer was here.',
  nothingToRead: 'Nothing can be read from here.',
  fileBrokeOff: 'The connection broke before all of the file was there. Send it again.',

  // ---- What the window says about what isn't saved. `what` begins a sentence: "The title of TST-14". ----

  isNotSaved: (what: string) => `${what} isn’t saved.`,
  wasLetGo: (what: string) => `${what} was let go.`,
  wontBeSaved: 'It isn’t saved, and won’t be.',
  /** Of something that was sent and got no answer. */
  mayBeSaved: 'Nonlinear may have saved it before it stopped answering. Look when it is back.',
  /** Somebody chose to keep what is there. `what` says which text of theirs it was. */
  putAway: 'Your text was put away.',
  itWas: (what: string) => `${what}.`,
  undo: 'Undo',
  newerChoice: 'You chose something else since then. The newer choice stays.',
  newerName: 'A newer name is in the field. You can copy the earlier name below.',
  met: (line: string) => `${line} (met)`,
  windowStays: 'This window stays as it is, because something in it isn’t saved yet.',
  /** The two values of a field that somebody else changed first. `name` is the field's. */
  anotherByNow: (name: string) => `The ${name} is another one by now`,
  /** For a field that somebody gave its name. */
  fieldByNow: (name: string) => `“${name}” has another value by now`,
  inAnotherWindow: (name: string) => `You changed the ${name} in another window`,
  beforeYou: (who: string, name: string) => `${who} changed the ${name} before you`,
  keptCantBeRead: (name: string) => `What was kept as “${name}” can’t be read any more.`,
  isLeftOut: 'It is left out, and the usual is taken. Choose it again and it is kept.',
  hasNow: (crew: string, id: string) => `${crew} has ${id} now`,
  nobodyNow: (id: string) => `Nobody has ${id} now`,
  endsClaim: 'This will end the claim.',
  changedAgain: 'It was changed again while you were looking.',
  youElsewhere: 'You, in another window',
  thereNow: 'There now',
  yours: 'Yours',
  savedThere: 'Saved',
  notSavedYet: 'Not saved yet',
  itIsThere: 'It is there now.',
  youWanted: 'That’s what you wanted.',
  keepTheirs: 'Keep what’s there',
  keep: (there: string) => `Keep ${there}`,
  useMine: 'Use mine',
  changeAnyway: 'Change it anyway',
  changeTo: (mine: string) => `Change it to ${mine}`,
  you: 'You',
  nonlinear: 'Nonlinear',
} as const
