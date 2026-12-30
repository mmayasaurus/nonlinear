import { useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { toast } from '../../parts/toast.tsx'
import { useNotNow, useStanding, useStore } from '../../store/hooks.tsx'
import type { KeptCopies as Kept } from '../../wire/KeptCopies.ts'
import { KeptCopies } from './kept-copies.tsx'

/** The two buttons in the bar of a window that looks into a backup. */
export function BackupActions() {
  const store = useStore()
  const notNow = useNotNow()
  // Nothing in a backup can be changed, but these two change nothing in it.
  const off = useStanding().is === 'here' ? undefined : notNow
  const [doing, setDoing] = useState<'going back' | 'closing'>()
  const [kept, setKept] = useState<Kept>()
  const does = (what: 'going back' | 'closing', call: () => Promise<unknown>, failed: string) => {
    if (doing !== undefined) return
    setDoing(what)
    call()
      .catch((why: unknown) => {
        toast({ text: failed, note: why instanceof Error ? why.message : String(why), wrong: true })
      })
      .finally(() => {
        setDoing(undefined)
      })
  }
  const close = () => store.call({ window: 'close_copy' })
  const notClosed = 'This window wasn’t closed.'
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
        onPress={() => {
          does(
            'closing',
            async () => {
              const there = await store.call({ window: 'kept_in_copies' })
              if (there.files + there.others > 0) setKept(there)
              else await close()
            },
            notClosed,
          )
        }}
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
