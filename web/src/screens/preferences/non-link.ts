import { useEffect, useRef, useState } from 'react'
import { useBasics, useStanding, useStore } from '../../store/hooks.tsx'
import type { NonLink } from '../../wire/NonLink.ts'
import { failed } from './mac-notices.tsx'

/** The menu and the Finder can change the link while this window is in the background. */
export function useNonLink() {
  const store = useStore()
  const everyday = useBasics().copy === 'everyday'
  const here = useStanding().is === 'here'
  const [non, setNon] = useState<NonLink | string>('Checking the link…')
  const [isLinking, setLinking] = useState(false)
  const making = useRef(false)
  const turn = useRef(0)
  useEffect(() => {
    if (!everyday || !here) return
    const look = () => {
      // Closing the Mac's own question brings this window to the front too.
      if (making.current) return
      const mine = ++turn.current
      store.call({ window: 'non_link' }).then(
        (said) => { if (mine === turn.current) setNon(said) },
        (why: unknown) => { if (mine === turn.current) setNon(why instanceof Error ? why.message : String(why)) },
      )
    }
    look()
    window.addEventListener('focus', look)
    return () => {
      turn.current += 1
      window.removeEventListener('focus', look)
    }
  }, [store, everyday, here])
  const make = () => {
    if (!everyday || making.current) return
    making.current = true
    turn.current += 1
    setLinking(true)
    const say = failed('Check the link to non in Preferences, General.')
    store.call({ window: 'link_non' }).then(
      (said) => {
        setNon(said)
        if (said.problem) say(said.problem)
      },
      say,
    ).finally(() => {
      making.current = false
      setLinking(false)
    })
  }
  return { non: everyday ? non : 'Check or make the link in the Nonlinear you use every day.', make, isLinking }
}
