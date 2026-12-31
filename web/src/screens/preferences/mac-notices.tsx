import { useEffect, useRef, useState } from 'react'
import { toast } from '../../parts/toast.tsx'
import { useStanding, useStore } from '../../store/hooks.tsx'
import type { MacShows } from '../../wire/MacShows.ts'
import { TellMe, TellMeOff } from './tell-me.tsx'
import type { Happened } from './telling.ts'

// Whether the Mac may show notices of Nonlinear, and the way to allow it: for Preferences, and
// for the window when something happened that would have been worth one.

/** What the Mac says isn't in the store: no event of ours tells of it, and asking it again is
    never the same call twice. A no to a call is said at the edge. */
export const failed = (text: string) => (why: unknown) => {
  toast({ text, note: why instanceof Error ? why.message : String(why), wrong: true })
}

/** What the Mac says about notices of Nonlinear, as it is now: the owner changes that outside
    of the window. The app tells every window of it, and whoever comes back to one looks again. */
export function useMac() {
  const store = useStore()
  const isHere = useStanding().is === 'here'
  const [says, setSays] = useState<MacShows>()
  const isAsking = useRef(false)
  useEffect(() => {
    if (!isHere) return
    let turn = 0
    let again: ReturnType<typeof setTimeout> | undefined
    const stop = () => {
      turn += 1
      clearTimeout(again)
    }
    const look = () => {
      stop()
      const mine = turn
      // The Mac can time out while Nonlinear still answers. Keep the last answer meanwhile.
      const read = (left: number) => {
        store.call({ window: 'mac_shows' }).then(
          (said) => {
            if (turn === mine) setSays(said)
          },
          () => {
            if (turn === mine && left > 0) again = setTimeout(() => { read(left - 1) }, 1_000)
          },
        )
      }
      read(2)
    }
    const heard = (event: Event) => {
      const { detail } = event as CustomEvent<unknown>
      if (detail === 'allowed' || detail === 'unasked' || detail === 'off' || detail === 'unable') {
        stop()
        setSays(detail)
      }
    }
    look()
    const listening = new AbortController()
    window.addEventListener('nonlinear:notices', heard, listening)
    window.addEventListener('focus', look, listening)
    return () => {
      stop()
      listening.abort()
    }
  }, [store, isHere])
  return {
    says,
    ask: (then: (says: MacShows) => void) => {
      if (isAsking.current) return
      isAsking.current = true
      store
        .call({ window: 'ask_for_notices' })
        .then(
          (now) => {
            setSays(now)
            then(now)
          },
          failed('Your Mac didn’t request permission.'),
        )
        .finally(() => {
          isAsking.current = false
        })
    },
    openSettings: () => {
      store.call({ window: 'open_notice_settings' }).catch(failed('Couldn’t open System Settings.'))
    },
  }
}

/** Before the Mac asks, and what to do if it was a no. `happened`: what nobody was told of. */
export function AskTheMac({ mac, happened, isOpen, onClose }: { mac: ReturnType<typeof useMac>; happened: Happened | null; isOpen: boolean; onClose: () => void }) {
  /** The Mac said no, and somebody is shown how to turn it on after all. */
  const [helps, setHelps] = useState(false)
  // Once the Mac allows them there is nothing left to show.
  const isOver = helps && mac.says === 'allowed'
  if (isOver) setHelps(false)
  const said = useRef(mac.says)
  useEffect(() => {
    if (mac.says === 'allowed' && (said.current === 'off' || said.current === 'unasked')) toast({ text: 'Notifications are on.' })
    said.current = mac.says
  }, [mac.says])
  return (
    <>
      <TellMe
        isOpen={isOpen}
        happened={happened}
        onClose={onClose}
        onAsk={() => {
          onClose()
          mac.ask((says) => {
            if (says === 'off') setHelps(true)
          })
        }}
      />
      <TellMeOff
        isOpen={helps}
        onClose={() => {
          setHelps(false)
        }}
        onOpenSettings={mac.openSettings}
      />
    </>
  )
}
