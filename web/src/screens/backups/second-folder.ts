import { useRef, useState } from 'react'
import { toast } from '../../parts/toast.tsx'
import { useStore } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import type { BackupsView } from '../../wire/BackupsView.ts'
import type { SecondPlace } from '../../wire/SecondPlace.ts'
import { failed } from './says.ts'

/** Lets the owner choose the folder for the second copy of every backup, in the Mac's own window.
    One way for each place that offers it. */
export function useChooseSecond() {
  const store = useStore()
  const [isChoosing, setChoosing] = useState(false)
  // Not the state: a second press can come before anything is drawn again.
  const isOpen = useRef(false)
  const choose = () => {
    if (isOpen.current) return
    isOpen.current = true
    setChoosing(true)
    store
      .call({ window: { pick_folder: { why: 'Choose where a second copy of your backups goes' } } })
      .then((folder) => {
        if (folder === null) return
        // Waited for, so that a folder chosen after this one is also saved after it.
        return store.call({ owner: { set_second_backup_folder: { folder } } }).catch(() => {
          // The window says what was refused, and why.
        })
      })
      .catch(failed('No folder was chosen.'))
      .finally(() => {
        isOpen.current = false
        setChoosing(false)
      })
  }
  return { isChoosing, choose }
}

export const BACKUPS = { window: 'backups' } as const

/** Says that copying to this folder has stopped, with an "Undo". The message outlives the page, so
    it looks by itself whether there is a second folder again, chosen here or in another window. Then
    it goes: its "Undo" would write over that choice. Gives back what takes it away. */
export function sayStopped(store: Store, before: SecondPlace, place: string, onBack: () => void): () => void {
  const data = store.whichData()
  // The last answer can still be the one from before the stop.
  let sawNone = false
  const look = () => {
    const now = (store.answered(BACKUPS).answer as BackupsView | undefined)?.second
    if (now === null) sawNone = true
    else if (now !== undefined && (sawNone || now.folder !== before.folder)) close()
  }
  const unwatch = store.watch(BACKUPS, { parts: ['backups'] })
  const deafen = store.subscribe(look)
  const close = toast({
    text: `Stopped copying backups to ${place}.`,
    note: 'The copies that are there stay.',
    onlyWayBack: true,
    onGone: () => {
      deafen()
      unwatch()
    },
    action: {
      name: 'Undo',
      icon: 'undo',
      onPress: () => {
        if (store.whichData() !== data) return
        store
          // Another window can have chosen one a moment ago.
          .call(BACKUPS)
          .then(async ({ second }) => {
            if (second !== null) return
            await store.call({ owner: { set_second_backup_folder: { folder: before.folder } } })
            onBack()
          })
          .catch(failed('Backups aren’t copied there again.'))
      },
    },
  })
  return close
}
