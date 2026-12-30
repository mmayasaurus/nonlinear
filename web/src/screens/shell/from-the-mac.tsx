import { useEffect, useEffectEvent, useState } from 'react'
import { toast } from '../../parts/toast.tsx'
import { useStanding } from '../../store/hooks.tsx'
import type { ToldInPage } from '../../wire/ToldInPage.ts'
import { AskTheMac, useMac } from '../preferences/mac-notices.tsx'
import type { Happened } from '../preferences/telling.ts'
import { useGo } from './router.tsx'

// What the app tells the window that is in front, in place of a notice on the Mac. The app shows
// one all the same if the page doesn't say that it took it.

/** Says what happened, with the way there. And offers once that the Mac says it, too. During the
 * first start it takes neither, so nothing stands in the way of that, and the offer comes later. */
export function FromTheMac({ isStarting }: { isStarting: boolean }) {
  const go = useGo()
  const isHere = useStanding().is === 'here'
  const [offered, setOffered] = useState<Happened | null>(null)
  const offers = useEffectEvent((event: Event) => {
    // The Mac can only be asked through Nonlinear. It comes again if nobody takes it.
    if (!isHere || isStarting) return
    event.preventDefault()
    setOffered((event as CustomEvent<Happened>).detail)
  })
  const tells = useEffectEvent((event: Event) => {
    if (isStarting) return
    const { title, text, address } = (event as CustomEvent<ToldInPage>).detail
    event.preventDefault()
    toast({ text: title, note: text, icon: 'inbox', action: { name: 'Open it', onPress: () => { go.to(address) } } })
  })
  useEffect(() => {
    const listening = new AbortController()
    window.addEventListener('nonlinear:told', (event) => { tells(event) }, listening)
    window.addEventListener('nonlinear:offer-notices', (event) => { offers(event) }, listening)
    return () => {
      listening.abort()
    }
  }, [])
  return offered && <Offered happened={offered} />
}

function Offered({ happened }: { happened: Happened }) {
  const mac = useMac()
  const [isOpen, setOpen] = useState(true)
  return (
    <AskTheMac
      mac={mac}
      happened={happened}
      isOpen={isOpen}
      onClose={() => {
        setOpen(false)
      }}
    />
  )
}
