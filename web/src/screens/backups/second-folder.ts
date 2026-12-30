import { useRef, useState } from 'react'
import { toast } from '../../parts/toast.tsx'
import { useStore } from '../../store/hooks.tsx'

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
        store.call({ owner: { set_second_backup_folder: { folder } } }).catch(() => {
          // The window says what was refused, and why.
        })
      })
      .catch((why: unknown) => {
        toast({ text: 'No folder was chosen.', note: why instanceof Error ? why.message : String(why), wrong: true })
      })
      .finally(() => {
        isOpen.current = false
        setChoosing(false)
      })
  }
  return { isChoosing, choose }
}
