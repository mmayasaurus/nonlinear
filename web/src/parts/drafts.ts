import { useLayoutEffect, useRef } from 'react'

// What somebody has written and the server doesn't have yet, as the parts take it. The store
// of the window gives exactly this: `useDrafts(about)` is a `Writing`, and `useSend()` is a
// `Sending`. So a screen hands both on as they are.

/** A text that isn't sent yet. */
export interface Draft {
  /** What stood there when the writing began. A change says it as its `from`, so that the
      server can tell if somebody else has changed it meanwhile. */
  from: string
  text: string
}

/** Whether the server has a draft: the store keeps drafts there too. */
export type DraftState = { state: 'saved' | 'saving' } | { state: 'only_here' | 'refused'; says: string }

/** The drafts of one thing, such as an issue, each by the name of its place. */
export interface Writing {
  drafts: Readonly<Record<string, Draft>>
  states?: Readonly<Record<string, DraftState>>
  /** With each letter. `null` puts a draft away. */
  write: (name: string, draft: Draft | null) => void
}

/** How far the one thing has come that a form sends. */
export interface Sending {
  isSaving: boolean
  /** Why the server said no, in its own words. */
  refused: string | undefined
}

/** What a draft is once the server has what was sent: for the `then` of the call.

    A draft goes only if its text is still the one that was sent. Whoever has written on
    meanwhile keeps that, with what was sent as its new `from`: it is what stands there now.

    `sent` is the text of the draft as it was when it was sent, before anything was cut off its
    ends. `now` has to be the draft as it is when the answer comes, not as it was at the press:

    ```tsx
    send(op, () => write('comment', draftAfter(store.drafts(issue.id).drafts['comment'], sent)))
    ``` */
export function draftAfter(now: Draft | undefined, sent: string): Draft | null {
  if (!now || now.text === sent) return null
  return { from: sent, text: now.text }
}

/** For a part that sends a draft: gives what to call in the `then` of the call. It puts the
    draft away by the rule above, with the drafts as they are at that moment.

    Only while the part is on the page. Once it is gone it can't know what the draft says by
    now: somebody may have opened it again elsewhere and written on. So then it leaves the draft
    alone. Nothing is lost that way, but a draft that was sent can stay behind. */
export function useSettle(writing: Writing): (name: string, sent: string) => void {
  const now = useRef<Writing | null>(null)
  useLayoutEffect(() => {
    now.current = writing
    return () => {
      now.current = null
    }
  })
  return (name, sent) => {
    const has = now.current
    if (has) has.write(name, draftAfter(has.drafts[name], sent))
  }
}

/** What a field shows: the draft, or what stands there. */
export function textOf({ drafts }: Pick<Writing, 'drafts'>, name: string, shown = ''): string {
  return drafts[name]?.text ?? shown
}

/** For the `onChange` of a field. The draft keeps the `from` that it began with, whatever
    stands there by now: somebody else may have changed it meanwhile, and the server has to be
    able to tell. A text that is as it was is no draft. */
export function typing({ drafts, write }: Writing, name: string, shown = ''): (text: string) => void {
  return (text) => {
    const from = drafts[name]?.from ?? shown
    write(name, text === from ? null : { from, text })
  }
}
