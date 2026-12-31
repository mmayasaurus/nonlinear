import { when } from '../parts/ago.tsx'

/** Whether the Mac is there, as the phone's carrier finds out (`useMac()` of the plan). */
export interface MacNow {
  /** `used_up`: the free allowance of the day. The phone and the Mac can't meet until it begins anew. */
  is: 'here' | 'asleep' | 'offline' | 'used_up'
  /** The Mac's own time in the last thing that came from it: from when all that is shown is. */
  at: number
  /** When the allowance begins anew. Only with `used_up`. */
  until?: number | undefined
}

/** Something that was done on this phone and that the Mac hasn't done yet, as
    `useWaitingForMac()` of the plan gives it. */
export interface Waits {
  id: string
  is: 'answer' | 'check' | 'comment' | 'change' | 'new'
  /** The issue that it is about. A new one has none yet. */
  issue: string | null
  /** The key of what it is about under "Waiting on you", such as `ask-12` or `check-TST-6`. */
  thing?: string | undefined
  /** Who gets the answer. */
  to?: string | undefined
  /** The words themselves, or what was changed. */
  says: string
  /** When it was done here, by the phone's clock. */
  at: number
  /** The Mac said no: why, in its own words. */
  refused?: string | undefined
  /** Only as long as no send was ever tried. After that nobody knows whether it arrived.
      Words that the owner wrote come back into the draft that they were sent from, before
      anything that was written there since: a comment, an answer in own words, what is missing,
      a new issue (`together` in screens/new/together.ts). They are nowhere else then. */
  takeBack?: (() => void) | undefined
  /** Only for what was refused. */
  again?: (() => void) | undefined
  /** Nobody sends it any more. The owner's own words come back into their draft here too. */
  letGo?: (() => void) | undefined
}

/** Where everything leads: pages of the phone's app. An address has the ID of an issue in it at
    most, and never a word of one. */
export interface PhoneLinks {
  waiting: string
  /** One thing that waits, by its key, such as `ask-12`. */
  thing: (key: string) => string
  /** The first of all that waits: "Go through all". */
  through: string
  inbox: string
  issues: string
  issue: (id: string) => string
  newIssue: string
  search: string
  crew: string
  agent: (id: number) => string
  settings: string
}

/** What stands around every screen, the same for all of them. */
export interface Around {
  mac: MacNow
  waits: readonly Waits[]
  to: PhoneLinks
  /** The name of the owner, for the letter in their portrait. */
  owner: string
  /** How many things wait for the owner: the number that the app's icon has too. */
  count: number
  /** Something in the Inbox is new. */
  hasNews: boolean
}

export type TabName = 'waiting' | 'inbox' | 'issues' | 'crew'

/** A time inside a sentence: "at 6:52 PM", and of another day "yesterday at 6:52 PM". */
export function atTime(at: number, now: number): string {
  return when(at, now, 'at').replace(/^today /, '')
}

/** A full hour, short: "7 PM". Else "6:52 PM". */
export function hour(at: number, now: number): string {
  return when(at, now, 'time').replace(':00', '')
}

export const things = (count: number) => `${String(count)} ${count === 1 ? 'thing' : 'things'}`

/** What is done on the phone, as the list of all that waits names it. */
export function nameOfWaits({ is, to }: Waits): string {
  switch (is) {
    case 'answer': return to === undefined ? 'Your answer' : `Your answer to ${to}`
    case 'check': return 'Your check'
    case 'comment': return 'Your comment'
    case 'change': return 'Your change'
    case 'new': return 'A new issue'
  }
}

/** At its own place: that something isn't on the Mac yet. Without internet it hasn't left the
    phone, and else it lies online until the Mac takes it. */
export function waitsSaid(one: Waits, mac: MacNow): string {
  const what = one.is === 'answer' || one.is === 'new' ? null : nameOfWaits(one)
  if (one.refused !== undefined) return `${what ?? nameOfWaits(one)} wasn’t accepted`
  if (mac.is === 'offline' || mac.is === 'used_up') return what === null ? 'Queued to send' : `${what} is queued to send`
  return what === null ? 'Waiting for your Mac' : `${what} waits for your Mac`
}
