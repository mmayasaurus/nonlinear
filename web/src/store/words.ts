import { AWAY, ONLY_HERE } from '../parts/away.ts'

// What the store, the carrier and the window's net for what isn't saved say by themselves:
// the one place for it. Everything else that a person reads about a change is the server's own
// sentence.

export const words = {
  /** For `off`. */
  notWhileAway: AWAY,
  notInABackup: 'Backup previews are read-only',
  notInThisWindow: 'Open a new window to make changes',
  notYet: 'Wait for loading to finish',

  mayAlready: 'The earlier change may already be saved. Check first, then press again to send the new one.',
  onlyHere: ONLY_HERE,
  saving: 'Saving…',
  notTakenYet: 'Nonlinear hasn’t confirmed the save. This window keeps your change and retries automatically.',
  /** Nonlinear was started again, and this window's key is no good any more. */
  over: 'This change is only in this window and can’t be saved here. Copy it before closing the window.',
  /** The same, of something that had been sent. */
  overUnsure:
    'Nonlinear stopped before confirming the save. Check the change in a new window. Copy it before closing the old one.',
  /** This one was never sent. One before it was, about the same thing. */
  overOlder:
    'Your previous choice may have been saved. This one is only in this window. Copy it and check in a new window.',
  otherData:
    'Nonlinear switched to different data, possibly a backup. Your change wasn’t saved there. Review the current data, then save again or discard your change.',
  /** The same of an answer about a folder. It names that by a number, which can be another one's in
      other data. */
  otherFolder:
    'Nonlinear switched to different data, possibly a backup. Your answer wasn’t saved there. Discard it and check “Waiting on you”. If the question is there, answer it again.',
  /** Of an undo whose change was made before the owner went back to a backup. */
  notInThisData: 'Nonlinear switched to different data, possibly a backup. Check History for this change.',
  unsureOnce: 'Nonlinear stopped responding before confirming the result. Check before trying again.',
  away: 'Nonlinear isn’t responding. Nothing changed. Try again when it reconnects.',
  /** Of one question of a screen. All else goes on. */
  noAnswerToThis: 'No response yet. Retrying automatically.',
  /** For ⌘Z. */
  lastUnknown: 'Nonlinear didn’t identify the last change in time. Try again in a moment.',
  /** For the first screen, where nobody did anything, and the window goes on asking. */
  notThereYet: 'Still waiting for Nonlinear. This window retries automatically.',
  /** What is left of a change after somebody chose anew what the no was about. */
  restLeft: 'The rest of the edit wasn’t saved. Save it again or discard it.',
  letGo: 'You discarded this change before it was saved.',

  // ---- What the carrier says when no answer of the server can be shown ----

  noAnswer: 'Nonlinear isn’t responding.',
  cantBeRead: 'Couldn’t read the response.',
  brokeOff: 'The connection dropped before the full response arrived.',
  nothingToRead: 'Nothing can be read from here.',
  fileBrokeOff: 'The connection dropped before the file finished transferring. Send it again.',

  // ---- What the window says about what isn't saved. `what` begins a sentence: "The title of TST-14". ----

  isNotSaved: (what: string) => `${what} isn’t saved.`,
  wasLetGo: (what: string) => `${what} was discarded.`,
  wontBeSaved: 'This change wasn’t saved and won’t be retried.',
  /** Of something that was sent and got no answer. */
  mayBeSaved: 'Nonlinear may have saved the change before it stopped responding. Check when it reconnects.',
  /** Somebody chose to keep what is there. `what` says which text of theirs it was. */
  putAway: 'Your edits were discarded.',
  itWas: (what: string) => `${what}.`,
  undo: 'Undo',
  newerChoice: 'You made another choice. Nonlinear kept the newer one.',
  newerName: 'A newer name is in the field. You can copy the earlier name below.',
  met: (line: string) => `${line} (met)`,
  windowStays: 'This window stays open because it has unsaved changes.',
  /** The two values of a field that somebody else changed first. `name` is the field's. */
  anotherByNow: (name: string) => `The ${name} has changed`,
  /** For a field that somebody gave its name. */
  fieldByNow: (name: string) => `“${name}” changed while you were editing`,
  inAnotherWindow: (name: string) => `You changed the ${name} in another window`,
  beforeYou: (who: string, name: string) => `${who} changed the ${name} before you`,
  keptCantBeRead: (name: string) => `Couldn’t read the saved value for “${name}”.`,
  isLeftOut: 'Nonlinear is using the default. Choose again to save your preference.',
  hasNow: (crew: string, id: string) => `${crew} has ${id} now`,
  nobodyNow: (id: string) => `${id} is now unclaimed`,
  endsClaim: 'This will end the claim.',
  changedAgain: 'This changed again while you were reviewing it.',
  youElsewhere: 'You, in another window',
  thereNow: 'Current',
  yours: 'Yours',
  savedThere: 'Saved',
  notSavedYet: 'Not saved yet',
  itIsThere: 'It is there now.',
  youWanted: 'That’s what you wanted.',
  keepTheirs: 'Keep current',
  keep: (there: string) => `Keep ${there}`,
  useMine: 'Use mine',
  changeAnyway: 'Change anyway',
  changeTo: (mine: string) => `Change it to ${mine}`,
  you: 'You',
  nonlinear: 'Nonlinear',
} as const
