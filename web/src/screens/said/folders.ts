import { useEffect, useEffectEvent, useState } from 'react'
import type { UnsavedOp } from '../../parts/on-its-way.ts'
import type { NameFolder } from '../../wire/NameFolder.ts'
import type { FromStore } from '../panes/store.ts'
import { counted } from './said.ts'

// A folder can have a file that says which agent works there, and the owner is asked once whether
// that counts. This is what "Waiting on you" and "Folders that name an agent" both need for it.

/** The two answers, and what each does, as `crates/core/src/name_folders.rs` has them: the server
    takes no other words. A question brings them along as its choices. They are here for what
    knows only the folder. A test holds them against the core. */
export const YES = 'Yes, that is them'
export const NO = 'No'
export const WAYS: readonly string[] = [`${YES}\nThe agent goes on under this name by itself.`, `${NO}\nNobody works under this name there.`]

/** What nobody sees, or what makes the letters after it run the other way: line breaks and other
    signs of control, places of no width, and the marks that turn writing around. The flag of a
    country's part is made of such signs, and is one that is seen. */
const unseen = /(\u{1f3f4}[\u{e0020}-\u{e007e}]+\u{e007f})|\u034f|[\p{Cc}\p{Zl}\p{Zp}\u00ad\u061c\u115f\u1160\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\u3164\ufeff\uffa0\u{e0000}-\u{e0fff}]/gu

/** What somebody else called a folder or an agent, as one line in which nothing hides. The core
    refuses such signs. If one gets here all the same, it is seen as "�", and can't make a second
    line that looks like one of ours. */
export function asOneLine(text: string): string {
  return text.replace(unseen, (_, flag: string | undefined) => flag ?? '\ufffd')
}

/** The folders of a path, each with the slash behind it, so that a long path can go on in the
    next line there. */
export function partsOf(path: string): string[] {
  return asOneLine(path).match(/^\/[^/]*\/?|[^/]*\/|[^/]+$/g) ?? []
}

/** What the folder itself is called. */
export function lastOf(path: string): string {
  return partsOf(path).at(-1)?.replace(/(?<=.)\/$/, '') ?? ''
}

type Which = Pick<NameFolder, 'id' | 'ask'>

/** What the owner said to this folder and the server doesn't have yet, wherever they said it:
    under "Waiting on you" or in the list of all folders. Nothing if nothing is on its way. */
export function folderOnItsWay(unsaved: readonly UnsavedOp[], { id, ask }: Which): boolean | undefined {
  let said: boolean | undefined
  for (const { op, needsYou } of unsaved) {
    if (needsYou || typeof op === 'string') continue
    if ('window' in op && typeof op.window === 'object' && 'answer_name_folder' in op.window && op.window.answer_name_folder.id === id) {
      said = op.window.answer_name_folder.counts
    }
    if ('owner' in op && typeof op.owner === 'object' && 'answer' in op.owner && op.owner.answer.ask === ask) {
      said = op.owner.answer.answer === YES
    }
  }
  return said
}

/** Whether new folders will be asked about, if that is on its way. */
export function askingOnItsWay(unsaved: readonly UnsavedOp[]): boolean | undefined {
  let on: boolean | undefined
  for (const { op, needsYou } of unsaved) {
    if (!needsYou && typeof op === 'object' && 'window' in op && typeof op.window === 'object' && 'ask_about_folders' in op.window) {
      on = op.window.ask_about_folders.on
    }
  }
  return on
}

/** Whether all that was said here about folders is saved. */
export function savedFolders(unsaved: readonly UnsavedOp[]): 'saved' | 'saving' | 'failed' {
  const about = unsaved.filter(({ op }) => typeof op === 'object' && 'window' in op && typeof op.window === 'object'
    && ('answer_name_folder' in op.window || 'ask_about_folders' in op.window))
  if (about.length === 0) return 'saved'
  return about.some(({ needsYou }) => needsYou) ? 'failed' : 'saving'
}

