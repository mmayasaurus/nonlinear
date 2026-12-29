import { createContext } from 'react'
import { toast } from '../parts/toast.tsx'

declare global {
  interface Window {
    /** What the screens of the gallery asked for, the oldest first. */
    called?: string[]
  }
}

/** Says which function a screen called, and with what: `onStop 2`. A message shows it, and a
    test reads the list, so that it can tell a press that stops from one that takes away. */
export function called(what: string, ...withWhat: (string | number | undefined)[]) {
  const all = [what, ...withWhat.filter((one) => one !== undefined)].join(' ')
  window.called = [...(window.called ?? []), all]
  toast({ text: all })
}

/** Why nothing can be asked of the server now. `&off=1` in the address sets it for any screen
    of the gallery. */
export const ServerAway = createContext<string | undefined>(undefined)
