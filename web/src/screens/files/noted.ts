// What a window notes about its files on their way, for the case that its page is loaded again: a
// file itself can't be kept, but that there was one can. The notes belong to one window, and go with
// it. Never what is in a file.

export interface Noted {
  name: string
  /** In bytes. */
  size: number
  /** Where it goes: the ID that the issue had then, or a name for a draft. */
  place: string
  /** The number of the file whose next version it was to become. */
  file?: number
  /** The page that would show it. */
  address: string
  /** By this the server names it, once it has all of it. Without this it never came to be attached. */
  sha?: string
  /** The page that had it, as long as it was there. */
  page: string
}

const KEY = 'nonlinear.files'
/** Everything else is kept by the server. This is only about the one page that a reload ends: the
    server never heard of these files, and no other window may speak of them. */
// eslint-disable-next-line no-restricted-globals -- the one thing that only the browser can know
const notes = () => sessionStorage

const isNoted = (one: unknown): one is Noted => {
  if (typeof one !== 'object' || one === null) return false
  const { name, size, place, address, page } = one as Partial<Record<keyof Noted, unknown>>
  return typeof name === 'string' && typeof size === 'number' && typeof place === 'string' && typeof address === 'string' && address.startsWith('/') && typeof page === 'string'
}

export function readNotes(): Noted[] {
  try {
    const all: unknown = JSON.parse(notes().getItem(KEY) ?? '[]')
    return Array.isArray(all) ? all.filter(isNoted) : []
  } catch {
    // The browser keeps nothing for this page, or somebody else wrote there.
    return []
  }
}

let last: string | undefined

export function writeNotes(all: readonly Noted[]) {
  const text = JSON.stringify(all)
  // How much of a file is there changes all the time, and none of that is noted.
  if (text === last) return
  last = text
  try {
    if (all.length === 0) notes().removeItem(KEY)
    else notes().setItem(KEY, text)
  } catch {
    // Then a reload can't be spoken of. The files go all the same.
  }
}

/** This page, as long as it is there. */
export const thisPage = crypto.randomUUID()
const lockOf = (page: string) => `${KEY}.${page}`
const locks = () => (typeof navigator === 'undefined' ? undefined : (navigator as { locks?: LockManager }).locks)
let isHeld = false

/** Lets other pages see that this one still has its files. A browser that opens a window twice
    gives the second one the notes of the first. */
export function holdPage() {
  if (isHeld) return
  isHeld = true
  locks()?.request(lockOf(thisPage), () => new Promise<never>(() => undefined)).catch(() => undefined)
}

/** In milliseconds. After a reload the page before is gone at once, however busy the Mac is. */
const STILL_THERE = 5_000

/** Whether a page has gone. If it stays, it is another window, and this one has only its notes. */
export async function isGone(page: string): Promise<boolean> {
  const all = locks()
  if (!all) return true
  return all.request(lockOf(page), { signal: AbortSignal.timeout(STILL_THERE) }, () => true).catch(() => false)
}
