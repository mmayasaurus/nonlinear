import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { useNotNow, useStanding, useStore } from '../../store/hooks.tsx'
import type { KeptCopies as Kept } from '../../wire/KeptCopies.ts'
import { KeptCopies } from './kept-copies.tsx'
import { failed } from './says.ts'

/** The two buttons in the bar of a window that looks into a backup. */
export function BackupActions() {
  const store = useStore()
  const notNow = useNotNow()
  // Nothing in a backup can be changed, but these two change nothing in it.
  const off = useStanding().is === 'here' ? undefined : notNow
  const [doing, setDoing] = useState<'going back' | 'closing'>()
  const [kept, setKept] = useState<Kept>()
  const does = (what: 'going back' | 'closing', call: () => Promise<unknown>, not: string) => {
    if (doing !== undefined) return
    setDoing(what)
    call()
      .catch(failed(not))
      .finally(() => {
        setDoing(undefined)
      })
  }
  const close = () => store.call({ window: 'close_copy' })
  const notClosed = 'This window wasn’t closed.'
  // The Mac reads the answer synchronously and asks again while the count is on its way.
  const answer = useRef<'saving' | 'done' | 'needs_you'>('saving')
  const check = () => {
    does('closing', async () => {
      answer.current = 'saving'
      try {
        const there = await store.call({ window: 'kept_in_copies' })
        if (there.files + there.others > 0) {
          setKept(there)
          answer.current = 'needs_you'
        } else {
          // The Mac may have stopped asking by the time the count comes back.
          await close()
          answer.current = 'done'
        }
      } catch (why) {
        answer.current = 'needs_you'
        throw why
      }
    }, notClosed)
  }
  const requested = useEffectEvent(({ detail }: Event & { detail?: { begin: boolean; state?: string } }) => {
    if (!detail) return
    if (kept) detail.state = 'needs_you'
    else if (!off && doing !== 'going back') {
      if (detail.begin) check()
      detail.state = answer.current
    }
  })
  useEffect(() => {
    const listen = (event: Event) => { requested(event) }
    window.addEventListener('nonlinear:close-copy', listen)
    return () => { window.removeEventListener('nonlinear:close-copy', listen) }
  }, [])
  return (
    <>
      <Button
        size="small"
        isPending={doing === 'going back'}
        onPress={() => {
          // The question stands in the window of every day, where the answer to it counts.
          does('going back', () => store.call({ window: 'ask_to_go_back' }), 'The question wasn’t opened.')
        }}
        off={off}
      >
        Go back to this backup…
      </Button>
      <Button
        size="small"
        isPending={doing === 'closing'}
        onPress={check}
        off={off}
      >
        Close
      </Button>
      {kept && (
        <KeptCopies
          isOpen
          folder={kept.folder}
          files={kept.files}
          others={kept.others}
          onShow={() => {
            store.call({ window: 'show_kept_copies' }).catch(failed('The Finder didn’t open.'))
          }}
          onCloseWindow={() => {
            does('closing', close, notClosed)
          }}
          onStay={() => {
            setKept(undefined)
          }}
        />
      )}
    </>
  )
}
