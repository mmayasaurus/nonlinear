import { useCallback, useRef, useState } from 'react'
import { draftAfter, draftFrom, type Draft, type Sending } from '../parts/drafts.ts'
import { messageAfter } from '../screens/chats/message.tsx'
import type { ChatWriting } from '../screens/chats/props.ts'

// The made-up server behind the pages of an orchestrator.

const asked = new URLSearchParams(window.location.search)

/** What the page was asked to do, as a test reads it: `window.did`. */
export function did(what: string, ...given: unknown[]) {
  const there = window as unknown as { did?: unknown[] }
  there.did = [...(there.did ?? []), given.length === 0 ? what : [what, ...given]]
}

interface Answers { yes: () => void; no: (why: string) => void }
const waiting: Answers[] = []
window.addEventListener('gallery-answer', (event) => {
  const no = (event as CustomEvent<string | null>).detail ?? ''
  const one = waiting.shift()
  if (no === '') one?.yes()
  else one?.no(no)
})

const quiet: Sending = { isSaving: false, refused: undefined }

/** Sends things, each by the place that it was sent from. It says yes at once. With `&wait=1` it
    says nothing until it is told to: `gallery-answer` without words is a yes, and with words
    those are its no. */
export function useServer() {
  const [saving, setSaving] = useState<Readonly<Record<string, Sending>>>({})
  const onItsWay = useRef(new Set<string>())
  const send = useCallback((place: string, then: () => void, onNo: () => void = () => undefined) => {
    // As `useSend` of the store: a second one does nothing while the first is on its way.
    if (onItsWay.current.has(place)) return
    onItsWay.current.add(place)
    const tell = (now: Sending) => { setSaving((all) => ({ ...all, [place]: now })) }
    tell({ isSaving: true, refused: undefined })
    const answers: Answers = {
      yes: () => {
        onItsWay.current.delete(place)
        tell(quiet)
        then()
      },
      no: (refused) => {
        onItsWay.current.delete(place)
        tell({ isSaving: false, refused })
        onNo()
      },
    }
    if (asked.has('wait')) waiting.push(answers)
    else answers.yes()
  }, [])
  /** Its no is no longer there: somebody let go of it in the list of what isn't saved. */
  const forget = useCallback((place: string) => { setSaving((all) => ({ ...all, [place]: quiet })) }, [])
  return { saving, send, forget }
}

/** Drafts as the store of the window keeps them, for as long as the page is open. */
export function useMadeUpDrafts(first: Readonly<Record<string, string>> = {}): ChatWriting & { begin: (name: string, text: string, from: string) => void } {
  const [drafts, setDrafts] = useState<Readonly<Record<string, Draft>>>(() => Object.fromEntries(Object.entries(first).map(([name, text]) => [name, { from: '', text }])))
  const set = (name: string, to: (now: Draft | undefined) => Draft | null) => {
    setDrafts((now) => {
      const next = to(now[name])
      return { ...Object.fromEntries(Object.entries(now).filter(([key]) => key !== name)), ...(next && { [name]: next }) }
    })
  }
  return {
    drafts,
    write: (name, text, from, kind) => { set(name, (now) => ({ from: draftFrom(now, from, kind), text })) },
    // For a field of something that is there: what stood there when the writing began.
    begin: (name, text, from) => { set(name, (now) => ({ from: now?.from ?? from, text })) },
    putAway: (name, sent) => { set(name, (now) => draftAfter(now, sent)) },
    takeOut: (name, sent) => { set(name, (now) => messageAfter(now, sent)) },
    throwAway: (name) => { set(name, () => null) },
  }
}
