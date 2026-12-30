import { useCallback, useEffect, useRef, useState } from 'react'
import { useBasics, useNotNow, useStanding, useStore } from '../../store/hooks.tsx'
import type { NonLink } from '../../wire/NonLink.ts'
import { wordsOf } from '../backups/says.ts'
import { failed } from './mac-notices.tsx'

const CHECKING = 'Checking the link…'

/** Preferences shows trouble in the row. Welcome has already moved on when the Mac answers. */
export function useNonLink(headline?: string) {
  const store = useStore()
  const everyday = useBasics().copy === 'everyday'
  const here = useStanding().is === 'here'
  const notNow = useNotNow()
  const [non, setNon] = useState<NonLink | string>(CHECKING)
  const [failure, setFailure] = useState<string>()
  const [isLinking, setLinking] = useState(false)
  const making = useRef(false)
  const turn = useRef(0)
  const look = useCallback((after?: string) => {
    const mine = ++turn.current
    return store.call({ window: 'non_link' }).then(
      (said) => {
        if (mine !== turn.current) return
        setNon(said)
        setFailure(said.linked ? undefined : after)
        if (headline && after && !said.linked) failed(headline)(said.problem ?? after)
      },
      (why: unknown) => {
        if (mine !== turn.current) return
        setNon((was) => typeof was === 'string' ? wordsOf(why) : was)
        if (headline && after) failed(headline)(after)
      },
    )
  }, [store, headline])
  useEffect(() => {
    if (!everyday || !here) return
    const refresh = () => {
      // Closing the Mac's own question brings this window to the front too.
      if (making.current) return
      look().catch(() => {
        // It says itself what went wrong.
      })
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      turn.current += 1
      window.removeEventListener('focus', refresh)
    }
  }, [look, everyday, here])
  const make = () => {
    if (!everyday || !here || making.current) return
    making.current = true
    turn.current += 1
    setLinking(true)
    setFailure(undefined)
    store.call({ window: 'link_non' }).then(
      (said) => {
        setNon(said)
        if (headline && said.problem) failed(headline)(said.problem)
      },
      (why: unknown) => {
        // A lost reply can mean that the link is there after all.
        const message = wordsOf(why)
        setFailure(message)
        // Waited for: a look that comes with the window's focus would take its place, and its words with it.
        return look(message)
      },
    ).finally(() => {
      making.current = false
      setLinking(false)
    })
  }
  const shown = !everyday ? 'Check or make the link in the Nonlinear you use every day.'
    : !here && typeof non === 'string' ? notNow ?? 'The link can’t be checked right now.' : non
  /** Why it couldn't be checked, where only that is worth a word. */
  const unchecked = everyday && here && typeof non === 'string' && non !== CHECKING ? non : null
  return { non: shown, unchecked, failure, make, isLinking }
}
