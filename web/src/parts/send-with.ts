import { createContext, use, useLayoutEffect, useRef } from 'react'
import type { SendKey } from '../keys.ts'

/** The owner's override for which key sends everywhere. `undefined` means "usual" (each place
    uses its own default: ⌘Enter in comments/replies/answers/verdict, Enter in rooms and chats)
    or outside of `Shell` (such as in the gallery). */
export const SendWithContext = createContext<SendKey | undefined>(undefined)

/** Which key sends here. Inside `Shell` this follows Preferences, General (`"usual"` gives
    `undefined` so `fallback` applies); outside it uses `fallback`. */
export const useSendWith = (fallback: SendKey = 'command'): SendKey => use(SendWithContext) ?? fallback

/** Guards against a second Enter (or press) sending the same content twice before React commits
    `isSaving` or clears the field after `then`. Releases as soon as `content` changes, `isSaving`
    finishes (true -> false), or `refused` arrives so retries still work. */
export function useSendGuard(content: string, isSaving: boolean, refused?: string) {
  const held = useRef<{ content: string; sawSaving: boolean } | null>(null)
  useLayoutEffect(() => {
    const now = held.current
    if (!now) return
    if (isSaving) {
      now.sawSaving = true
    } else if (now.content !== content || now.sawSaving || refused !== undefined) {
      held.current = null
    }
  }, [content, isSaving, refused])
  return {
    isHeld: () => held.current !== null && held.current.content === content,
    hold: () => {
      held.current = { content, sawSaving: isSaving }
    },
  }
}