/** "Asks once for each new folder · 5 folders, 1 waits for you" */
export function sayFolders({ ask, folders, waiting }: { ask: boolean; folders: number; waiting: number }): string {
  const asks = ask ? 'Ask once per new folder' : 'Don’t ask about new folders'
  if (folders === 0) return `${asks} · No folders yet`
  const waits = waiting === 0 ? '' : waiting === 1 ? ', 1 waits for you' : `, ${String(waiting)} wait for you`
  return `${asks} · ${counted(folders, 'folder')}${waits}`
}

/** The answer to a folder, wherever it is given. */
export function useFolderAnswer({ id, counts, answered_at }: NameFolder, useSend: FromStore['useSend']) {
  const { send, forget, refused, isSaving } = useSend()
  const [tried, setTried] = useState<boolean>()
  // It is there by now, from another window. So nothing is left to decide.
  const isThere = refused !== undefined && tried === counts
  const letGo = useEffectEvent(forget)
  useEffect(() => {
    if (isThere) letGo()
  }, [isThere])
  return {
    isSaving,
    forget,
    /** Why the server didn't take the last one. */
    refused: isThere ? undefined : refused,
    /** Which one that was. */
    what: `Couldn’t save your “${tried ? 'Yes' : 'No'}” answer.`,
    /** Says with it which answer the page shows. If there is a newer one by then, the server keeps
        that, and this one is refused. */
    say: (yes: boolean, then?: () => void) => {
      setTried(yes)
      send({ window: { answer_name_folder: { id, counts: yes, seen: answered_at } } }, then)
    },
  }
}

interface Seen<T> {
  now: T
  /** What was sent from here, until the page shows it. */
  going: T | undefined
  /** This window has turned the question about new folders off, and that is on its way. */
  off: boolean
  /** What came from somewhere else. */
  other: T | undefined
}

/** One look at an answer: what is there `now`, and what is on its way from here, if anything. The
    store has an answer on its way until the page shows it. So what stops being on its way without
    that was refused, and whatever comes after it isn't from here. */
export function seenNext<T>(before: Seen<T>, now: T, going: T | undefined, off: boolean): Seen<T> {
  if (now === before.now && going === before.going && off === before.off) return before
  // Whoever answers here has read what came before.
  const other = going !== undefined && going !== before.going ? undefined : before.other
  const isFromHere = now === before.now || now === (going ?? before.going) || (now === null && (off || before.off))
  return { now, going, off, other: isFromHere ? other : now }
}

/** An answer that came from another window of the owner's while this one showed the same thing.
    Nothing as long as every answer came from here. `now` is what the server has, and `going`
    what is on its way from here. */
export function useSaidElsewhere<T>(now: T, going: T | undefined, off = false): T | undefined {
  const [seen, setSeen] = useState<Seen<T>>({ now, going, off, other: undefined })
  const next = seenNext(seen, now, going, off)
  if (next !== seen) setSeen(next)
  return next.other
}

/** How it stands with a question about a folder: `open`, or what was answered. `null`: it was
    closed without an answer, because the owner turned the question off. */
export type Stands = boolean | null | 'open'

/** What is said then. `other` is what the other window did, and `now` what counts. Nothing where
    that wouldn't be sure. An answer from here never wins over another one that it hasn't seen. */
export function sayElsewhere(other: Stands | undefined, now: Stands): string | undefined {
  if (other === undefined || other === 'open' || now === 'open') return undefined
  if (other === now) return now === null ? 'You turned this question off in another window.' : 'You answered this in another window.'
  return other === null ? 'You turned off this question in another window. Your answer arrived afterward and still applies.' : undefined
}

/** The same of the switch. If it was turned here after that, nothing is said: it stands as it was
    turned here. */
export function sayTurnedElsewhere(other: boolean | undefined, on: boolean): string | undefined {
  return other === on ? `You turned this ${on ? 'on' : 'off'} in another window.` : undefined
}
