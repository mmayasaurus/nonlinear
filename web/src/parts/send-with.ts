import { createContext, use, useLayoutEffect, useRef } from 'react'
import type { SendKey } from '../keys.ts'

/** The owner's override for which key sends everywhere. `undefined` means "usual" (each place
    uses its own default: ⌘Enter in comments/replies/answers/verdict, Enter in rooms and chats)
    or outside of `Shell` (such as in the gallery). */
export const SendWithContext = createContext<SendKey | undefined>(undefined)

/** Which key sends here. Inside `Shell` this follows Preferences, General (`"usual"` gives
    `undefined` so `fallback` applies); outside it uses `fallback`. */
export const useSendWith = (fallback: SendKey = 'command'): SendKey => use(SendWithContext) ?? fallback

/** Keeps a second press from starting a duplicate request before React commits `isSaving`.
    Shuts only between the start of a real request and its end: if `start` returns `false`
    (nothing started, such as a warning from `useSend`) it opens at once, and otherwise it
    opens as soon as the component commits with `isSaving` false. */
export function useSendGuard(isSaving: boolean) {
  const shut = useRef(false)
  useLayoutEffect(() => {
    if (!isSaving) shut.current = false
  })
  return {
    isShut: () => isSaving || shut.current,
    run: (start: () => unknown): boolean => {
      if (isSaving || shut.current) return false
      shut.current = true
      try {
        if (start() === false) {
          shut.current = false
          return false
        }
        return true
      } catch (error) {
        shut.current = false
        throw error
      }
    },
  }
}
