import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from '../../parts/toast.tsx'
import { useBasics, useNotNow, useStanding, useStore } from '../../store/hooks.tsx'
import type { QuickReply } from '../../wire/QuickReply.ts'
import { QuickKeys, QuickShortcut, type QuickKeysProps } from './quick-keys.tsx'

/** Only the Mac that opens the window keeps its shortcut. */
export function LiveShortcut() {
  const store = useStore()
  const off = useNotNow()
  const { copy } = useBasics()
  const here = useStanding().is === 'here' && typeof copy !== 'object'
  const [current, setCurrent] = useState<QuickReply>('unavailable')
  const [open, setOpen] = useState(false)
  const [tried, setTried] = useState<QuickKeysProps['tried']>(null)
  const pending = useRef<string | null>(null)

  const cancel = useCallback(() => {
    const attempt = pending.current
    pending.current = null
    if (attempt) {
      store.call({ window: { quick: { cancel: { attempt } } } }).catch(() => {
        // The Mac lets go even if the page can't reach it.
      })
    }
  }, [store])
  useEffect(() => {
    if (!here) return
    let active = true
    const look = () => {
      store.call({ window: { quick: 'shortcut' } }).then(
        (value) => { if (active) setCurrent(value) },
        () => { if (active) setCurrent('unavailable') },
      )
    }
    look()
    window.addEventListener('focus', look)
    return () => {
      active = false
      window.removeEventListener('focus', look)
      cancel()
    }
  }, [store, here, cancel])

  const close = () => {
    cancel()
    setOpen(false)
    setTried(null)
  }
  const failed = (why: unknown) => {
    close()
    toast({ text: 'Check your Quick Add shortcut.', note: why instanceof Error ? why.message : 'Try again.', wrong: true })
  }
  const none = () => {
    close()
    store.call({ window: { quick: 'off' } }).then(setCurrent, failed)
  }
  const suggest: QuickKeysProps['onTry'] = (keys) => {
    cancel()
    const attempt = crypto.randomUUID()
    pending.current = attempt
    const ask = (first: boolean) => {
      if (pending.current !== attempt) return
      const quick = first ? { try: { code: keys.code, caps: [...keys.caps], attempt } } : { check: { attempt } }
      store.call({ window: { quick } }).then(
        (reply) => {
          if (pending.current !== attempt) return
          if (reply === 'waiting') {
            if (first) setTried({ keys, says: 'waiting' })
            setTimeout(() => { ask(false) }, 300)
            return
          }
          pending.current = null
          if (typeof reply === 'object') {
            setTried({ keys, says: 'works' })
            setCurrent(reply)
          } else if (reply === 'taken') setTried({ keys, says: 'taken' })
          // At the end of 15 seconds the picker explains how to try again.
        },
        (why: unknown) => { if (pending.current === attempt) failed(why) },
      )
    }
    ask(true)
  }

  return (
    <>
      <QuickShortcut
        keys={typeof current === 'object' ? current.works : null}
        onChange={() => { setOpen(true) }}
        onNone={none}
        off={off ?? (current === 'unavailable' || !here ? 'Set the Quick Add shortcut in Settings > General in the Mac app. Test copies can’t use this shortcut.' : undefined)}
      />
      <QuickKeys isOpen={open} tried={tried} onTry={suggest} onReset={cancel} onCancel={close} onDone={close} onOff={none} />
    </>
  )
}
